use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::ipc::{Channel, InvokeBody, InvokeResponseBody, Request};
use tauri::{AppHandle, Manager, State, WebviewWindow, Wry};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

use crate::files::{self, Entry, FileError, Listing, Result};
use crate::install;
use crate::recent;
use crate::search::{self, Found, OpenFile, Query, Replaced, SearchError};
use crate::servers::{self, Event, Servers};
use crate::terminals::{self, Terminals};
use crate::watch::{self, Changes, Watching};

// `async` keeps disk access and the blocking dialog off the UI thread.

#[tauri::command(async)]
pub fn list_dir(path: PathBuf) -> Result<Vec<Entry>> {
    files::list_dir(&path)
}

#[tauri::command(async)]
pub fn list_files(path: PathBuf) -> Result<Listing> {
    // Enough for a large project, and it ends the walk of a whole drive.
    files::list_files(&path, 50_000)
}

#[tauri::command(async)]
pub fn search_folder(
    root: PathBuf,
    query: Query,
    open: Vec<OpenFile>,
) -> std::result::Result<Found, SearchError> {
    // More rows than anyone reads, and each one is an element of the page.
    search::search(&root, &query, &open, 2_000)
}

#[tauri::command(async)]
pub fn replace_in_folder(
    root: PathBuf,
    query: Query,
    replacement: String,
    open: Vec<OpenFile>,
    write: bool,
) -> std::result::Result<Replaced, SearchError> {
    search::replace(&root, &query, &replacement, &open, write)
}

#[derive(Default)]
pub struct Watch(Mutex<Option<Watching>>);

#[tauri::command(async)]
pub fn start_watching(
    state: State<'_, Watch>,
    changes: Channel<Changes>,
) -> std::result::Result<(), String> {
    let watching = watch::start(move |found| {
        // It fails only when the window has gone.
        let _ = changes.send(found);
    })
    .map_err(|error| error.to_string())?;
    *state.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(watching);
    Ok(())
}

#[tauri::command(async)]
pub fn set_watched(
    state: State<'_, Watch>,
    folder: Option<PathBuf>,
    others: Vec<PathBuf>,
) -> std::result::Result<(), String> {
    match &mut *state.0.lock().unwrap_or_else(PoisonError::into_inner) {
        Some(watching) => watching
            .set(folder.as_deref(), &others)
            .map_err(|error| error.to_string()),
        None => Ok(()),
    }
}

#[tauri::command(async)]
pub fn read_file(path: PathBuf) -> Result<String> {
    files::read_file(&path)
}

#[tauri::command(async)]
pub fn read_bytes(path: PathBuf) -> Result<tauri::ipc::Response> {
    files::read_bytes(&path).map(tauri::ipc::Response::new)
}

#[tauri::command(async)]
pub fn write_file(path: PathBuf, contents: String) -> Result<()> {
    files::write_file(&path, &contents)
}

#[tauri::command(async)]
pub fn resolve_inside(folder: PathBuf, relative: String) -> Result<String> {
    files::resolve_inside(&folder, &relative)
}

#[tauri::command(async)]
pub fn create_file(parent: PathBuf, name: String) -> Result<String> {
    files::create_file(&parent, &name)
}

#[tauri::command(async)]
pub fn create_dir(parent: PathBuf, name: String) -> Result<String> {
    files::create_dir(&parent, &name)
}

#[tauri::command(async)]
pub fn rename(path: PathBuf, name: String) -> Result<String> {
    files::rename(&path, &name)
}

#[tauri::command(async)]
pub fn move_to_trash(path: PathBuf) -> Result<()> {
    files::move_to_trash(&path)
}

#[tauri::command(async)]
pub fn pick_folder(window: WebviewWindow) -> Option<String> {
    let folder = dialog(&window).blocking_pick_folder()?;
    Some(folder.to_string())
}

#[tauri::command(async)]
pub fn pick_file(window: WebviewWindow) -> Option<String> {
    let file = dialog(&window).blocking_pick_file()?;
    Some(file.to_string())
}

#[tauri::command(async)]
pub fn pick_zip(window: WebviewWindow) -> Option<String> {
    let file = dialog(&window)
        .add_filter("zip", &["zip"])
        .blocking_pick_file()?;
    Some(file.to_string())
}

// Beside the extensions folder rather than in it, where the loader would find it.
fn staging(app: &AppHandle) -> Result<PathBuf> {
    data_file(app, "extension-staging")
}

#[tauri::command(async)]
pub fn clear_staging(app: AppHandle) -> Result<()> {
    install::clear(&staging(&app)?)
}

/// The body is the relative path, a zero byte and the contents, so that neither becomes JSON.
#[tauri::command(async)]
pub fn stage_file(app: AppHandle, request: Request<'_>) -> Result<()> {
    let staging = staging(&app)?;
    let malformed = || FileError::other(&staging, "malformed request");
    let InvokeBody::Raw(body) = request.body() else {
        return Err(malformed());
    };
    let at = body
        .iter()
        .position(|&byte| byte == 0)
        .ok_or_else(malformed)?;
    let path = std::str::from_utf8(&body[..at]).map_err(|_| malformed())?;
    install::stage(&staging, path, &body[at + 1..])
}

#[tauri::command(async)]
pub fn commit_extension(app: AppHandle, name: String) -> Result<()> {
    install::commit(&staging(&app)?, &data_file(&app, "extensions")?, &name)
}

#[tauri::command(async)]
pub fn pick_save_path(
    window: WebviewWindow,
    folder: Option<PathBuf>,
    name: String,
) -> Option<String> {
    let mut builder = dialog(&window).set_file_name(name);
    if let Some(folder) = folder {
        builder = builder.set_directory(folder);
    }
    Some(builder.blocking_save_file()?.to_string())
}

