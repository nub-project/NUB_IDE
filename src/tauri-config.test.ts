import { expect, test } from "vitest";
import config from "../src-tauri/tauri.conf.json";

test("the app has its own identifier", () => {
  expect(config.identifier).not.toBe("com.tauri.dev");
});

test("the built-in extensions are bundled into the app", () => {
  expect(config.bundle.resources).toEqual({ "../extensions/": "extensions/" });
});

test("the CSP allows wasm and blob workers without allowing eval", () => {
  const { csp } = config.app.security;
  expect(csp["script-src"]).toBe("'self' 'wasm-unsafe-eval'");
  expect(csp["worker-src"]).toContain("blob:");
});
