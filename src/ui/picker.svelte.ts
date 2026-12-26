export type PickerMode = "commands" | "files" | "themes" | "extension";

export const picker = $state({
  mode: undefined as PickerMode | undefined,
  query: "",
  // Shown in place of the stored theme while one is being chosen.
  themePreview: undefined as string | undefined,
  // The list an extension asks to choose from.
  request: undefined as
    { items: string[]; placeholder: string; settle: (value?: string) => void } | undefined,
});

export function showPicker(mode: PickerMode): void {
  if (picker.mode === mode) return;
  picker.request?.settle();
  picker.mode = mode;
  picker.query = "";
  picker.themePreview = undefined;
}

/** Settles with nothing when dismissed, replaced, aborted or when a picker is open already. */
export function pickFrom(
  items: string[],
  placeholder: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  if (picker.mode || signal.aborted) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const abort = () => {
      if (picker.request?.settle === settle) picker.mode = undefined;
      settle();
    };
    const settle = (value?: string) => {
      signal.removeEventListener("abort", abort);
      if (picker.request?.settle === settle) picker.request = undefined;
      resolve(value);
    };
    signal.addEventListener("abort", abort);
    picker.request = { items, placeholder, settle };
    picker.query = "";
    picker.mode = "extension";
  });
}
