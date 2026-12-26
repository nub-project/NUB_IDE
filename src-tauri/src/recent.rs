use std::fs;
use std::io;
use std::path::Path;

use crate::files::{FileError, Result};

const LIMIT: usize = 8;

/// A damaged list is not worth blocking the editor: it starts over.
pub fn load(store: &Path) -> Result<Vec<String>> {
    match fs::read(store) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes).unwrap_or_default()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(FileError::io(store, error)),
    }
}

pub fn remember(store: &Path, folder: String) -> Result<Vec<String>> {
    let mut folders = load(store)?;
    folders.retain(|known| *known != folder);
    folders.insert(0, folder);
    folders.truncate(LIMIT);
    save(store, folders)
}

pub fn forget(store: &Path, folder: &str) -> Result<Vec<String>> {
    let mut folders = load(store)?;
    folders.retain(|known| known != folder);
    save(store, folders)
}

fn save(store: &Path, folders: Vec<String>) -> Result<Vec<String>> {
    let json = serde_json::to_vec(&folders).map_err(|error| FileError::other(store, error))?;
    if let Some(parent) = store.parent() {
        fs::create_dir_all(parent).map_err(|error| FileError::io(parent, error))?;
    }
    fs::write(store, json).map_err(|error| FileError::io(store, error))?;
    Ok(folders)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_latest_folders_first_without_duplicates() {
        let dir = tempfile::tempdir().unwrap();
        let store = dir.path().join("data").join("recent.json");
        assert!(load(&store).unwrap().is_empty());
        for folder in 0..10 {
            remember(&store, folder.to_string()).unwrap();
        }
        remember(&store, "5".into()).unwrap();
        assert_eq!(
            load(&store).unwrap(),
            ["5", "9", "8", "7", "6", "4", "3", "2"]
        );
        assert_eq!(forget(&store, "9").unwrap()[..2], ["5", "8"]);
    }

    #[test]
    fn a_damaged_list_starts_over_and_an_unwritable_one_fails() {
        let dir = tempfile::tempdir().unwrap();
        let store = dir.path().join("recent.json");
        fs::write(&store, "{").unwrap();
        assert!(load(&store).unwrap().is_empty());
        let blocked = store.join("recent.json");
        assert!(remember(&blocked, "a".into()).is_err());
    }
}
