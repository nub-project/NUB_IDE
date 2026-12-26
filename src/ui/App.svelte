<script lang="ts">
  import "./base.css";
  import "./theme.css";
  import { t } from "../core/i18n";
  import { keybindings, matchKeybinding } from "../core/keybindings";
  import { clamp, panelRange, sideBarRange } from "../core/layout";
  import { onMount } from "svelte";
  import ActivityBar from "./ActivityBar.svelte";
  import EditorArea from "./EditorArea.svelte";
  import Panel from "./Panel.svelte";
  import SideBar from "./SideBar.svelte";
  import Splitter from "./Splitter.svelte";
  import Modal from "./Modal.svelte";
  import Notice from "./Notice.svelte";
  import StatusBar from "./StatusBar.svelte";
  import { commands, layout } from "./workbench.svelte";
  import { start, workspace } from "./workspace.svelte";

  onMount(() => void start());

  let windowWidth = $state(window.innerWidth);
  let windowHeight = $state(window.innerHeight);

  // The stored sizes stay untouched, so they come back when the window grows again.
  const widthRange = $derived(sideBarRange(windowWidth));
  const heightRange = $derived(panelRange(windowHeight));
  const sideBarWidth = $derived(clamp(layout.sideBarWidth, widthRange));
  const panelHeight = $derived(clamp(layout.panelHeight, heightRange));

  function handleShortcut(event: KeyboardEvent) {
    if (workspace.question) return;
    const binding = matchKeybinding(keybindings, event);
    if (!binding) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) commands.execute(binding.command);
  }
</script>

<!-- Capture phase: editor and terminal widgets must not swallow workbench shortcuts. -->
<svelte:window
  bind:innerWidth={windowWidth}
  bind:innerHeight={windowHeight}
  onkeydowncapture={handleShortcut}
/>

<div class="workbench">
  <div class="body">
    <ActivityBar />
    {#if layout.sideBarVisible}
      <SideBar width={sideBarWidth} />
      <Splitter
        axis="x"
        label={t("sideBar.resize")}
        size={sideBarWidth}
        range={widthRange}
        onresize={(size) => (layout.sideBarWidth = size)}
      />
    {/if}
    <div class="center">
      <EditorArea />
      {#if layout.panelVisible}
        <Splitter
          axis="y"
          label={t("panel.resize")}
          size={panelHeight}
          range={heightRange}
          onresize={(size) => (layout.panelHeight = size)}
        />
        <Panel height={panelHeight} />
      {/if}
    </div>
  </div>
  <StatusBar />
</div>

{#if workspace.question}
  <Modal question={workspace.question} />
{/if}
<Notice />

<style>
  .workbench {
    display: flex;
    flex-direction: column;
    height: 100vh;
  }

  .body {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  .center {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
</style>
