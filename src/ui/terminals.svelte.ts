import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { tick } from "svelte";
import { t } from "../core/i18n";
import type { Program } from "../core/runners";
import { add, isClipboardChord, remove, terminalColors, type Sessions } from "../core/terminals";
import { backend, describeError } from "./backend";
import { focusSoon, tell, workspace } from "./workspace.svelte";

export const terminals: Sessions = $state({ list: [], active: undefined, lastKey: 0 });

interface View {
  term: Terminal;
  fit: FitAddon;
  element: HTMLElement;
  /** The id of the running program, once it has started and until it ends. */
  id?: number | undefined;
  typed: string;
  /** Absent for a shell. */
  run?: Run | undefined;
  /** The name of the shell to start; the default one without it. */
  shell?: string | undefined;
  ended?: boolean;
}

export interface Run extends Program {
  file: string;
  cwd: string;
  name: string;
}

const views = new Map<number, View>();
const font = '"Cascadia Code", monospace';
let colors: Record<string, string> = {};
let fontSize = 14;

export function setTerminalTheme(theme: Record<string, string>): void {
  colors = terminalColors(theme);
  for (const { term } of views.values()) term.options.theme = colors;
}

export function setTerminalFontSize(size: number): void {
  fontSize = size;
  for (const view of views.values()) {
    view.term.options.fontSize = size;
    fitted(view);
  }
}

// A hidden terminal has no size, and fitting it would squeeze the program into a few columns.
function fitted({ element, fit, term }: View): void {
  if (term.element && element.offsetWidth && element.offsetHeight) fit.fit();
}

export function focusTerminal(): void {
  void tick().then(() => views.get(terminals.active!)?.term.focus());
}

// Asked before anything is removed: what leaves the page has already lost the focus.
export const panelHasFocus = () => !!document.activeElement?.closest("[data-panel]");

export function newTerminal(run?: Run, shell?: string): void {
  // The output of an earlier run of the file has been read, or is about to be replaced.
  for (const [key, view] of views) {
    if (run && view.ended && view.run?.file === run.file) closeTerminal(key);
  }
  const element = document.createElement("div");
  element.className = "screen";
  const term = new Terminal({
    theme: colors,
    fontFamily: font,
    fontSize,
    cursorBlink: true,
    minimumContrastRatio: 4.5,
    scrollback: 5000,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  const view: View = { term, fit, element, typed: "", run, shell };
  term.attachCustomKeyEventHandler((event) => !isClipboardChord(event, term.hasSelection()));
  // What is typed before the program has started must reach it.
  term.onData((data) => {
    if (view.id === undefined) view.typed += data;
    else void backend.writeTerminal(view.id, data);
  });
  term.onResize(({ cols, rows }) => {
    if (view.id !== undefined) void backend.resizeTerminal(view.id, cols, rows);
  });
  const key = add(terminals);
  views.set(key, view);
  if (run) terminals.list.find((session) => session.key === key)!.name = run.name;
  focusTerminal();
}

async function open(key: number, view: View): Promise<void> {
  // The cells are measured once, so the font has to be there.
  await document.fonts.load(`${fontSize}px ${font}`);
  if (views.get(key) !== view || !view.element.isConnected || view.term.element) return;
  Terminal.strings.promptLabel = t("terminal.input");
  view.term.open(view.element);
  // After the handler of xterm.js: a second Ctrl+C then interrupts.
  view.term.element!.addEventListener("copy", () => view.term.clearSelection());
  fitted(view);
  if (terminals.active === key) view.term.focus();
  await start(key, view);
}

async function start(key: number, view: View): Promise<void> {
  const { term } = view;
  let ended = false;
  try {
    const { id, name } = await backend.startTerminal(
      view.run?.cwd ?? workspace.tree?.root ?? null,
      view.run,
      view.shell,
      { cols: term.cols, rows: term.rows },
      (event) => {
        if (views.get(key) !== view) return;
        if (typeof event !== "number") return term.write(new Uint8Array(event));
        ended = true;
        view.id = undefined;
        view.ended = true;
        // What a run has printed stays to be read.
        if (event === 0 && !view.run) return closeTerminal(key);
        term.write(`\r\n${t("terminal.exited", { code: String(event) })}\r\n`);
      },
    );
    // It may have been closed while the program was starting.
    if (views.get(key) !== view) return void backend.closeTerminal(id);
    if (!view.run) terminals.list.find((session) => session.key === key)!.name = name;
    if (ended) return;
    view.id = id;
    if (view.typed) void backend.writeTerminal(id, view.typed);
    view.typed = "";
    void backend.resizeTerminal(id, term.cols, term.rows);
  } catch (error) {
    closeTerminal(key);
    tell(describeError(error));
  }
}

export function closeTerminal(key = terminals.active): void {
  const view = key === undefined ? undefined : views.get(key);
  if (!view) return;
  const focused = panelHasFocus();
  views.delete(key!);
  remove(terminals, key!);
  if (view.id !== undefined) void backend.closeTerminal(view.id);
  view.term.dispose();
  // A shell may end by itself while the user types elsewhere.
  if (!focused) return;
  if (terminals.active === undefined) focusSoon();
  else focusTerminal();
}

/** Puts the screen of a terminal into `host`; the result takes it out again. */
export function showTerminal(key: number, host: HTMLElement): (() => void) | undefined {
  const view = views.get(key);
  if (!view) return;
  host.append(view.element);
  if (!view.term.element) void open(key, view);
  const observer = new ResizeObserver(() => fitted(view));
  observer.observe(host);
  return () => {
    observer.disconnect();
    view.element.remove();
  };
}
