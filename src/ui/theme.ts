import type { Theme } from "../core/highlight";

/** Each colour becomes a CSS variable named after its id, with `-` for `.`. */
export function applyTheme({ type, colors }: Theme): void {
  const { style } = document.documentElement;
  style.colorScheme = type;
  for (const [id, color] of Object.entries(colors)) {
    style.setProperty(`--${id.replaceAll(".", "-")}`, color);
  }
}
