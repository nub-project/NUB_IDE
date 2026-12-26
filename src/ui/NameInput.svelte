<script lang="ts">
  import { focusTree, submitDraft, workspace } from "./workspace.svelte";

  let { initial, label }: { initial: string; label: string } = $props();

  let busy = false;
  // Removing the input blurs it, which must not cancel a draft opened after this one.
  const draft = workspace.draft;

  function cancel() {
    if (workspace.draft === draft) workspace.draft = undefined;
  }

  function focus(input: HTMLInputElement) {
    input.focus();
    // Renaming usually keeps the extension.
    const dot = input.value.lastIndexOf(".");
    input.setSelectionRange(0, dot > 0 ? dot : input.value.length);
  }

  async function keydown(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    event.stopPropagation();
    if (event.key === "Escape") {
      cancel();
      focusTree();
    } else if (event.key === "Enter" && !busy) {
      event.preventDefault();
      const name = event.currentTarget.value;
      if (!name) return;
      busy = true;
      if (await submitDraft(name)) focusTree();
      busy = false;
    }
  }
</script>

<input
  {@attach focus}
  value={initial}
  aria-label={label}
  spellcheck="false"
  autocomplete="off"
  onkeydown={keydown}
  onclick={(event) => event.stopPropagation()}
  onblur={() => !busy && cancel()}
/>

<style>
  input {
    flex: 1;
    min-width: 0;
    height: 20px;
    padding: 0 4px;
    border: 1px solid var(--focusBorder);
    border-radius: 2px;
    background: var(--input-background);
    color: var(--foreground);
    font: inherit;
    outline: none;
    user-select: text;
  }
</style>
