<script lang="ts">
  import { joinPath } from "../core/explorer";
  import { t } from "../core/i18n";
  import { backend, describeError } from "./backend";
  import { picker } from "./picker.svelte";
  import QuickPick, { type PickItem } from "./QuickPick.svelte";
  import { commands, shortcutLabel } from "./workbench.svelte";

  import { openFile, workspace } from "./workspace.svelte";

  // These two open the picker itself.
  const hidden = new Set(["workbench.showCommands", "workbench.quickOpen"]);

  const commandItems = $derived(
    commands
      .list()
      .filter(({ id }) => !hidden.has(id))
      .map(({ id, title }) => ({
        text: t(title),
        hint: shortcutLabel(id),
        run: () => commands.execute(id),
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

  const view = $derived.by(() => {
    if (picker.mode !== "files") {
      return { placeholder: t("quickPick.commands"), items: commandItems };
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
  onclose={() => (picker.mode = undefined)}
/>
