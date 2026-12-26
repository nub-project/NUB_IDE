use std::collections::HashMap;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};

#[derive(Debug, PartialEq)]
pub enum Event {
    Output(Vec<u8>),
    Exit(u32),
}

pub struct Shell {
    pub name: String,
    program: PathBuf,
    args: &'static [&'static str],
}

impl Shell {
    pub fn command(&self) -> CommandBuilder {
        let mut command = CommandBuilder::new(&self.program);
        command.args(self.args);
        #[cfg(windows)]
        // Git Bash would otherwise leave the folder of the terminal for the home one.
        command.env("CHERE_INVOKING", "1");
        command.env("TERM", "xterm-256color");
        command
    }
}

/// The shells found on the computer, the default one first. `search` is the `PATH`.
#[cfg(windows)]
pub fn shells(search: &[PathBuf]) -> Vec<Shell> {
    let folder = |variable| std::env::var_os(variable).map(PathBuf::from);
    let system = folder("SystemRoot")
        .unwrap_or_else(|| "C:\\Windows".into())
        .join("System32");
    // Not `bash` from the `PATH`: that is often the launcher of WSL.
    let git = crate::servers::resolve("git", None, search);
    let installed = [("ProgramFiles", "Git"), ("LOCALAPPDATA", "Programs\\Git")]
        .into_iter()
        .filter_map(|(variable, path)| Some(folder(variable)?.join(path)));
    let bash = git
        .iter()
        .flat_map(|git| git.ancestors().skip(2).take(2).map(Path::to_path_buf))
        .chain(installed)
        .map(|root| root.join("bin\\bash.exe"))
        .find(|bash| bash.is_file());
    // Full paths: a bare name would be looked up in the opened folder first.
    [
        (
            "PowerShell",
            Some(system.join("WindowsPowerShell\\v1.0\\powershell.exe")),
            &["-NoLogo"][..],
        ),
        (
            "PowerShell 7",
            crate::servers::resolve("pwsh", None, search),
            &["-NoLogo"],
        ),
        ("Git Bash", bash, &["--login", "-i"]),
        ("Command Prompt", Some(system.join("cmd.exe")), &[]),
    ]
    .into_iter()
    .filter_map(|(name, program, args)| {
        Some(Shell {
            name: name.to_string(),
            program: program?,
            args,
        })
    })
    .collect()
}

/// The shells found on the computer, the default one first.
#[cfg(not(windows))]
pub fn shells(_search: &[PathBuf]) -> Vec<Shell> {
    let default = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".to_string());
    let listed = std::fs::read_to_string("/etc/shells").unwrap_or_default();
    let mut found: Vec<Shell> = Vec::new();
    for path in std::iter::once(default.as_str()).chain(listed.lines()) {
        let program = PathBuf::from(path.trim());
        let Some(name) = program.file_name() else {
            continue;
        };
        let name = name.to_string_lossy().into_owned();
        // `/bin` and `/usr/bin` often list the same shell twice.
        let known = found.iter().any(|shell| shell.name == name);
        if !known && program.is_absolute() && program.is_file() {
            found.push(Shell {
                name,
                program,
                args: &[],
            });
        }
    }
    found
}

/// Runs `program` itself, with no shell that would read `args` as commands.
pub fn program(program: &Path, args: &[String]) -> io::Result<CommandBuilder> {
    #[cfg(windows)]
    let mut command = if is_script(program) {
        script(program, args)?
    } else {
        let mut command = CommandBuilder::new(program);
        command.args(args);
        command
    };
    #[cfg(not(windows))]
    let mut command = {
        let mut command = CommandBuilder::new(program);
        command.args(args);
        command.env("TERM", "xterm-256color");
        command
    };
    // Keeps a wrapper script from finding programs in the folder of the user.
    command.env("NoDefaultCurrentDirectoryInExePath", "1");
    Ok(command)
}

#[cfg(windows)]
fn is_script(program: &Path) -> bool {
    program.extension().is_some_and(|extension| {
        extension.eq_ignore_ascii_case("cmd") || extension.eq_ignore_ascii_case("bat")
    })
}

// Only `cmd.exe` runs scripts, and it takes `&` or `^` in an unquoted argument for its own, while
// the PTY library quotes only what has spaces. So the quoted line travels in a variable, which is
// expanded once: what it holds is not expanded again.
#[cfg(windows)]
fn script(program: &Path, args: &[String]) -> io::Result<CommandBuilder> {
    let parts = std::iter::once(program.to_string_lossy())
        .chain(args.iter().map(|arg| arg.as_str().into()));
    let mut line = Vec::new();
    for part in parts {
        if part.contains(['"', '\r', '\n']) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                format!("a script cannot be given {part}"),
            ));
        }
        line.push(format!("\"{part}\""));
    }
    let system = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
    let mut command = CommandBuilder::new(Path::new(&system).join("System32\\cmd.exe"));
    command.args(["/d", "/v:off", "/c", "%NUB_IDE_RUN%"]);
    command.env("NUB_IDE_RUN", line.join(" "));
    Ok(command)
}

