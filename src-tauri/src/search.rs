use std::collections::HashMap;
use std::fs;
use std::path::Path;

use grep_matcher::{Captures, Matcher};
use grep_regex::{RegexMatcher, RegexMatcherBuilder};
use serde::{Deserialize, Serialize};

use crate::files::{self, FileError, Result};

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Query {
    pub text: String,
    pub case_sensitive: bool,
    pub whole_word: bool,
    pub regex: bool,
}

/// A document of the editor, searched instead of its file and never written here.
#[derive(Debug, Deserialize)]
pub struct OpenFile {
    pub id: u32,
    pub path: String,
    /// With "\n" line endings and without a BOM.
    pub text: String,
}

/// Lines and columns start at 1; columns count UTF-16 units, as the editor does.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Match {
    pub line: usize,
    pub column: usize,
    pub end_column: usize,
    pub before: String,
    pub text: String,
    pub after: String,
}

#[derive(Debug, Serialize)]
pub struct FileMatches {
    pub path: String,
    /// Relative to the searched folder.
    pub name: String,
    pub matches: Vec<Match>,
}

#[derive(Debug, Serialize)]
pub struct Found {
    pub files: Vec<FileMatches>,
    pub truncated: bool,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Edit {
    pub line: usize,
    pub column: usize,
    pub end_column: usize,
    pub text: String,
}

#[derive(Debug, Serialize)]
pub struct OpenEdits {
    pub id: u32,
    pub edits: Vec<Edit>,
}

#[derive(Debug, Serialize, Default)]
pub struct Replaced {
    pub matches: usize,
    pub files: usize,
    /// What the editor has to change itself.
    pub open: Vec<OpenEdits>,
    /// Files that could not be written, relative to the folder.
    pub failed: Vec<String>,
}

// A longer file is most likely data, and is read whole.
const MAX_FILE: u64 = 32 * 1024 * 1024;

fn matcher(query: &Query) -> std::result::Result<RegexMatcher, String> {
    RegexMatcherBuilder::new()
        .case_insensitive(!query.case_sensitive)
        .word(query.whole_word)
        .fixed_strings(!query.regex)
        .build(&query.text)
        // The full report quotes the pattern as wrapped by the builder, not as typed.
        .map_err(|error| {
            let report = error.to_string();
            let reason = report.lines().last().unwrap_or_default();
            reason.trim_start_matches("error: ").to_string()
        })
}

/// Lines with their terminators kept apart, so that a replacement leaves them as they were.
fn lines(mut rest: &str) -> impl Iterator<Item = (&str, &str)> {
    std::iter::from_fn(move || {
        if rest.is_empty() {
            return None;
        }
        let end = rest.find(['\r', '\n']).unwrap_or(rest.len());
        let width = if rest[end..].starts_with("\r\n") {
            2
        } else {
            usize::from(end < rest.len())
        };
        let found = (&rest[..end], &rest[end..end + width]);
        rest = &rest[end + width..];
        Some(found)
    })
}

/// The non-empty matches of one line. Searching and replacing must both go through here.
fn each_match(
    matcher: &RegexMatcher,
    line: &str,
    mut found: impl FnMut(usize, usize, &<RegexMatcher as Matcher>::Captures) -> bool,
) {
    let Ok(mut captures) = matcher.new_captures() else {
        return;
    };
    // The regex engine reports no errors while searching.
    let _ = matcher.captures_iter(line.as_bytes(), &mut captures, |captures| {
        match captures.get(0) {
            Some(range) if !range.is_empty() => found(range.start(), range.end(), captures),
            _ => true,
        }
    });
}

fn utf16(text: &str) -> usize {
    text.encode_utf16().count()
}

fn preview(line: &str, start: usize, end: usize) -> (String, String, String) {
    // Short, so that the match itself stays visible in a narrow side bar.
    let before = line[..start].trim_start();
    let before = match before.char_indices().rev().nth(11) {
        Some((from, _)) if from > 0 => format!("…{}", before[from..].trim_start()),
        _ => before.to_string(),
    };
    let clip = |text: &str| text.chars().take(100).collect();
    (before, clip(&line[start..end]), clip(&line[end..]))
}

/// Adds at most `room` matches of `text` and tells whether there were more.
fn find(matcher: &RegexMatcher, text: &str, room: usize, matches: &mut Vec<Match>) -> bool {
    let mut more = false;
    for (index, (line, _)) in lines(text).enumerate() {
        // Counted on from the previous match: a long line may have thousands.
        let (mut at, mut column) = (0, 1);
        each_match(matcher, line, |start, end, _| {
            if matches.len() == room {
                more = true;
                return false;
            }
            column += utf16(&line[at..start]);
            at = start;
            let (before, found, after) = preview(line, start, end);
            matches.push(Match {
                line: index + 1,
                column,
                end_column: column + utf16(&line[start..end]),
                before,
                text: found,
                after,
            });
            true
        });
        if more {
            break;
        }
    }
    more
}

/// The new text, and the same change as edits of the old one.
fn substitute(
    matcher: &RegexMatcher,
    text: &str,
    replacement: &str,
    expand: bool,
) -> (String, Vec<Edit>) {
    let mut result = String::with_capacity(text.len());
    let mut edits = Vec::new();
    for (index, (line, terminator)) in lines(text).enumerate() {
        let (mut copied, mut column) = (0, 1);
        each_match(matcher, line, |start, end, captures| {
            let new = if expand {
                let mut bytes = Vec::new();
                captures.interpolate(
                    |name| matcher.capture_index(name),
                    line.as_bytes(),
                    replacement.as_bytes(),
                    &mut bytes,
                );
                String::from_utf8_lossy(&bytes).into_owned()
            } else {
                replacement.to_string()
            };
            column += utf16(&line[copied..start]);
            let end_column = column + utf16(&line[start..end]);
            result.push_str(&line[copied..start]);
            result.push_str(&new);
            edits.push(Edit {
                line: index + 1,
                column,
                end_column,
                text: new,
            });
            column = end_column;
            copied = end;
            true
        });
        result.push_str(&line[copied..]);
        result.push_str(terminator);
    }
    (result, edits)
}

// Windows paths name the same file in any letter case and with either separator.
fn key(path: &str) -> String {
    if cfg!(windows) {
        path.to_lowercase().replace('/', "\\")
    } else {
        path.to_string()
    }
}

enum Source<'a> {
    Open(&'a OpenFile),
    Disk(String),
}

/// Calls `visit` with every searchable file until it returns false.
fn each_file(
    root: &Path,
    open: &[OpenFile],
    mut visit: impl FnMut(&Path, String, Source) -> bool,
) -> Result<()> {
    // The walk skips what it cannot read, which must not pass for an empty folder.
    fs::read_dir(root).map_err(|error| FileError::io(root, error))?;
    let open: HashMap<String, &OpenFile> =
        open.iter().map(|file| (key(&file.path), file)).collect();
    for entry in files::walk(root) {
        // Links are left alone: writing through one could change a file outside the folder.
        if !entry.file_type().is_some_and(|kind| kind.is_file()) {
            continue;
        }
        let path = entry.path();
        let Ok(name) = path.strip_prefix(root) else {
            continue;
        };
        let source = match open.get(&key(&path.to_string_lossy())) {
            Some(file) => Source::Open(file),
            None => {
                if entry.metadata().is_ok_and(|found| found.len() > MAX_FILE) {
                    continue;
                }
                // What the editor would refuse to open is not searched either.
                let Ok(text) = files::read_file(path) else {
                    continue;
                };
                Source::Disk(text)
            }
        };
        if !visit(path, name.to_string_lossy().into_owned(), source) {
            break;
        }
    }
    Ok(())
}

fn without_bom(text: &str) -> (&str, &str) {
    text.split_at(if text.starts_with('\u{feff}') { 3 } else { 0 })
}

pub fn search(
    root: &Path,
    query: &Query,
    open: &[OpenFile],
    limit: usize,
) -> std::result::Result<Found, SearchError> {
    let matcher = matcher(query).map_err(|pattern| SearchError::Pattern { pattern })?;
    let mut found = Found {
        files: Vec::new(),
        truncated: false,
    };
    let mut total = 0;
    each_file(root, open, |path, name, source| {
        let text = match &source {
            Source::Open(file) => &file.text,
            Source::Disk(text) => without_bom(text).1,
        };
        let mut matches = Vec::new();
        found.truncated = find(&matcher, text, limit - total, &mut matches);
        total += matches.len();
        if !matches.is_empty() {
            found.files.push(FileMatches {
                path: path.to_string_lossy().into_owned(),
                name,
                matches,
            });
        }
        !found.truncated
    })
    .map_err(SearchError::Folder)?;
    Ok(found)
}

/// Without `write`, only tells what would be replaced.
pub fn replace(
    root: &Path,
    query: &Query,
    replacement: &str,
    open: &[OpenFile],
    write: bool,
) -> std::result::Result<Replaced, SearchError> {
    let matcher = matcher(query).map_err(|pattern| SearchError::Pattern { pattern })?;
    let mut done = Replaced::default();
    each_file(root, open, |path, name, source| {
        let count = match source {
            Source::Open(file) => {
                let (_, edits) = substitute(&matcher, &file.text, replacement, query.regex);
                let count = edits.len();
                if count > 0 {
                    done.open.push(OpenEdits { id: file.id, edits });
                }
                count
            }
            Source::Disk(stored) => {
                let (bom, text) = without_bom(&stored);
                let (new, edits) = substitute(&matcher, text, replacement, query.regex);
                let written = !write
                    || edits.is_empty()
                    || files::write_file(path, &format!("{bom}{new}")).is_ok();
                if written {
                    edits.len()
                } else {
                    done.failed.push(name);
                    0
                }
            }
        };
        done.matches += count;
        done.files += usize::from(count > 0);
        true
    })
    .map_err(SearchError::Folder)?;
    Ok(done)
}

#[derive(Debug, Serialize)]
#[serde(untagged)]
pub enum SearchError {
    /// The regular expression is wrong.
    Pattern {
        pattern: String,
    },
    Folder(FileError),
}

#[cfg(test)]
mod tests {
    #[test]
    fn keeps_the_match_near_the_start_of_the_preview() {
        let line = "  one two three four needle";
        let start = line.find("needle").unwrap();
        let (before, found, _) = super::preview(line, start, line.len());
        assert_eq!(
            (before.as_str(), found.as_str()),
            ("…three four ", "needle")
        );
        let (before, ..) = super::preview("  короткий needle", 19, 25);
        assert_eq!(before, "короткий ");
    }

