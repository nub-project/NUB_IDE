use std::collections::HashMap;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::Duration;

use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Event {
    Message { body: String },
    Exit { detail: String },
}

/// The file to run for `configured`, or for `command` when nothing is configured. A bare name is
/// looked up in the absolute folders of `search`, never in the current one.
pub fn resolve(command: &str, configured: Option<&str>, search: &[PathBuf]) -> Option<PathBuf> {
    let name = configured
        .filter(|path| !path.is_empty())
        .unwrap_or(command);
    let path = Path::new(name);
    let found = |base: &Path| candidates(base).into_iter().find(|file| file.is_file());
    if path.is_absolute() {
        return found(path);
    }
    if name.contains(['/', '\\']) {
        return None;
    }
    search
        .iter()
        .filter(|folder| folder.is_absolute())
        .find_map(|folder| found(&folder.join(name)))
}

#[cfg(windows)]
fn candidates(base: &Path) -> Vec<PathBuf> {
    const RUNNABLE: [&str; 3] = ["exe", "cmd", "bat"];
    let runnable = base.extension().is_some_and(|extension| {
        RUNNABLE
            .iter()
            .any(|known| extension.eq_ignore_ascii_case(known))
    });
    if runnable {
        return vec![base.to_path_buf()];
    }
    RUNNABLE
        .iter()
        .map(|extension| {
            let mut name = base.as_os_str().to_owned();
            name.push(".");
            name.push(extension);
            PathBuf::from(name)
        })
        .collect()
}

#[cfg(not(windows))]
fn candidates(base: &Path) -> Vec<PathBuf> {
    vec![base.to_path_buf()]
}

// The standard library runs `.cmd` and `.bat` files through `cmd.exe` with safe escaping.
fn command(program: &Path, args: &[String], cwd: &Path) -> Command {
    let mut command = Command::new(program);
    command
        .args(args)
        .current_dir(cwd)
        // Keeps a wrapper script from finding programs in its current folder.
        .env("NoDefaultCurrentDirectoryInExePath", "1")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    command
}

// A wrapper script runs the real program as its child, which outlives a plain kill.
pub fn kill_tree(pid: u32) {
    #[cfg(windows)]
    let mut kill = {
        let system = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        let mut kill = command(
            &Path::new(&system).join("System32\\taskkill.exe"),
            &[],
            Path::new(&system),
        );
        kill.args(["/T", "/F", "/PID", &pid.to_string()]);
        kill
    };
    #[cfg(not(windows))]
    let mut kill = {
        let mut kill = Command::new("/bin/kill");
        kill.args(["-KILL", "--", &format!("-{pid}")]);
        kill
    };
    // It fails when the process has already gone, which is what was wanted.
    let _ = kill.output();
}

/// Everything the program prints, for reading its version.
pub fn output_of(
    program: &Path,
    args: &[String],
    cwd: &Path,
    timeout: Duration,
) -> io::Result<String> {
    let child = command(program, args, cwd).stdin(Stdio::null()).spawn()?;
    let pid = child.id();
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || sender.send(child.wait_with_output()));
    let output = receiver.recv_timeout(timeout).map_err(|_| {
        kill_tree(pid);
        io::Error::from(io::ErrorKind::TimedOut)
    })??;
    let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
    text.push_str(&String::from_utf8_lossy(&output.stderr));
    if output.status.success() {
        Ok(text)
    } else {
        Err(io::Error::other(format!("{}: {text}", output.status)))
    }
}

/// The next message of the protocol, or `None` at the end of the stream.
fn read_message(reader: &mut impl BufRead) -> io::Result<Option<String>> {
    const LIMIT: usize = 64 << 20;
    let mut length = None;
    let mut line = Vec::new();
    loop {
        line.clear();
        if reader.read_until(b'\n', &mut line)? == 0 {
            return Ok(None);
        }
        let header = String::from_utf8_lossy(&line);
        let header = header.trim_end();
        if header.is_empty() {
            if let Some(length) = length {
                let mut body = vec![0; length];
                reader.read_exact(&mut body)?;
                return String::from_utf8(body).map(Some).map_err(io::Error::other);
            }
        } else if let Some((name, value)) = header.split_once(':') {
            if name.eq_ignore_ascii_case("content-length") {
                length = value.trim().parse().ok().filter(|&length| length <= LIMIT);
            }
        }
    }
}

