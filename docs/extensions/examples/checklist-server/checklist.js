#!/usr/bin/env node
// `checklist lsp` is the language server, `checklist <file>` prints the progress of a file.
import { readFileSync } from "node:fs";
import { createServer, progress } from "./language.js";

const [argument] = process.argv.slice(2);

if (argument === "--version") console.log("checklist 1.0.0");
else if (argument === "lsp") serve();
else if (argument) console.log(progress(readFileSync(argument, "utf8")));
else console.error("usage: checklist lsp | --version | <file>");

function serve() {
  const handle = createServer((message) => {
    const body = JSON.stringify({ jsonrpc: "2.0", ...message });
    process.stdout.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  });
  let input = Buffer.alloc(0);
  process.stdin.on("data", (chunk) => {
    input = Buffer.concat([input, chunk]);
    for (;;) {
      const end = input.indexOf("\r\n\r\n");
      if (end < 0) return;
      // The length counts bytes, not characters.
      const length = Number(/Content-Length: (\d+)/i.exec(input.subarray(0, end))[1]);
      if (input.length < end + 4 + length) return;
      const message = JSON.parse(input.subarray(end + 4, end + 4 + length).toString("utf8"));
      input = input.subarray(end + 4 + length);
      if (message.method === "exit") process.exit(0);
      handle(message);
    }
  });
}
