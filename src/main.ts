import { mount } from "svelte";
import { theme } from "./core/highlight";
import { startLanguage } from "./ui/language.svelte";
import { applyTheme } from "./ui/theme";

// Neutral colours until the theme of an extension has loaded.
applyTheme(theme("dark"));

// The workbench reports a failure when it asks for the result.
await startLanguage().catch(() => undefined);
// Imported late: Monaco has to find its translations in place.
const { default: App } = await import("./ui/App.svelte");

mount(App, { target: document.body });
