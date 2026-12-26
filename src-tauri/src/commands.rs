use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

use crate::files::{self, Entry, FileError, Result};
use crate::recent;

// `async` keeps disk access and the blocking dialog off the UI thread.

#[tauri::command(async)]
pub fn list_dir(path: PathBuf) -> Result<Vec<Entry>> {
    files::list_dir(&path)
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
pub fn pick_folder(app: AppHandle) -> Option<String> {
    let folder = app.dialog().file().blocking_pick_folder()?;
    Some(folder.to_string())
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

fn recent_store(app: &AppHandle) -> Result<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| FileError::other(Path::new("recent.json"), error))?;
    Ok(dir.join("recent.json"))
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
