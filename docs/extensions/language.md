# A language with a server

The example [examples/checklist](examples/checklist) adds `.todo` files. Its server is the small
program in [examples/checklist-server](examples/checklist-server), written for Node.js.

## Try it

1. Install the server, so that `checklist` is on `PATH`:

   ```sh
   npm install -g ./examples/checklist-server
   ```

   Restart the editor if it was running and `PATH` changed. Without installing anything globally,
   set `checklist.path` in Settings to the full path of a program or, on Windows, a `.cmd` file that
   starts `checklist.js`:

   ```bat
   @node "C:\path\to\examples\checklist-server\checklist.js" %*
   ```

2. Install `examples/checklist` in the Extensions view.
3. Open `examples/checklist/sample.todo`. The wrong line is underlined and listed in Problems,
   hovering a heading shows the progress of its section, and the run button prints the progress of
   the file.

## Highlighting and editing

These need no program and no code:

- `languages` names the language and its file extensions.
- `grammars` points to a TextMate grammar. Colours come from the theme, so use common scope names
  (`comment`, `string`, `keyword`, `markup.heading`, …).
- `configuration` of a language describes brackets, comments, auto-closing pairs, indentation and
  what Enter does. In the example, Enter after a task starts the next one.
- `snippets` adds completions.

## The server

A server speaks the [Language Server Protocol](https://microsoft.github.io/language-server-protocol/)
over standard input and output. It is a separate program that the user installs: an extension cannot
start a file from its own folder, because `command` is a bare program name and `args` are passed
unchanged.

The program is looked for at the path in `pathSetting`, otherwise under the name `command` on
`PATH`. On Windows `.exe`, `.cmd` and `.bat` files are found. It is started in the user's home
folder when the first file of the language is opened; the open folder arrives as `rootUri`. With
`minVersion`, `checklist --version` has to print the version and exit.

What the editor uses, when the server announces it:

| Capability | Feature |
| --- | --- |
| `publishDiagnostics` (notification) | underlines and the Problems panel |
| `hoverProvider` | hover |
| `definitionProvider` | go to definition |
| `documentFormattingProvider` | format document |
| `documentSymbolProvider` | symbols of the file |
| `completionProvider` | completion |

The editor always sends the whole text on a change. Positions are counted in UTF-16 units. A
`workspace/configuration` request is answered with `null` for every item.

## Running a file

A `runners` entry adds the run button for the language. The file is saved, and the program starts in
a terminal, in the open folder, or in the folder of the file when none is open. It is started
directly, not through a shell, so spaces and special characters in file names need no quoting.
