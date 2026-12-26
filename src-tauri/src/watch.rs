use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::thread;
use std::time::{Duration, Instant};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};

/// The changed paths, or `None` when there are too many to tell and everything must be checked.
pub type Changes = Option<Vec<String>>;

const QUIET: Duration = Duration::from_millis(100);
// A build that never pauses must still be reported.
const LONGEST: Duration = Duration::from_secs(1);
const MANY: usize = 500;

pub struct Watching {
    watcher: RecommendedWatcher,
    watched: HashMap<PathBuf, RecursiveMode>,
}

pub fn start(report: impl Fn(Changes) + Send + 'static) -> notify::Result<Watching> {
    let (sender, receiver) = mpsc::channel();
    let watcher = notify::recommended_watcher(move |event: notify::Result<Event>| {
        // Sending fails only while the watcher is being dropped.
        let _ = sender.send(event);
    })?;
    thread::spawn(move || batch(receiver, report));
    Ok(Watching {
        watcher,
        watched: HashMap::new(),
    })
}

impl Watching {
    /// Watches `folder` with all that is in it, and the entries of each of `others`.
    pub fn set(&mut self, folder: Option<&Path>, others: &[PathBuf]) -> notify::Result<()> {
        let mut wanted: HashMap<PathBuf, RecursiveMode> = others
            .iter()
            .filter(|dir| dir.is_dir())
            .map(|dir| (dir.clone(), RecursiveMode::NonRecursive))
            .collect();
        if let Some(folder) = folder.filter(|folder| folder.is_dir()) {
            wanted.insert(folder.to_path_buf(), RecursiveMode::Recursive);
        }
        let watcher = &mut self.watcher;
        self.watched.retain(|dir, mode| {
            let keep = wanted.get(dir) == Some(mode) && dir.is_dir();
            if !keep {
                // It fails when the folder is gone, and with it the watch.
                let _ = watcher.unwatch(dir);
            }
            keep
        });
        let mut failure = Ok(());
        for (dir, mode) in wanted {
            if self.watched.contains_key(&dir) {
                continue;
            }
            match watcher.watch(&dir, mode) {
                Ok(()) => drop(self.watched.insert(dir, mode)),
                Err(error) => failure = Err(error),
            }
        }
        failure
    }
}

// Git rewrites its own files all the time, and the editor shows none of them.
fn hidden(path: &Path) -> bool {
    path.components().any(|part| part.as_os_str() == ".git")
}

fn add(event: notify::Result<Event>, paths: &mut BTreeSet<String>, lost: &mut bool) {
    match event {
        // Reading a file is an event too, and the editor reads what has changed.
        Ok(event) if matches!(event.kind, EventKind::Access(_)) => {}
        Ok(event) => {
            *lost |= event.need_rescan();
            paths.extend(
                event
                    .paths
                    .iter()
                    .filter(|path| !hidden(path))
                    .map(|path| path.to_string_lossy().into_owned()),
            );
        }
        Err(_) => *lost = true,
    }
}

fn batch(events: Receiver<notify::Result<Event>>, report: impl Fn(Changes)) {
    while let Ok(first) = events.recv() {
        let mut paths = BTreeSet::new();
        let mut lost = false;
        add(first, &mut paths, &mut lost);
        let end = Instant::now() + LONGEST;
        while Instant::now() < end {
            match events.recv_timeout(QUIET) {
                Ok(event) => add(event, &mut paths, &mut lost),
                Err(RecvTimeoutError::Timeout | RecvTimeoutError::Disconnected) => break,
            }
            // No use in collecting what will not be listed.
            if paths.len() > MANY {
                lost = true;
                paths.clear();
            }
        }
        if lost {
            report(None);
        } else if !paths.is_empty() {
            report(Some(paths.into_iter().collect()));
        }
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    fn watching() -> (Watching, Receiver<Changes>) {
        let (sender, receiver) = mpsc::channel();
        let watching = start(move |changes| {
            let _ = sender.send(changes);
        })
        .unwrap();
        (watching, receiver)
    }

    // A watched folder may report itself and others before the awaited path.
    fn wait_for(changes: &Receiver<Changes>, wanted: &Path) {
        let wanted = wanted.to_string_lossy();
        loop {
            let paths = changes.recv_timeout(Duration::from_secs(10)).unwrap();
            if paths.is_none_or(|paths| paths.iter().any(|path| *path == wanted)) {
                return;
            }
        }
    }

    #[test]
    fn reports_changes_deep_in_the_folder_and_in_the_other_ones() {
        let folder = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let deep = folder.path().join("a").join("b");
        fs::create_dir_all(&deep).unwrap();
        let (mut watching, changes) = watching();
        watching
            .set(Some(folder.path()), &[other.path().to_path_buf()])
            .unwrap();

        for file in [deep.join("in.txt"), other.path().join("out.txt")] {
            fs::write(&file, "x").unwrap();
            wait_for(&changes, &file);
            fs::remove_file(&file).unwrap();
            wait_for(&changes, &file);
        }
    }

    #[test]
    fn forgets_what_is_no_longer_wanted() {
        let folder = tempfile::tempdir().unwrap();
        let (mut watching, changes) = watching();
        watching.set(Some(folder.path()), &[]).unwrap();
        watching
            .set(None, &[folder.path().join("missing")])
            .unwrap();
        assert!(watching.watched.is_empty());
        fs::write(folder.path().join("a.txt"), "x").unwrap();
        assert!(changes.recv_timeout(Duration::from_millis(500)).is_err());
    }

    #[test]
    fn leaves_out_git_and_reports_lost_events() {
        let folder = tempfile::tempdir().unwrap();
        fs::create_dir(folder.path().join(".git")).unwrap();
        let (mut watching, changes) = watching();
        watching.set(Some(folder.path()), &[]).unwrap();
        fs::write(folder.path().join(".git").join("index"), "x").unwrap();
        fs::write(folder.path().join("a.txt"), "x").unwrap();
        let paths = changes.recv_timeout(Duration::from_secs(10)).unwrap();
        assert!(paths.unwrap().iter().all(|path| !path.contains("index")));

        let mut paths = BTreeSet::new();
        let mut lost = false;
        add(Err(notify::Error::generic("lost")), &mut paths, &mut lost);
        assert!(lost);
    }
}
