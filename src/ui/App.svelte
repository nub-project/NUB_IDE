<script lang="ts">
  import "./base.css";
  import { isDirty } from "../core/documents";
  import { t } from "../core/i18n";
  import { matchKeybinding } from "../core/keybindings";
  import { clamp, panelRange, sideBarRange } from "../core/layout";
  import { onMount } from "svelte";
  import { autoSaveField, editorFields, valueOf } from "../core/settings";
  import { setEditorOptions } from "./editor";
  import { syncExtensions } from "./extension-host.svelte";
  import { session } from "./session.svelte";
  import { settings } from "./settings.svelte";
  import ActivityBar from "./ActivityBar.svelte";
  import EditorArea from "./EditorArea.svelte";
  import Panel from "./Panel.svelte";
  import SideBar from "./SideBar.svelte";
  import Splitter from "./Splitter.svelte";
  import Modal from "./Modal.svelte";
  import Notice from "./Notice.svelte";
  import Palette from "./Palette.svelte";
  import { picker } from "./picker.svelte";
  import StatusBar from "./StatusBar.svelte";
  import { syncWatched } from "./watching.svelte";
  import { allKeybindings, commands, layout } from "./workbench.svelte";
  import {
    autoSave,
    start,
    syncLanguage,
    syncServers,
    syncTheme,
    workspace,
  } from "./workspace.svelte";

  const [fontSize, tabSize, wordWrap, minimap] = editorFields;

  // Before the effects of the children, which create the editor.
  $effect.pre(() =>
    setEditorOptions({
      fontSize: valueOf(fontSize, settings.stored) as number,
      tabSize: valueOf(tabSize, settings.stored) as number,
      wordWrap: valueOf(wordWrap, settings.stored) as boolean,
      minimap: valueOf(minimap, settings.stored) as boolean,
    }),
  );

  onMount(() => void start(session));
  // The webview reports a pinch only while it may zoom, so the zoom of the whole page is refused
  // here. Not in the markup: a wheel listener of the window is passive unless it says otherwise.
  onMount(() => {
    const refuseZoom = (event: WheelEvent) => event.ctrlKey && event.preventDefault();
    window.addEventListener("wheel", refuseZoom, { passive: false });
    return () => window.removeEventListener("wheel", refuseZoom);
  });
  $effect(syncWatched);
  // Closed and renamed files, loaded extensions, changed settings.
  $effect(syncServers);
  $effect(syncExtensions);
  $effect(syncTheme);
  $effect(() => void syncLanguage());

  // Derived, so that changing another setting does not start the wait over.
  const autoSaveSeconds = $derived(valueOf(autoSaveField, settings.stored) as number);
  $effect(() => {
    if (!autoSaveSeconds) return;
    const timer = setInterval(() => void autoSave(), autoSaveSeconds * 1000);
    return () => clearInterval(timer);
  });

  let windowWidth = $state(window.innerWidth);
  let windowHeight = $state(window.innerHeight);

  // The stored sizes stay untouched, so they come back when the window grows again.
  const widthRange = $derived(sideBarRange(windowWidth));
  const heightRange = $derived(panelRange(windowHeight));
  const sideBarWidth = $derived(clamp(layout.sideBarWidth, widthRange));
  const panelHeight = $derived(clamp(layout.panelHeight, heightRange));

  // With the picker open, the others would act on what it covers.
  const pickerCommands = new Set(["workbench.showCommands", "workbench.quickOpen"]);

  const zoomKeys = /^(Equal|Minus|Digit0|Numpad0|NumpadAdd|NumpadSubtract)$/;

  function handleShortcut(event: KeyboardEvent) {
    if (event.ctrlKey && zoomKeys.test(event.code)) event.preventDefault();
    // Reloading the page would silently drop unsaved text.
    if (event.code === "F5" || (event.ctrlKey && event.code === "KeyR")) event.preventDefault();
    const binding = matchKeybinding(allKeybindings(), event);
    if (!binding) return;
    // Even when ignored, or the webview would act on the chord, such as printing on Ctrl+P.
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || workspace.question) return;
    if (picker.mode && !pickerCommands.has(binding.command)) return;
    commands.execute(binding.command);
  }

  // The webview's own menu offers to reload; text fields keep it for the clipboard.
  function handleContextMenu(event: MouseEvent) {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  }

  function guardUnload(event: BeforeUnloadEvent) {
    if (workspace.documents.list.some(isDirty)) event.preventDefault();
  }
</script>

<!-- Capture phase: editor and terminal widgets must not swallow workbench shortcuts. -->
<svelte:window
  bind:innerWidth={windowWidth}
  bind:innerHeight={windowHeight}
  onkeydowncapture={handleShortcut}
  oncontextmenu={handleContextMenu}
  onbeforeunload={guardUnload}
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

{#if picker.mode}
  <Palette />
{/if}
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