// A parented dialog keeps the window from being edited or closed underneath it.
fn dialog(window: &WebviewWindow) -> FileDialogBuilder<Wry> {
    window.dialog().file().set_parent(window)
}

#[tauri::command(async)]
pub fn launch_target() -> Result<Option<Entry>> {
    let Some(argument) = std::env::args_os().nth(1) else {
        return Ok(None);
    };
    let argument = Path::new(&argument);
    let path = std::path::absolute(argument).map_err(|error| FileError::io(argument, error))?;
    files::entry(&path).map(Some)
}

fn data_file(app: &AppHandle, name: &str) -> Result<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| FileError::other(Path::new(name), error))?;
    Ok(dir.join(name))
}

fn recent_store(app: &AppHandle) -> Result<PathBuf> {
    data_file(app, "recent.json")
}

/// The folder of the file exists afterwards, so that the file can be written.
#[tauri::command(async)]
pub fn settings_path(app: AppHandle) -> Result<PathBuf> {
    let path = data_file(&app, "settings.json")?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|error| FileError::io(dir, error))?;
    }
    Ok(path)
}

#[tauri::command(async)]
pub fn recent_folders(app: AppHandle) -> Result<Vec<String>> {
    recent::load(&recent_store(&app)?)
}

#[tauri::command(async)]
pub fn remember_folder(app: AppHandle, path: String) -> Result<Vec<String>> {
    recent::remember(&recent_store(&app)?, path)
}

#[tauri::command(async)]
pub fn forget_folder(app: AppHandle, path: String) -> Result<Vec<String>> {
    recent::forget(&recent_store(&app)?, &path)
}

#[derive(Serialize)]
pub struct Program {
    path: PathBuf,
    /// What the program printed when asked for its version.
    output: Option<String>,
}

fn home(app: &AppHandle) -> std::result::Result<PathBuf, String> {
    app.path().home_dir().map_err(|error| error.to_string())
}

#[tauri::command(async)]
pub fn find_program(
    app: AppHandle,
    command: String,
    configured: Option<String>,
    version_args: Option<Vec<String>>,
) -> std::result::Result<Option<Program>, String> {
    let search: Vec<_> = std::env::var_os("PATH")
        .map(|path| std::env::split_paths(&path).collect())
        .unwrap_or_default();
    let Some(path) = servers::resolve(&command, configured.as_deref(), &search) else {
        return Ok(None);
    };
    let output = match version_args {
        Some(args) => Some(
            servers::output_of(&path, &args, &home(&app)?, Duration::from_secs(15))
                .map_err(|error| error.to_string())?,
        ),
        None => None,
    };
    Ok(Some(Program { path, output }))
}

// The home folder, not the project: Windows searches the current folder before `PATH`.
#[tauri::command(async)]
pub fn start_server(
    app: AppHandle,
    servers: State<'_, Servers>,
    path: PathBuf,
    args: Vec<String>,
    events: Channel<Event>,
) -> std::result::Result<u32, String> {
    servers
        .start(&path, &args, &home(&app)?, move |event| {
            // It fails only when the window has gone.
            let _ = events.send(event);
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn send_to_server(servers: State<'_, Servers>, id: u32, message: String) {
    servers.send(id, message);
}

#[tauri::command(async)]
pub fn stop_server(servers: State<'_, Servers>, id: u32) {
    servers.stop(id);
}

#[derive(Deserialize)]
pub struct Run {
    path: PathBuf,
    args: Vec<String>,
}

fn shells() -> Vec<terminals::Shell> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    terminals::shells(&std::env::split_paths(&path).collect::<Vec<_>>())
}

/// The names of the shells a terminal can start, the default one first.
#[tauri::command(async)]
pub fn list_shells() -> Vec<String> {
    shells().into_iter().map(|shell| shell.name).collect()
}

/// Starts `run`, or the shell of that name when there is none: the default one without a name. The channel carries the output as bytes and, last of all, the exit code as a number.
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn start_terminal(
    app: AppHandle,
    state: State<'_, Terminals>,
    folder: Option<PathBuf>,
    run: Option<Run>,
    shell: Option<String>,
    cols: u16,
    rows: u16,
    events: Channel<InvokeResponseBody>,
) -> std::result::Result<(u32, String), String> {
    let cwd = match folder.filter(|folder| folder.is_dir()) {
        Some(folder) => folder,
        None => home(&app)?,
    };
    let (command, name) = match run {
        Some(Run { path, args }) => (
            terminals::program(&path, &args).map_err(|error| error.to_string())?,
            String::new(),
        ),
        None => {
            let found = shells()
                .into_iter()
                .find(|found| shell.as_ref().is_none_or(|name| *name == found.name))
                .ok_or("no such shell")?;
            (found.command(), found.name)
        }
    };
    let id = state
        .start(command, &cwd, (cols, rows), move |event| {
            let body = match event {
                terminals::Event::Output(bytes) => InvokeResponseBody::Raw(bytes),
                terminals::Event::Exit(code) => InvokeResponseBody::Json(code.to_string()),
            };
            // It fails only when the window has gone.
            let _ = events.send(body);
        })
        .map_err(|error| error.to_string())?;
    Ok((id, name))
}

// Not `async`, which could reorder the keystrokes.
#[tauri::command]
pub fn write_terminal(state: State<'_, Terminals>, id: u32, data: String) {
    state.write(id, data);
}

#[tauri::command]
pub fn resize_terminal(state: State<'_, Terminals>, id: u32, cols: u16, rows: u16) {
    state.resize(id, cols, rows);
}

#[tauri::command(async)]
pub fn close_terminal(state: State<'_, Terminals>, id: u32) {
    state.close(id);
}
