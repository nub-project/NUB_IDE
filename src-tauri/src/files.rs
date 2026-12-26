use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde::Serialize;

#[derive(Debug, Serialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum ErrorKind {
    NotFound,
    Exists,
    Denied,
    InvalidName,
    Binary,
    Encoding,
    Other,
}

#[derive(Debug, Serialize)]
pub struct FileError {
    pub kind: ErrorKind,
    pub path: String,
    pub message: String,
}

impl FileError {
    fn new(kind: ErrorKind, path: &Path, message: impl ToString) -> Self {
        Self {
            kind,
            path: text(path),
            message: message.to_string(),
        }
    }

    pub fn io(path: &Path, error: io::Error) -> Self {
        let kind = match error.kind() {
            io::ErrorKind::NotFound => ErrorKind::NotFound,
            io::ErrorKind::AlreadyExists => ErrorKind::Exists,
            io::ErrorKind::PermissionDenied => ErrorKind::Denied,
            _ => ErrorKind::Other,
        };
        Self::new(kind, path, error)
    }

    pub fn other(path: &Path, message: impl ToString) -> Self {
        Self::new(ErrorKind::Other, path, message)
    }
}

pub type Result<T> = std::result::Result<T, FileError>;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

fn text(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

pub fn entry(path: &Path) -> Result<Entry> {
    let metadata = fs::metadata(path).map_err(|error| FileError::io(path, error))?;
    Ok(Entry {
        name: path
            .file_name()
            .map_or_else(|| text(path), |name| name.to_string_lossy().into_owned()),
        path: text(path),
        is_dir: metadata.is_dir(),
    })
}

pub fn list_dir(dir: &Path) -> Result<Vec<Entry>> {
    let failed = |error| FileError::io(dir, error);
    let mut entries = Vec::new();
    for item in fs::read_dir(dir).map_err(failed)? {
        let path = item.map_err(failed)?.path();
        // A broken link has no target to describe but must stay visible so it can be removed.
        entries.push(entry(&path).unwrap_or_else(|_| {
            Entry {
                name: path
                    .file_name()
                    .map_or_else(String::new, |name| name.to_string_lossy().into_owned()),
                path: text(&path),
                is_dir: false,
            }
        }));
    }
    entries
        .sort_by_cached_key(|entry| (!entry.is_dir, entry.name.to_lowercase(), entry.name.clone()));
    Ok(entries)
}

/// Returns the text exactly as stored, including a BOM and CRLF line endings.
pub fn read_file(path: &Path) -> Result<String> {
    let bytes = fs::read(path).map_err(|error| FileError::io(path, error))?;
    if bytes.contains(&0) {
        return Err(FileError::new(ErrorKind::Binary, path, "binary file"));
    }
    String::from_utf8(bytes).map_err(|error| FileError::new(ErrorKind::Encoding, path, error))
}

pub fn write_file(path: &Path, contents: &str) -> Result<()> {
    fs::write(path, contents).map_err(|error| FileError::io(path, error))
}

fn child(parent: &Path, name: &str) -> Result<PathBuf> {
    let forbidden = |c: char| {
        c == '/' || c == '\0' || (cfg!(windows) && (c < ' ' || r#"\<>:"|?*"#.contains(c)))
    };
    let invalid = name.is_empty()
        || name == "."
        || name == ".."
        || name.contains(forbidden)
        || (cfg!(windows) && name.ends_with(['.', ' ']));
    if invalid {
        return Err(FileError::new(
            ErrorKind::InvalidName,
            Path::new(name),
            "invalid name",
        ));
    }
    Ok(parent.join(name))
}

pub fn create_file(parent: &Path, name: &str) -> Result<String> {
    let path = child(parent, name)?;
    fs::File::create_new(&path)
        .and_then(|mut file| file.flush())
        .map_err(|error| FileError::io(&path, error))?;
    Ok(text(&path))
}

pub fn create_dir(parent: &Path, name: &str) -> Result<String> {
    let path = child(parent, name)?;
    fs::create_dir(&path).map_err(|error| FileError::io(&path, error))?;
    Ok(text(&path))
}

pub fn rename(path: &Path, name: &str) -> Result<String> {
    let parent = path
        .parent()
        .ok_or_else(|| FileError::other(path, "cannot rename a file system root"))?;
    let target = child(parent, name)?;
    // fs::rename replaces an existing file silently.
    if target.symlink_metadata().is_ok() && !same_file_in_another_case(path, &target) {
        return Err(FileError::new(ErrorKind::Exists, &target, "already exists"));
    }
    fs::rename(path, &target).map_err(|error| FileError::io(path, error))?;
    Ok(text(&target))
}

fn same_file_in_another_case(path: &Path, target: &Path) -> bool {
    let lower = |path: &Path| text(path).to_lowercase();
    lower(path) == lower(target)
        && matches!(
            (fs::canonicalize(path), fs::canonicalize(target)),
            (Ok(a), Ok(b)) if a == b
        )
}

pub fn move_to_trash(path: &Path) -> Result<()> {
    path.symlink_metadata()
        .map_err(|error| FileError::io(path, error))?;
    trash::delete(path).map_err(|error| FileError::other(path, error))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::{tempdir, TempDir};

    fn folder(files: &[(&str, &[u8])]) -> TempDir {
        let dir = tempdir().unwrap();
        for (name, contents) in files {
            fs::write(dir.path().join(name), contents).unwrap();
        }
        dir
    }

    fn kind<T: std::fmt::Debug>(result: Result<T>) -> ErrorKind {
        result.unwrap_err().kind
    }

    #[test]
    fn lists_folders_first_ignoring_case() {
        let dir = folder(&[("b.txt", b""), ("A.txt", b"")]);
        fs::create_dir(dir.path().join("яблуко з пробілом")).unwrap();
        let entries = list_dir(dir.path()).unwrap();
        let names: Vec<_> = entries
            .iter()
            .map(|e| (e.name.as_str(), e.is_dir))
            .collect();
        assert_eq!(
            names,
            [
                ("яблуко з пробілом", true),
                ("A.txt", false),
                ("b.txt", false)
            ]
        );
    }

    #[test]
    fn listing_a_missing_folder_fails() {
        let dir = folder(&[]);
        assert_eq!(kind(list_dir(&dir.path().join("no"))), ErrorKind::NotFound);
    }

    #[test]
    fn reading_and_writing_keep_bom_and_line_endings() {
        let dir = folder(&[("a.txt", "\u{feff}раз\r\nдва\r\n".as_bytes())]);
        let path = dir.path().join("a.txt");
        let contents = read_file(&path).unwrap();
        assert_eq!(contents, "\u{feff}раз\r\nдва\r\n");
        write_file(&path, &contents).unwrap();
        assert_eq!(fs::read(&path).unwrap(), contents.as_bytes());
    }

    #[test]
    fn refuses_binary_non_utf8_and_missing_files() {
        let dir = folder(&[("bin", b"a\0b"), ("latin", b"caf\xe9")]);
        assert_eq!(kind(read_file(&dir.path().join("bin"))), ErrorKind::Binary);
        assert_eq!(
            kind(read_file(&dir.path().join("latin"))),
            ErrorKind::Encoding
        );
        assert_eq!(kind(read_file(&dir.path().join("no"))), ErrorKind::NotFound);
    }

    #[test]
    fn writing_into_a_missing_folder_fails() {
        let dir = folder(&[]);
        let path = dir.path().join("no").join("a.txt");
        assert_eq!(kind(write_file(&path, "x")), ErrorKind::NotFound);
    }

    #[test]
    fn creates_files_and_folders_without_overwriting() {
        let dir = folder(&[("a.txt", b"keep")]);
        create_file(dir.path(), "new.txt").unwrap();
        create_dir(dir.path(), "sub").unwrap();
        assert!(dir.path().join("new.txt").is_file());
        assert!(dir.path().join("sub").is_dir());
        assert_eq!(kind(create_file(dir.path(), "a.txt")), ErrorKind::Exists);
        assert_eq!(kind(create_dir(dir.path(), "sub")), ErrorKind::Exists);
        assert_eq!(fs::read(dir.path().join("a.txt")).unwrap(), b"keep");
    }

    #[test]
    fn rejects_names_that_are_not_a_single_component() {
        let dir = folder(&[("a.txt", b"")]);
        for name in ["", ".", "..", "a/b", "../x"] {
            assert_eq!(
                kind(create_file(dir.path(), name)),
                ErrorKind::InvalidName,
                "{name}"
            );
            assert_eq!(
                kind(rename(&dir.path().join("a.txt"), name)),
                ErrorKind::InvalidName,
                "{name}"
            );
        }
    }

    #[cfg(windows)]
    #[test]
    fn rejects_names_windows_would_reinterpret() {
        let dir = folder(&[]);
        for name in ["a:stream", r"a\b", "a.", "a ", "a?", "a*"] {
            assert_eq!(
                kind(create_file(dir.path(), name)),
                ErrorKind::InvalidName,
                "{name}"
            );
        }
    }

    #[test]
    fn renames_without_replacing_another_file() {
        let dir = folder(&[("a.txt", b"a"), ("b.txt", b"b")]);
        let a = dir.path().join("a.txt");
        assert_eq!(kind(rename(&a, "b.txt")), ErrorKind::Exists);
        assert_eq!(fs::read(dir.path().join("b.txt")).unwrap(), b"b");
        rename(&a, "c.txt").unwrap();
        assert_eq!(fs::read(dir.path().join("c.txt")).unwrap(), b"a");
        assert_eq!(kind(rename(&a, "d.txt")), ErrorKind::NotFound);
    }

    #[test]
    fn renames_to_another_letter_case() {
        let dir = folder(&[("a.txt", b"a")]);
        rename(&dir.path().join("a.txt"), "A.txt").unwrap();
        assert_eq!(list_dir(dir.path()).unwrap()[0].name, "A.txt");
    }

    #[test]
    fn moves_to_the_trash() {
        let dir = folder(&[]);
        let unique = dir.path().file_name().unwrap().to_string_lossy();
        let name = format!("nub-trash-test-{unique}");
        let path = dir.path().join(&name);
        fs::write(&path, "x").unwrap();
        move_to_trash(&path).unwrap();
        assert!(!path.exists());

        #[cfg(any(windows, target_os = "linux"))]
        {
            let ours = trash::os_limited::list()
                .unwrap()
                .into_iter()
                .filter(|item| item.name.to_string_lossy() == name);
            trash::os_limited::purge_all(ours).unwrap();
        }
    }

    #[test]
    fn trashing_a_missing_path_fails() {
        let dir = folder(&[]);
        assert_eq!(
            kind(move_to_trash(&dir.path().join("no"))),
            ErrorKind::NotFound
        );
    }
}