struct Running {
    master: Box<dyn MasterPty + Send>,
    input: Sender<String>,
    kill: Box<dyn FnOnce() + Send>,
}

#[cfg(windows)]
fn killer(child: &dyn Child) -> Box<dyn FnOnce() + Send> {
    let pid = child.process_id();
    // Closing the console leaves what the shell started outside of it.
    Box::new(move || pid.into_iter().for_each(crate::servers::kill_tree))
}

#[cfg(not(windows))]
fn killer(child: &dyn Child) -> Box<dyn FnOnce() + Send> {
    let mut killer = child.clone_killer();
    // It fails when the shell has already gone.
    Box::new(move || drop(killer.kill()))
}

// A launcher may have started the editor with Ctrl+C ignored, which every child inherits: the key
// would then never interrupt anything in a terminal.
#[cfg(windows)]
fn heed_ctrl_c() {
    #[link(name = "kernel32")]
    extern "system" {
        fn SetConsoleCtrlHandler(handler: *const std::ffi::c_void, add: i32) -> i32;
    }
    // Safety: a null handler only clears the "ignore Ctrl+C" attribute of this process.
    unsafe { SetConsoleCtrlHandler(std::ptr::null(), 0) };
}

#[derive(Default)]
pub struct Terminals {
    running: Arc<Mutex<HashMap<u32, Running>>>,
    last: AtomicU32,
}

fn lock(running: &Mutex<HashMap<u32, Running>>) -> MutexGuard<'_, HashMap<u32, Running>> {
    running.lock().unwrap_or_else(PoisonError::into_inner)
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        cols: cols.max(1),
        rows: rows.max(1),
        pixel_width: 0,
        pixel_height: 0,
    }
}

impl Terminals {
    /// `emit` receives everything the program writes and, last of all, its exit code.
    pub fn start(
        &self,
        mut command: CommandBuilder,
        cwd: &Path,
        (cols, rows): (u16, u16),
        emit: impl Fn(Event) + Send + Sync + 'static,
    ) -> io::Result<u32> {
        command.cwd(cwd);
        #[cfg(windows)]
        heed_ctrl_c();
        let pair = native_pty_system()
            .openpty(size(cols, rows))
            .map_err(io::Error::other)?;
        let mut reader = pair.master.try_clone_reader().map_err(io::Error::other)?;
        let mut writer = pair.master.take_writer().map_err(io::Error::other)?;
        let mut child = pair
            .slave
            .spawn_command(command)
            .map_err(io::Error::other)?;
        // Otherwise the output never ends.
        drop(pair.slave);
        let id = self.last.fetch_add(1, Ordering::Relaxed) + 1;
        let (input, typed) = mpsc::channel::<String>();
        lock(&self.running).insert(
            id,
            Running {
                master: pair.master,
                input,
                kill: killer(child.as_ref()),
            },
        );
        // A program that stops reading must not block the caller of `write`.
        thread::spawn(move || {
            for data in typed {
                if writer.write_all(data.as_bytes()).is_err() {
                    break;
                }
            }
        });
        let emit = Arc::new(emit);
        let output = emit.clone();
        let (ended, end) = mpsc::channel::<()>();
        thread::spawn(move || {
            let mut buffer = [0; 16 * 1024];
            while let Ok(read @ 1..) = reader.read(&mut buffer) {
                output(Event::Output(buffer[..read].to_vec()));
            }
            drop(ended);
        });
        let running = self.running.clone();
        thread::spawn(move || {
            let code = child.wait().map_or(1, |status| status.exit_code());
            // On Windows the output ends only when the console is closed.
            let closed = lock(&running).remove(&id);
            drop(closed);
            // A background job may keep the console of a Unix shell open for ever.
            let _ = end.recv_timeout(Duration::from_secs(1));
            emit(Event::Exit(code));
        });
        Ok(id)
    }

    pub fn write(&self, id: u32, data: String) {
        if let Some(terminal) = lock(&self.running).get(&id) {
            // It fails only when the program is going away, which its exit reports.
            let _ = terminal.input.send(data);
        }
    }

    pub fn resize(&self, id: u32, cols: u16, rows: u16) {
        if let Some(terminal) = lock(&self.running).get(&id) {
            // It fails only when the program is going away.
            let _ = terminal.master.resize(size(cols, rows));
        }
    }

    pub fn close(&self, id: u32) {
        let closed = lock(&self.running).remove(&id);
        if let Some(terminal) = closed {
            (terminal.kill)();
        }
    }

