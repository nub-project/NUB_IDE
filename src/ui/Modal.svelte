<script lang="ts">
  import type { Question } from "./workspace.svelte";

  let { question }: { question: Question } = $props();

  function show(dialog: HTMLDialogElement) {
    dialog.showModal();
    return () => dialog.close();
  }
</script>

<dialog
  {@attach show}
  aria-labelledby="modal-title"
  oncancel={(event) => {
    event.preventDefault();
    question.answer(undefined);
  }}
>
  <h2 id="modal-title">{question.title}</h2>
  <p>{question.message}</p>
  {#if question.items}
    <ul>
      {#each question.items as item, at (at)}
        <li>{item}</li>
      {/each}
    </ul>
  {/if}
  <div>
    {#each question.choices as choice, at (choice.id)}
      <!-- svelte-ignore a11y_autofocus -->
      <button
        type="button"
        autofocus={at === 0}
        class={{ danger: choice.danger }}
        onclick={() => question.answer(choice.id)}
      >
        {choice.label}
      </button>
    {/each}
  </div>
</dialog>

<style>
  dialog {
    width: min(420px, calc(100vw - 48px));
    padding: 20px;
    border: 1px solid var(--menu-border);
    border-radius: 8px;
    background: var(--menu-background);
    color: var(--foreground);
    box-shadow: 0 16px 48px var(--widget-shadow);
    overflow-wrap: anywhere;
  }

  dialog::backdrop {
    background: var(--widget-shadow);
  }

  h2 {
    font-size: 15px;
    font-weight: 650;
  }

  p {
    margin-top: 8px;
    color: var(--descriptionForeground);
  }

  /* A long list scrolls, so that the buttons stay on screen. */
  ul {
    max-height: 40vh;
    margin: 8px 0 0;
    padding-left: 18px;
    overflow: auto;
    user-select: text;
  }

  li {
    margin-top: 4px;
  }

  div {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 20px;
  }

  button {
    padding: 6px 14px;
    border-radius: 4px;
    background: var(--button-secondaryBackground);
  }

  button.danger {
    background: var(--errorForeground);
    color: var(--button-foreground);
    font-weight: 600;
  }

  button:hover {
    filter: brightness(1.12);
  }

  button:focus-visible {
    outline: 2px solid var(--focusBorder);
    outline-offset: 2px;
  }
</style>