fn write_message(writer: &mut impl Write, body: &str) -> io::Result<()> {
    write!(writer, "Content-Length: {}\r\n\r\n{body}", body.len())?;
    writer.flush()
}

fn tail(mut stream: impl Read) -> String {
    const KEPT: usize = 2000;
    let mut kept = Vec::new();
    let mut buffer = [0; 1024];
    while let Ok(read @ 1..) = stream.read(&mut buffer) {
        kept.extend_from_slice(&buffer[..read]);
        kept.drain(..kept.len().saturating_sub(KEPT));
    }
    String::from_utf8_lossy(&kept).trim().to_string()
}

struct Running {
    pid: u32,
    input: Sender<String>,
}

#[derive(Default)]
pub struct Servers {
    running: Arc<Mutex<HashMap<u32, Running>>>,
    last: AtomicU32,
}

fn lock(running: &Mutex<HashMap<u32, Running>>) -> MutexGuard<'_, HashMap<u32, Running>> {
    running
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl Servers {
    /// `emit` receives every message of the server and, last of all, its exit.
    pub fn start(
        &self,
        program: &Path,
        args: &[String],
        cwd: &Path,
        emit: impl Fn(Event) + Send + 'static,
    ) -> io::Result<u32> {
        let mut child = command(program, args, cwd).stdin(Stdio::piped()).spawn()?;
        let (Some(mut stdin), Some(stdout), Some(stderr)) =
            (child.stdin.take(), child.stdout.take(), child.stderr.take())
        else {
            return Err(io::Error::other("the streams of the server are not piped"));
        };
        let id = self.last.fetch_add(1, Ordering::Relaxed) + 1;
        let (input, messages) = mpsc::channel::<String>();
        lock(&self.running).insert(
            id,
            Running {
                pid: child.id(),
                input,
            },
        );
        // A server that stops reading must not block the caller of `send`.
        thread::spawn(move || {
            for message in messages {
                if write_message(&mut stdin, &message).is_err() {
                    break;
                }
            }
        });
        let errors = thread::spawn(move || tail(stderr));
        let running = self.running.clone();
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            while let Ok(Some(body)) = read_message(&mut reader) {
                emit(Event::Message { body });
            }
            let status = finish(&running, id, &mut child);
            let mut detail = errors.join().unwrap_or_default();
            if detail.is_empty() {
                detail = status;
            }
            emit(Event::Exit { detail });
        });
        Ok(id)
    }

    pub fn send(&self, id: u32, message: String) {
        if let Some(server) = lock(&self.running).get(&id) {
            // It fails only when the server is going away, which its exit reports.
            let _ = server.input.send(message);
        }
    }

    pub fn stop(&self, id: u32) {
        // Killed under the lock: the process is not reaped before that, so the id is still its own.
        let mut running = lock(&self.running);
        if let Some(server) = running.remove(&id) {
            kill_tree(server.pid);
        }
    }

    pub fn stop_all(&self) {
        for (_, server) in lock(&self.running).drain() {
            kill_tree(server.pid);
        }
    }
}

