use std::fs;
use std::io::{self, Write};
use std::path::Path;

use crate::files::{child, ErrorKind, FileError, Result};

/// Removes what an earlier install left behind.
pub fn clear(staging: &Path) -> Result<()> {
    match fs::remove_dir_all(staging) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(FileError::io(staging, error)),
        _ => Ok(()),
    }
}

/// Writes one file of a package; `relative` has `/` separators and cannot leave `staging`.
pub fn stage(staging: &Path, relative: &str, bytes: &[u8]) -> Result<()> {
    let mut path = staging.to_path_buf();
    for part in relative.split('/') {
        path = child(&path, part)?;
    }
    let failed = |error| FileError::io(&path, error);
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(failed)?;
    }
    fs::File::create_new(&path)
        .and_then(|mut file| file.write_all(bytes))
        .map_err(failed)
}

/// Moves the staged package among the installed ones, never over one of them.
pub fn commit(staging: &Path, installed: &Path, name: &str) -> Result<()> {
    let target = child(installed, name)?;
    fs::create_dir_all(installed).map_err(|error| FileError::io(installed, error))?;
    if target.symlink_metadata().is_ok() {
        return Err(FileError::new(ErrorKind::Exists, &target, "already exists"));
    }
    fs::rename(staging, &target).map_err(|error| FileError::io(&target, error))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn stages_files_and_moves_them_in_place() {
        let dir = tempdir().unwrap();
        let (staging, installed) = (dir.path().join("staging"), dir.path().join("installed"));
        clear(&staging).unwrap();
        stage(&staging, "extension.json", b"{}").unwrap();
        stage(&staging, "l10n/мова.json", b"{}").unwrap();
        commit(&staging, &installed, "sample").unwrap();
        assert!(installed.join("sample/l10n/мова.json").is_file());
        assert!(!staging.exists());
    }

    #[test]
    fn refuses_a_path_that_leaves_the_staging_folder() {
        let dir = tempdir().unwrap();
        let staging = dir.path().join("staging");
        let absolute = dir.path().join("x").to_string_lossy().replace('\\', "/");
        for path in ["../x", "a/../../x", "/x", &absolute, ""] {
            assert!(stage(&staging, path, b"x").is_err(), "{path}");
        }
        if cfg!(windows) {
            assert!(stage(&staging, "..\\x", b"x").is_err());
        }
        assert!(!dir.path().join("x").exists());
    }

    #[test]
    fn never_replaces_an_installed_folder() {
        let dir = tempdir().unwrap();
        let (staging, installed) = (dir.path().join("staging"), dir.path().join("installed"));
        fs::create_dir_all(installed.join("sample")).unwrap();
        stage(&staging, "extension.json", b"{}").unwrap();
        let error = commit(&staging, &installed, "sample").unwrap_err();
        assert_eq!(error.kind, ErrorKind::Exists);
        assert!(commit(&staging, &installed, "..").is_err());
        clear(&staging).unwrap();
        assert!(!staging.exists());
    }
}