    use super::*;

    fn query(text: &str) -> Query {
        Query {
            text: text.into(),
            ..Query::default()
        }
    }

    fn regex(text: &str) -> Query {
        Query {
            regex: true,
            ..query(text)
        }
    }

    fn folder(files: &[(&str, &str)]) -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        for (name, text) in files {
            fs::write(dir.path().join(name), text).unwrap();
        }
        dir
    }

    fn read(dir: &tempfile::TempDir, name: &str) -> String {
        fs::read_to_string(dir.path().join(name)).unwrap()
    }

    fn open(dir: &tempfile::TempDir, name: &str, text: &str) -> OpenFile {
        OpenFile {
            id: 7,
            path: dir.path().join(name).to_string_lossy().into_owned(),
            text: text.into(),
        }
    }

    fn places(dir: &tempfile::TempDir, query: &Query) -> Vec<(String, usize, usize, usize)> {
        search(dir.path(), query, &[], 100)
            .unwrap()
            .files
            .into_iter()
            .flat_map(|file| {
                file.matches
                    .into_iter()
                    .map(move |m| (file.name.clone(), m.line, m.column, m.end_column))
            })
            .collect()
    }

    fn at(name: &str, line: usize, column: usize, end: usize) -> (String, usize, usize, usize) {
        (name.into(), line, column, end)
    }

