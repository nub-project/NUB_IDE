import { mount } from "svelte";
import { theme } from "./core/highlight";
import App from "./ui/App.svelte";
import { applyTheme } from "./ui/theme";

// Neutral colours until the theme of an extension has loaded.
applyTheme(theme("dark"));

mount(App, { target: document.body });