    pub fn close_all(&self) {
        let closed: Vec<Running> = lock(&self.running).drain().map(|(_, one)| one).collect();
        for terminal in closed {
            (terminal.kill)();
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc::Receiver;

    use super::*;

    const WAIT: Duration = Duration::from_secs(60);

    struct Session {
        terminals: Terminals,
        id: u32,
        events: Receiver<Event>,
        seen: String,
    }

    impl Session {
        fn start() -> Session {
            #[cfg(windows)]
            let command = {
                let mut command = shells(&[])[0].command();
                // Without PSReadLine, what the tests type stays out of the user's history.
                command.args([
                    "-NoProfile",
                    "-NoExit",
                    "-Command",
                    "Remove-Module PSReadLine",
                ]);
                command
            };
            #[cfg(not(windows))]
            let command = CommandBuilder::new("/bin/sh");
            Session::run(command)
        }

        fn run(command: CommandBuilder) -> Session {
            let terminals = Terminals::default();
            let (sender, events) = mpsc::channel();
            let dir = std::env::temp_dir();
            let id = terminals
                .start(command, &dir, (200, 30), move |event| {
                    let _ = sender.send(event);
                })
                .unwrap();
            Session {
                terminals,
                id,
                events,
                seen: String::new(),
            }
        }

        fn send(&self, line: &str) {
            self.terminals.write(self.id, format!("{line}\r"));
        }

        fn next(&mut self) -> Event {
            let event = self
                .events
                .recv_timeout(WAIT)
                .unwrap_or_else(|_| panic!("nothing more after: {}", self.seen));
            if let Event::Output(bytes) = &event {
                let text = String::from_utf8_lossy(bytes);
                // ConPTY waits to be told where the cursor is, as a real terminal would.
                if text.contains("\u{1b}[6n") {
                    self.terminals.write(self.id, "\u{1b}[1;1R".to_string());
                }
                self.seen.push_str(&text);
            }
            event
        }

        fn wait_for(&mut self, text: &str) {
            let end = std::time::Instant::now() + WAIT;
            while !self.seen.contains(text) {
                assert!(std::time::Instant::now() < end, "{}", self.seen);
                assert!(matches!(self.next(), Event::Output(_)), "{}", self.seen);
            }
        }

        fn exit_code(&mut self) -> u32 {
            loop {
                if let Event::Exit(code) = self.next() {
                    return code;
                }
            }
        }
    }

    #[test]
    fn passes_cyrillic_both_ways_and_reports_the_exit() {
        let mut session = Session::start();
        // Joined by the shell, so that the echo of the typed line does not count.
        #[cfg(windows)]
        session.send("'При' + 'віт'");
        #[cfg(not(windows))]
        session.send("echo 'При''віт'");
        session.wait_for("Привіт");
        session.terminals.resize(session.id, 100, 20);
        session.send("exit 3");
        assert_eq!(session.exit_code(), 3);
    }

    #[cfg(windows)]
    #[test]
    fn a_script_gets_a_file_name_as_it_is() {
        let dir = tempfile::tempdir().unwrap();
        let folder = dir.path().join("with space");
        std::fs::create_dir(&folder).unwrap();
        let script = folder.join("run.cmd");
        std::fs::write(&script, "@if exist %1 echo found\r\n@exit 7\r\n").unwrap();
        for name in ["a b.txt", "a&ver.txt", "%TEMP% ^(x)!.txt"] {
            let file = folder.join(name);
            std::fs::write(&file, "").unwrap();
            let command = program(&script, &[file.to_string_lossy().into_owned()]).unwrap();
            let mut session = Session::run(command);
            assert_eq!(session.exit_code(), 7, "{name}: {}", session.seen);
            assert!(session.seen.contains("found"), "{name}: {}", session.seen);
        }
        assert!(program(&script, &["a\"b".to_string()]).is_err());
    }

    #[cfg(windows)]
    #[test]
    fn interrupts_a_program() {
        let mut session = Session::start();
        session.send("ping -t 127.0.0.1");
        session.wait_for("TTL=");
        session.seen.clear();
        session.terminals.write(session.id, "\u{3}".to_string());
        // The shell drops what is typed before its prompt is back.
        session.wait_for("PS ");
        session.send("'after' + 'ping'");
        session.wait_for("afterping");
    }

    #[test]
    fn closing_ends_the_shell() {
        let mut session = Session::start();
        session.terminals.close(session.id);
        session.exit_code();
        assert!(lock(&session.terminals.running).is_empty());
    }

    #[cfg(windows)]
    #[test]
    fn closing_ends_what_the_shell_started_elsewhere() {
        let mut session = Session::start();
        session.send(
            "$p = Start-Process ping '-n 90 127.0.0.1' -WindowStyle Hidden -PassThru; \
             'pid=' + $p.Id + ';'",
        );
        let pid = loop {
            let found = session.seen.match_indices("pid=").find_map(|(at, _)| {
                let digits = session.seen[at + 4..].split_once(';')?.0;
                digits.parse::<u32>().ok()
            });
            match found {
                Some(pid) => break pid,
                None => drop(session.next()),
            }
        };
        let alive = || {
            let output = std::process::Command::new("tasklist")
                .args(["/FI", &format!("PID eq {pid}"), "/NH"])
                .output()
                .unwrap();
            String::from_utf8_lossy(&output.stdout)
                .to_lowercase()
                .contains("ping.exe")
        };
        assert!(alive());

        session.terminals.close_all();

        session.exit_code();
        assert!(!alive());
    }
}
