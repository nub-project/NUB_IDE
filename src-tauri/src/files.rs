use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use ignore::WalkBuilder;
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
    pub fn new(kind: ErrorKind, path: &Path, message: impl ToString) -> Self {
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

#[derive(Debug, Serialize)]
pub struct Listing {
    /// Relative to the listed folder.
    pub files: Vec<String>,
    pub truncated: bool,
}

/// Everything under `root` that `.gitignore` does not exclude, in name order.
pub fn walk(root: &Path) -> impl Iterator<Item = ignore::DirEntry> {
    let in_repository = root.ancestors().any(|dir| dir.join(".git").exists());
    let mut walk = WalkBuilder::new(root);
    walk.hidden(false)
        .filter_entry(|entry| entry.file_name() != ".git")
        .sort_by_file_name(Ord::cmp);
    // Without a repository there is no boundary, so ignore files above the folder must not apply.
    if !in_repository {
        walk.require_git(false).parents(false);
    }
    walk.build().filter_map(std::result::Result::ok)
}

/// Every file under `root` that `.gitignore` does not exclude, up to `limit`.
pub fn list_files(root: &Path, limit: usize) -> Result<Listing> {
    // The walk skips what it cannot read, which must not pass for an empty folder.
    fs::read_dir(root).map_err(|error| FileError::io(root, error))?;
    let mut files: Vec<String> = walk(root)
        .filter(|entry| entry.file_type().is_some_and(|kind| !kind.is_dir()))
        .filter_map(|entry| entry.path().strip_prefix(root).ok().map(text))
        .take(limit.saturating_add(1))
        .collect();
    let truncated = files.len() > limit;
    files.truncate(limit);
    Ok(Listing { files, truncated })
}

/// Returns the text exactly as stored, including a BOM and CRLF line endings.
pub fn read_bytes(path: &Path) -> Result<Vec<u8>> {
    fs::read(path).map_err(|error| FileError::io(path, error))
}

pub fn read_file(path: &Path) -> Result<String> {
    let bytes = read_bytes(path)?;
    if bytes.contains(&0) {
        return Err(FileError::new(ErrorKind::Binary, path, "binary file"));
    }
    String::from_utf8(bytes).map_err(|error| FileError::new(ErrorKind::Encoding, path, error))
}

pub fn write_file(path: &Path, contents: &str) -> Result<()> {
    fs::write(path, contents).map_err(|error| FileError::io(path, error))
}

/// The real location of `relative`, which must not leave `folder`, not even through a link.
pub fn resolve_inside(folder: &Path, relative: &str) -> Result<String> {
    let root = fs::canonicalize(folder).map_err(|error| FileError::io(folder, error))?;
    let mut path = root.clone();
    path.extend(relative.split('/'));
    let real = fs::canonicalize(&path).map_err(|error| FileError::io(&path, error))?;
    if !real.starts_with(&root) {
        return Err(FileError::other(&path, "leads outside its folder"));
    }
    Ok(text(&real))
}

pub fn child(parent: &Path, name: &str) -> Result<PathBuf> {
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
    fn resolves_only_what_stays_inside_the_folder() {
        let dir = folder(&[("secret", b"")]);
        let root = dir.path().join("extension");
        fs::create_dir_all(root.join("sub")).unwrap();
        fs::write(root.join("sub/a.json"), "{}").unwrap();
        let resolved = resolve_inside(&root, "sub/a.json").unwrap();
        assert_eq!(read_file(Path::new(&resolved)).unwrap(), "{}");
        assert_eq!(kind(resolve_inside(&root, "../secret")), ErrorKind::Other);
        assert_eq!(kind(resolve_inside(&root, "no.json")), ErrorKind::NotFound);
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

    fn listed(root: &Path) -> Vec<String> {
        let listing = list_files(root, 100).unwrap();
        listing
            .files
            .iter()
            .map(|path| path.replace('\\', "/"))
            .collect()
    }

    #[test]
    fn lists_files_that_gitignore_keeps() {
        let dir = folder(&[
            (".gitignore", b"*.log\nbuild/\n"),
            (".env.example", b""),
            ("app.log", b""),
        ]);
        for (path, contents) in [
            ("build/out.js", ""),
            ("src/.gitignore", "secret.txt\n"),
            ("src/secret.txt", ""),
            ("src/main.rs", ""),
        ] {
            let path = dir.path().join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, contents).unwrap();
        }
        let expected = [
            ".env.example",
            ".gitignore",
            "src/.gitignore",
            "src/main.rs",
        ];
        assert_eq!(listed(dir.path()), expected);

        fs::create_dir(dir.path().join(".git")).unwrap();
        fs::write(dir.path().join(".git/HEAD"), "").unwrap();
        assert_eq!(listed(dir.path()), expected);
        // A folder inside a repository obeys the ignore files above it.
        assert_eq!(listed(&dir.path().join("src")), [".gitignore", "main.rs"]);
    }

    #[test]
    fn stops_listing_at_the_limit() {
        let dir = folder(&[("a", b""), ("b", b""), ("c", b"")]);
        let listing = list_files(dir.path(), 2).unwrap();
        assert_eq!(listing.files, ["a", "b"]);
        assert!(listing.truncated);
        assert!(!list_files(dir.path(), 3).unwrap().truncated);
    }

    #[test]
    fn listing_files_of_a_missing_folder_fails() {
        let dir = folder(&[]);
        assert_eq!(
            kind(list_files(&dir.path().join("no"), 1)),
            ErrorKind::NotFound
        );
    }
}
