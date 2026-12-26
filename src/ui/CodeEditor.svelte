<script lang="ts">
  import { t } from "../core/i18n";
  import { mountEditor, showModel } from "./editor";

  let { id }: { id: number } = $props();

  $effect(() => showModel(id));
</script>

<div class="frame">
  <div {@attach (element) => mountEditor(element, t("editor.label"))}></div>
</div>

<style>
  .frame {
    position: relative;
    flex: 1;
    min-height: 0;
  }

  /* Out of the flow, so that the editor's own size never stretches the workbench. */
  .frame > div {
    position: absolute;
    inset: 0;
  }
</style>
