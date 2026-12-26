<script lang="ts">
  import { titleOf } from "../core/commands";
  import { joinPath } from "../core/explorer";
  import { t } from "../core/i18n";
  import { putFirst } from "../core/palette";
  import { themeField, valueOf } from "../core/settings";
  import { backend, describeError } from "./backend";
  import { picker } from "./picker.svelte";
  import QuickPick, { type PickItem } from "./QuickPick.svelte";
  import { settings } from "./settings.svelte";
  import { commands, shortcutLabel } from "./workbench.svelte";

  import { chooseTheme, openFile, workspace } from "./workspace.svelte";

  // These two open the picker itself.
  const hidden = new Set(["workbench.showCommands", "workbench.quickOpen"]);

  // History rather than a setting, so settings.json is not rewritten on every command.
  const lastKey = "palette.lastCommand";
  const lastCommand = localStorage.getItem(lastKey) ?? undefined;

  const commandItems = $derived(
    commands
      .available()
      .filter(({ id }) => !hidden.has(id))
      .map((command) => ({
        id: command.id,
        text: titleOf(command),
        hint: shortcutLabel(command.id),
        run: () => {
          localStorage.setItem(lastKey, command.id);
          commands.execute(command.id);
        },
      })),
  );

  const themeItems = $derived(
    workspace.themes.map(({ id, label }) => ({
      id,
      text: label,
      preview: () => (picker.themePreview = id),
      run: () => void chooseTheme(id),
    })),
  );

  const root = $derived(workspace.tree?.root);
  let listing = $state.raw<{ items: PickItem[]; note?: string } | { error: string }>();

  // Listed anew on every opening, which is how new and removed files show up.
  $effect(() => {
    const folder = root;
    listing = undefined;
    if (picker.mode !== "files" || folder === undefined) return;
    let stale = false;
    backend.listFiles(folder).then(
      ({ files, truncated }) => {
        if (stale) return;
        const items = files.map((file) => ({
          text: file,
          run: () => void openFile(joinPath(folder, file), true),
        }));
        const count = String(files.length);
        listing = truncated ? { items, note: t("quickPick.truncated", { count }) } : { items };
      },
      (error) => {
        if (!stale) listing = { error: describeError(error) };
      },
    );
    return () => (stale = true);
  });

  // Kept after the list closes, which is before the chosen row runs.
  const request = $derived(picker.mode === "extension" ? picker.request : undefined);

  const view = $derived.by(() => {
    if (picker.mode === "extension") {
      const { items = [], placeholder = "", settle } = request ?? {};
      return { placeholder, items: items.map((text) => ({ text, run: () => settle?.(text) })) };
    }
    if (picker.mode === "themes") {
      const stored = valueOf(themeField(workspace.themes), settings.stored);
      const current = themeItems.find(({ id }) => id === stored);
      return { placeholder: t("quickPick.themes"), items: themeItems, current };
    }
    if (picker.mode !== "files") {
      // Only without a query: ties in the ranking are settled by this order.
      const items = picker.query.trim() ? commandItems : putFirst(commandItems, lastCommand);
      return { placeholder: t("quickPick.commands"), items };
    }
    const placeholder = t("quickPick.files");
    if (root === undefined) return { placeholder, items: [], empty: t("quickPick.noFolder") };
    if (!listing) return { placeholder, items: [], empty: t("quickPick.loading") };
    if ("error" in listing) return { placeholder, items: [], empty: listing.error };
    return { placeholder, ...listing };
  });
</script>

<QuickPick
  bind:query={picker.query}
  {...view}
  paths={picker.mode === "files"}
  onclose={(accepted) => {
    picker.mode = undefined;
    if (!accepted) picker.request?.settle();
    // An accepted theme stays on screen until it is saved.
    if (!accepted) picker.themePreview = undefined;
  }}
/>
