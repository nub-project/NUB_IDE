#!/usr/bin/env node
// Starts NUB IDE, drives it over the Chrome DevTools Protocol and closes what it started.
// Windows only: WebKitGTK has no CDP.
//
//   node tools/drive.mjs [options] [action ...]
//
// Options:
//   --dev           run `tauri dev` instead of the built app
//                   (build first with `npm run tauri build -- --no-bundle`)
//   --port <n>      debugging port, default: any free one
//   --arg <value>   launch argument for the app, repeatable
//
// Actions, executed in order (default: one screenshot):
//   click:<selector>        Playwright selector, e.g. click:text=Explorer
//   rightclick:<selector>
//   drag:<selector>=<dx>,<dy>  drags the element with the mouse by that many pixels
//   key:<chord>             e.g. key:Control+Shift+P
//   type:<text>
//   wait:<selector|ms>      wait:500 or wait:.tab
//   eval:<js>               evaluates in the page and prints the result as JSON
//   shot:<file.png>
//
// Example:
//   node tools/drive.mjs key:Control+b wait:200 shot:sidebar.png
//
// Console errors and uncaught exceptions of the page are printed to stderr. If no window appears,
// close other running copies of the app: WebView2 reuses their browser process and ignores the port.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    dev: { type: "boolean" },
    port: { type: "string" },
    arg: { type: "string", multiple: true, default: [] },
  },
});
const actions = positionals.length ? positionals : [`shot:${join(tmpdir(), "nub-ide.png")}`];

const freePort = (port) =>
  new Promise((resolve, reject) => {
    const server = createServer().on("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const found = server.address().port;
      server.close(() => resolve(found));
    });
  });

const answers = (port) =>
  new Promise((resolve) => {
    const socket = connect(port, "localhost", () => {
      socket.destroy();
      resolve(true);
    }).on("error", () => resolve(false));
  });

function launch(port) {
  const env = {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  };
  const options = { cwd: root, env, stdio: ["ignore", "ignore", "inherit"] };
  if (values.dev) {
    const cli = join(root, "node_modules/@tauri-apps/cli/tauri.js");
    return spawn(process.execPath, [cli, "dev", "--", "--", ...values.arg], options);
  }
  const exe = join(root, "src-tauri/target/release/nub-ide.exe");
  if (!existsSync(exe)) throw new Error(`${exe} not found, build the app first`);
  return spawn(exe, values.arg, options);
}

async function findPage(port, app) {
  const deadline = Date.now() + (values.dev ? 600_000 : 30_000);
  let browser;
  while (Date.now() < deadline) {
    if (app.exitCode !== null) throw new Error(`the app exited with code ${app.exitCode}`);
    browser ??= await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined);
    const page = browser
      ?.contexts()
      .flatMap((context) => context.pages())
      .find((candidate) => candidate.url() !== "about:blank");
    if (page) return { browser, page };
    await sleep(250);
  }
  throw new Error("no app window appeared");
}

async function run(page, action) {
  const colon = action.indexOf(":");
  const name = action.slice(0, colon);
  const value = action.slice(colon + 1);
  switch (name) {
    case "click":
      return page.click(value);
    case "rightclick":
      return page.click(value, { button: "right" });
    case "drag": {
      const at = value.lastIndexOf("=");
      const [dx, dy] = value
        .slice(at + 1)
        .split(",")
        .map(Number);
      const box = await page.locator(value.slice(0, at)).boundingBox();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 5 });
      return page.mouse.up();
    }
    case "key":
      return page.keyboard.press(value);
    case "type":
      return page.keyboard.type(value);
    case "wait":
      return /^\d+$/.test(value) ? sleep(Number(value)) : page.waitForSelector(value);
    case "eval":
      return console.log(JSON.stringify(await page.evaluate(value)));
    case "shot":
      await page.screenshot({ path: value });
      return console.log(`screenshot: ${value}`);
    default:
      throw new Error(`unknown action: ${action}`);
  }
}

if (values.dev && (await answers(1420))) throw new Error("port 1420 is taken by another process");
const port = await freePort(Number(values.port ?? 0));
const app = launch(port);
let browser;
try {
  const found = await findPage(port, app);
  browser = found.browser;
  const { page } = found;
  page.on("pageerror", (error) => console.error(`page error: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") console.error(`console: ${message.text()}`);
  });
  await page.waitForSelector("body > :not(script)");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  for (const action of actions) await run(page, action);
} finally {
  await browser?.close();
  if (app.exitCode === null) spawnSync("taskkill", ["/PID", String(app.pid), "/T", "/F"]);
}
