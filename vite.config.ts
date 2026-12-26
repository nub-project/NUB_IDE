import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: { target: ["chrome110", "safari16"] },
  // Stylesheets are empty in tests otherwise, and one test reads every source as text.
  test: { include: ["src/**/*.test.ts"], css: true },
});