fn finish(running: &Mutex<HashMap<u32, Running>>, id: u32, child: &mut Child) -> String {
    // The output has ended, but the process may still be there.
    if let Some(server) = lock(running).remove(&id) {
        if !matches!(child.try_wait(), Ok(Some(_))) {
            kill_tree(server.pid);
        }
    }
    child
        .wait()
        .map_or_else(|error| error.to_string(), |status| status.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read_all(bytes: &[u8]) -> Vec<String> {
        // One byte at a time, as a pipe may deliver it.
        let mut reader = BufReader::with_capacity(1, bytes);
        std::iter::from_fn(|| read_message(&mut reader).unwrap()).collect()
    }

    #[test]
    fn frames_messages_by_bytes() {
        let mut bytes = b"stray line\n".to_vec();
        write_message(&mut bytes, "{\"text\":\"Привіт 🙂\"}").unwrap();
        bytes.extend_from_slice(b"content-length: 2\r\nContent-Type: application/json\r\n\r\n{}");
        assert_eq!(read_all(&bytes), ["{\"text\":\"Привіт 🙂\"}", "{}"]);
    }

    #[test]
    fn keeps_only_the_end_of_the_errors() {
        let text = format!("{}end\n", "x".repeat(5000));
        let kept = tail(text.as_bytes());
        assert!(kept.ends_with("xend"));
        assert!(kept.len() < 2001);
    }

    fn program(folder: &Path, name: &str) -> PathBuf {
        let file = folder.join(if cfg!(windows) {
            format!("{name}.cmd")
        } else {
            name.to_string()
        });
        std::fs::write(&file, "").unwrap();
        file
    }

    #[test]
    fn resolves_the_configured_program_before_the_named_one() {
        let dir = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let named = program(dir.path(), "server");
        let configured = program(other.path(), "custom");
        let search = [PathBuf::from("relative"), dir.path().to_path_buf()];

        assert_eq!(resolve("server", None, &search), Some(named.clone()));
        assert_eq!(resolve("server", Some(""), &search), Some(named.clone()));
        assert_eq!(resolve("other", Some("server"), &search), Some(named));
        let path = configured.to_str().unwrap();
        assert_eq!(resolve("server", Some(path), &search), Some(configured));
        let missing = other.path().join("missing");
        assert_eq!(resolve("server", missing.to_str(), &search), None);
        assert_eq!(resolve("server", Some("./server"), &search), None);
        assert_eq!(resolve("absent", None, &search), None);
    }

    #[test]
    fn runs_a_script_in_a_folder_with_a_space() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("with space");
        std::fs::create_dir(&folder).unwrap();
        let script = program(&folder, "version");
        #[cfg(windows)]
        std::fs::write(&script, "@echo tool 1.2.3 %~1\r\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::write(&script, "#!/bin/sh\necho tool 1.2.3 \"$1\"\n").unwrap();
            std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
        }

        let output = output_of(
            &script,
            &["a b".to_string()],
            dir.path(),
            Duration::from_secs(30),
        )
        .unwrap();

        assert_eq!(output.trim(), "tool 1.2.3 a b");
    }

    #[test]
    fn relays_messages_and_reports_the_exit() {
        let dir = tempfile::tempdir().unwrap();
        let script = program(dir.path(), "echo");
        // Prints back whatever one message it is sent, then stays until it is stopped.
        #[cfg(windows)]
        let (program_path, args) = {
            std::fs::write(
                &script,
                "@powershell -NoProfile -Command \"$i=[Console]::OpenStandardInput();\
                 $o=[Console]::OpenStandardOutput();$i.CopyTo($o,1)\"\r\n",
            )
            .unwrap();
            (script, Vec::new())
        };
        #[cfg(not(windows))]
        let (program_path, args) = {
            drop(script);
            (PathBuf::from("/bin/cat"), Vec::new())
        };
        let servers = Servers::default();
        let (sender, events) = mpsc::channel();

        let id = servers
            .start(&program_path, &args, dir.path(), move |event| {
                let _ = sender.send(event);
            })
            .unwrap();
        servers.send(id, "{\"a\":\"ї\"}".to_string());

        let wait = Duration::from_secs(30);
        assert_eq!(
            events.recv_timeout(wait).unwrap(),
            Event::Message {
                body: "{\"a\":\"ї\"}".to_string()
            }
        );
        servers.stop(id);
        assert!(matches!(
            events.recv_timeout(wait).unwrap(),
            Event::Exit { .. }
        ));
    }
}