    #[test]
    fn finds_cyrillic_in_any_case_and_counts_columns_in_utf16() {
        let dir = folder(&[("a.txt", "😀 Кіт і кітка\r\nКІТ\n")]);
        assert_eq!(
            places(&dir, &query("кіт")),
            [
                at("a.txt", 1, 4, 7),
                at("a.txt", 1, 10, 13),
                at("a.txt", 2, 1, 4)
            ]
        );
        let word = Query {
            whole_word: true,
            ..query("кіт")
        };
        assert_eq!(
            places(&dir, &word),
            [at("a.txt", 1, 4, 7), at("a.txt", 2, 1, 4)]
        );
        let exact = Query {
            case_sensitive: true,
            ..query("кіт")
        };
        assert_eq!(places(&dir, &exact), [at("a.txt", 1, 10, 13)]);
    }

    #[test]
    fn matches_stay_within_their_line() {
        let dir = folder(&[("a.txt", "one  \r\ntwo\r\n")]);
        assert_eq!(places(&dir, &regex(r"\s+")), [at("a.txt", 1, 4, 6)]);
        assert_eq!(places(&dir, &regex("o$")), [at("a.txt", 2, 3, 4)]);
        assert!(places(&dir, &regex("^")).is_empty());
        assert!(places(&dir, &query("o.e")).is_empty());
    }

