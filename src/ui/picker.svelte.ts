export type PickerMode = "commands" | "files" | "themes";

export const picker = $state({
  mode: undefined as PickerMode | undefined,
  query: "",
  // Shown in place of the stored theme while one is being chosen.
  themePreview: undefined as string | undefined,
});

export function showPicker(mode: PickerMode): void {
  if (picker.mode === mode) return;
  picker.mode = mode;
  picker.query = "";
  picker.themePreview = undefined;
}
