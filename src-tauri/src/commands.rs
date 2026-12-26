use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager, WebviewWindow, Wry};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

use crate::files::{self, Entry, FileError, Listing, Result};
use crate::recent;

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
pub fn read_file(path: PathBuf) -> Result<String> {
    files::read_file(&path)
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
