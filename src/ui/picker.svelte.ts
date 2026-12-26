export type PickerMode = "commands" | "files";

export const picker = $state({ mode: undefined as PickerMode | undefined, query: "" });

export function showPicker(mode: PickerMode): void {
  if (picker.mode === mode) return;
  picker.mode = mode;
  picker.query = "";
}