    #[test]
    fn skips_ignored_and_binary_files_and_stops_at_the_limit() {
        let dir = folder(&[
            (".gitignore", "secret.txt\n"),
            ("secret.txt", "x"),
            ("binary.bin", "x\0"),
            ("a.txt", "x x"),
            ("b.txt", "x"),
        ]);
        let all = search(dir.path(), &query("x"), &[], 3).unwrap();
        let names: Vec<_> = all.files.iter().map(|file| file.name.as_str()).collect();
        assert_eq!(names, [".gitignore", "a.txt"]);
        assert!(!places(&dir, &query("x"))
            .iter()
            .any(|(name, ..)| name == "secret.txt" || name == "binary.bin"));
        assert!(all.truncated);
        assert!(!search(dir.path(), &query("x"), &[], 4).unwrap().truncated);
    }

    #[test]
    fn reports_a_wrong_pattern_and_a_missing_folder() {
        let dir = folder(&[]);
        assert!(matches!(
            search(dir.path(), &regex("("), &[], 1),
            Err(SearchError::Pattern { pattern }) if pattern == "unclosed group"
        ));
        assert!(matches!(
            replace(&dir.path().join("none"), &query("x"), "", &[], true),
            Err(SearchError::Folder(_))
        ));
    }

    #[test]
    fn replacing_keeps_the_bom_and_every_line_ending() {
        let dir = folder(&[("a.txt", "\u{feff}кіт\r\nКіт\nпес\rкіт")]);
        let done = replace(dir.path(), &query("кіт"), "лис", &[], true).unwrap();
        assert_eq!((done.matches, done.files), (3, 1));
        assert_eq!(read(&dir, "a.txt"), "\u{feff}лис\r\nлис\nпес\rлис");
    }

    #[test]
    fn groups_expand_only_for_a_regular_expression() {
        let dir = folder(&[("a.txt", "key=value\r\n")]);
        let swap = Query {
            whole_word: true,
            ..regex(r"(\w+)=(\w+)")
        };
        replace(dir.path(), &swap, "$2=$1", &[], true).unwrap();
        assert_eq!(read(&dir, "a.txt"), "value=key\r\n");
        replace(dir.path(), &query("value"), "$1", &[], true).unwrap();
        assert_eq!(read(&dir, "a.txt"), "$1=key\r\n");
    }

    #[test]
    fn a_dry_run_counts_what_replacing_then_changes() {
        let dir = folder(&[("a.txt", "x x"), ("b.txt", "x")]);
        let dry = replace(dir.path(), &query("x"), "y", &[], false).unwrap();
        assert_eq!(read(&dir, "a.txt"), "x x");
        let done = replace(dir.path(), &query("x"), "y", &[], true).unwrap();
        assert_eq!((dry.matches, dry.files), (done.matches, done.files));
        assert_eq!((done.matches, done.files), (3, 2));
    }

    #[test]
    fn an_open_file_is_searched_as_edited_and_never_written() {
        let dir = folder(&[("a.txt", "old")]);
        let mut edited = open(&dir, "a.txt", "😀 new new");
        if cfg!(windows) {
            edited.path = edited.path.to_uppercase().replace('\\', "/");
        }
        let files = [edited];
        assert!(search(dir.path(), &query("old"), &files, 9)
            .unwrap()
            .files
            .is_empty());
        let done = replace(dir.path(), &query("new"), "newer", &files, true).unwrap();
        assert_eq!(read(&dir, "a.txt"), "old");
        assert_eq!((done.matches, done.files), (2, 1));
        let edit = |column| Edit {
            line: 1,
            column,
            end_column: column + 3,
            text: "newer".into(),
        };
        assert_eq!(done.open[0].id, 7);
        assert_eq!(done.open[0].edits, [edit(4), edit(8)]);
    }

    #[test]
    fn a_file_that_cannot_be_written_is_reported_and_the_rest_replaced() {
        let dir = folder(&[("a.txt", "x"), ("b.txt", "x")]);
        let locked = dir.path().join("a.txt");
        let mut permissions = fs::metadata(&locked).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&locked, permissions).unwrap();
        let done = replace(dir.path(), &query("x"), "y", &[], true).unwrap();
        assert_eq!(done.failed, ["a.txt"]);
        assert_eq!((done.matches, done.files), (1, 1));
        assert_eq!(read(&dir, "b.txt"), "y");
    }
}
