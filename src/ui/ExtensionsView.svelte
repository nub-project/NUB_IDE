<script lang="ts">
  import type { Extension, Problem } from "../core/extensions";
  import { t, type MessageKey } from "../core/i18n";
  import { codeOf } from "../core/install";
  import { backend } from "./backend";
  import { reason } from "./extensions";
  import Icon from "./Icon.svelte";
  import { codeLines, manager, toggle, uninstall } from "./manage.svelte";
  import { workspace } from "./workspace.svelte";

  const label = (extension: Extension) => extension.displayName ?? extension.name;

  const registry = $derived(workspace.extensions);
  // Built-in ones are found under the first root; the user's own folder is the other.
  let userRoot = $state<string>();
  void backend.extensionRoots().then((roots) => (userRoot = roots[1]));

  const groups = $derived(
    [
      { title: "extensions.installed", user: true },
      { title: "extensions.builtIn", user: false },
    ].map(({ title, user }) => ({
      title: title as MessageKey,
      user,
      extensions: (registry?.extensions ?? [])
        .filter((extension) => (extension.root === userRoot) === user)
        .sort((a, b) => label(a).localeCompare(label(b))),
      broken: (registry?.problems ?? []).filter(({ root }) => (root === userRoot) === user),
    })),
  );

  function contributions({ contributes }: Extension): [MessageKey, string][] {
    const {
      languages = [],
      themes = [],
      localizations = [],
      commands = [],
      configuration,
    } = contributes ?? {};
    const found: [MessageKey, string[]][] = [
      ["extensions.languages", languages.map(({ id, aliases }) => aliases?.[0] ?? id)],
      ["extensions.themes", themes.map((theme) => theme.label)],
      ["extensions.localizations", localizations.map(({ name }) => name)],
      ["extensions.commands", commands.map(({ title }) => title)],
      ["extensions.settings", Object.keys(configuration?.properties ?? {})],
    ];
    return found.filter(([, names]) => names.length).map(([key, names]) => [key, names.join(", ")]);
  }

  // A root that could not be listed is every extension, which must not be offered for removal.
  const removable = (problem: Problem) => problem.path !== problem.root;
</script>

<div class="list">
  {#if registry && userRoot !== undefined}
    {#each groups as group (group.title)}
      <h3>{t(group.title)}</h3>
      {#each group.broken as problem (problem.path)}
        <div class="broken">
          <span class="name">{problem.folder}</span>
          <p class="error">{reason(problem.error)}</p>
          {#if group.user && removable(problem)}
            <button
              type="button"
              class="action"
              disabled={manager.busy}
              onclick={() => uninstall(problem.path, problem.folder)}
            >
              {t("extensions.uninstall")}
            </button>
          {/if}
        </div>
      {/each}
      <ul>
        {#each group.extensions as extension (extension.folder)}
          {const open = $derived(manager.open === extension.folder)}
          {const code = $derived(codeOf(extension))}
          <li>
            <button
              type="button"
              class={["row", { off: !extension.enabled }]}
              aria-expanded={open}
              onclick={() => (manager.open = open ? undefined : extension.folder)}
            >
              <Icon name="chevron" size={12} />
              <span class="name">{label(extension)}</span>
              <span class="state">
                {extension.enabled ? extension.version : t("extensions.disabled")}
              </span>
            </button>
            {#if open}
              <div class="details">
                {#if extension.description}<p>{extension.description}</p>{/if}
                <dl>
                  <!-- The row of a disabled extension says so instead of its version. -->
                  {#if !extension.enabled}
                    <dt>{t("extensions.version")}</dt>
                    <dd>{extension.version}</dd>
                  {/if}
                  {#each contributions(extension) as [key, names] (key)}
                    <dt>{t(key)}</dt>
                    <dd>{names}</dd>
                  {/each}
                  {#if code}
                    <dt>{t("extensions.runs")}</dt>
                    {#each codeLines(code) as line, at (at)}
                      <dd>{line}</dd>
                    {/each}
                  {/if}
                </dl>
                <div class="actions">
                  <button
                    type="button"
                    class="action"
                    disabled={manager.busy}
                    onclick={() => toggle(extension)}
                  >
                    {t(extension.enabled ? "extensions.disable" : "extensions.enable")}
                  </button>
                  {#if group.user}
                    <button
                      type="button"
                      class="action"
                      disabled={manager.busy}
                      onclick={() => uninstall(extension.folder, label(extension), extension.name)}
                    >
                      {t("extensions.uninstall")}
                    </button>
                  {/if}
                </div>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
      {#if !group.extensions.length && !group.broken.length}
        <p class="none">{t(group.user ? "extensions.noneInstalled" : "extensions.empty")}</p>
      {/if}
    {/each}
  {/if}
</div>

<style>
  .list {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding-bottom: 8px;
  }

  h3 {
    margin: 0;
    padding: 10px 16px 4px;
    color: var(--descriptionForeground);
    font-size: 12px;
    font-weight: 650;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 4px 12px;
    text-align: left;
  }

  .row:hover {
    background: var(--list-hoverBackground);
  }

  .row > :global(svg) {
    flex: none;
    color: var(--descriptionForeground);
  }

  .row[aria-expanded="true"] > :global(svg) {
    transform: rotate(90deg);
  }

  .row .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .off .name,
  .state {
    color: var(--descriptionForeground);
  }

  .state {
    flex: none;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .details,
  .broken {
    padding: 2px 12px 10px 30px;
    overflow-wrap: anywhere;
    user-select: text;
  }

  .broken {
    padding-left: 16px;
  }

  .error {
    margin: 2px 0 6px;
    color: var(--errorForeground);
  }

  dl {
    margin: 6px 0 10px;
  }

  dt {
    margin-top: 6px;
    color: var(--descriptionForeground);
    font-size: 12px;
  }

  dd {
    margin: 0;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .action {
    padding: 4px 10px;
    border-radius: 4px;
    background: var(--button-secondaryBackground);
  }

  .action:hover:enabled {
    filter: brightness(1.12);
  }

  .action:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .none {
    padding: 2px 16px;
    color: var(--descriptionForeground);
  }
</style>
