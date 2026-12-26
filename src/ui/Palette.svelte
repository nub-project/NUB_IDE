<script lang="ts">
  import { t } from "../core/i18n";
  import { picker } from "./picker.svelte";
  import QuickPick from "./QuickPick.svelte";
  import { commands, shortcutLabel } from "./workbench.svelte";

  const items = $derived(
    commands
      .list()
      .filter(({ id }) => id !== "workbench.showCommands")
      .map(({ id, title }) => ({
        text: t(title),
        hint: shortcutLabel(id),
        run: () => commands.execute(id),
      })),
  );
</script>

<QuickPick
  bind:query={picker.query}
  placeholder={t("quickPick.commands")}
  {items}
  onclose={() => (picker.mode = undefined)}
/>
