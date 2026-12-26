<script lang="ts">
  import { t, type MessageKey } from "../core/i18n";
  import {
    autoSaveField,
    editorFields,
    extensionSections,
    languageField,
    themeField,
    valueOf,
    type Field,
  } from "../core/settings";
  import { settings } from "./settings.svelte";
  import { openSettingsFile, saveSetting, workspace } from "./workspace.svelte";

  const sections: { title: string; fields: (Field & { label: string })[] }[] = $derived([
    {
      title: t("settings.appearance"),
      fields: [
        ...(workspace.themes.length
          ? [{ ...themeField(workspace.themes), label: t("setting.workbench.colorTheme") }]
          : []),
        {
          ...languageField(workspace.extensions?.contributions.localizations ?? []),
          label: t("setting.workbench.language"),
          description: t("setting.workbench.language.restart"),
        },
      ],
    },
    {
      title: t("settings.editor"),
      fields: [
        ...editorFields.map((field) => ({
          ...field,
          label: t(`setting.${field.key}` as MessageKey),
        })),
        {
          ...autoSaveField,
          label: t("setting.files.autoSaveInterval"),
          description: t("setting.files.autoSaveInterval.about"),
        },
      ],
    },
    ...extensionSections(workspace.extensions?.contributions.configuration ?? []).map(
      ({ title, fields }) => ({
        title,
        fields: fields.map((field) => ({ ...field, label: field.key })),
      }),
    ),
  ]);

  async function change(field: Field, input: HTMLInputElement | HTMLSelectElement) {
    const isBox = input instanceof HTMLInputElement && input.type === "checkbox";
    const numeric = field.type === "number" || field.type === "integer";
    const value = isBox ? input.checked : numeric ? Number(input.value || NaN) : input.value;
    // A value that does not suit the field, or could not be saved, must not stay on screen.
    if (valueOf(field, { [field.key]: value }) === value) await saveSetting(field.key, value);
    const current = valueOf(field, settings.stored);
    if (isBox) input.checked = current as boolean;
    else input.value = String(current);
  }
</script>

<section class="settings" aria-label={t("settings.title")}>
  <div class="page">
    <header>
      <h1>{t("settings.title")}</h1>
      {#if settings.path !== undefined}
        <button type="button" onclick={openSettingsFile}>
          {t("settings.openFile")}
        </button>
      {/if}
    </header>
    {#if settings.problem}
      <p class="problem" role="alert">{settings.problem}</p>
    {/if}
    <fieldset disabled={settings.problem !== undefined}>
      {#each sections as section, at (at)}
        <h2>{section.title}</h2>
        {#each section.fields as field (field.key)}
          {const value = $derived(valueOf(field, settings.stored))}
          {const id = $derived(`setting-${field.key}`)}
          <div class="row">
            <div>
              <label for={id}>{field.label}</label>
              {#if field.description}<p id="{id}-about">{field.description}</p>{/if}
            </div>
            {#if field.type === "boolean"}
              <input
                {id}
                type="checkbox"
                aria-describedby={field.description && `${id}-about`}
                checked={value as boolean}
                onchange={(event) => change(field, event.currentTarget)}
              />
            {:else if field.options}
              <select
                {id}
                aria-describedby={field.description && `${id}-about`}
                {value}
                onchange={(event) => change(field, event.currentTarget)}
              >
                {#each field.options as option (option)}
                  <option value={option}>{field.labels?.[option] ?? option}</option>
                {/each}
              </select>
            {:else}
              <input
                {id}
                type={field.type === "string" ? "text" : "number"}
                class={{ short: field.type !== "string" }}
                min={field.min}
                max={field.max}
                step={field.type === "number" ? "any" : 1}
                spellcheck="false"
                aria-describedby={field.description && `${id}-about`}
                {value}
                onchange={(event) => change(field, event.currentTarget)}
              />
            {/if}
          </div>
        {/each}
      {/each}
    </fieldset>
  </div>
</section>

<style>
  .settings {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .page {
    max-width: 680px;
    margin: 0 auto;
    padding: 24px 24px 40px;
  }

  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
  }

  h1 {
    font-size: 22px;
    font-weight: 700;
  }

  h2 {
    margin: 28px 0 4px;
    font-size: 14px;
    font-weight: 650;
  }

  header button {
    padding: 6px 12px;
    border-radius: 4px;
    background: var(--button-secondaryBackground);
  }

  header button:hover {
    filter: brightness(1.12);
  }

  .problem {
    margin-top: 16px;
    padding: 10px 14px;
    border: 1px solid var(--errorForeground);
    border-radius: 6px;
    background: var(--inputValidation-errorBackground);
    user-select: text;
  }

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  fieldset:disabled {
    opacity: 0.55;
  }

  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    min-height: 44px;
    padding: 6px 0;
    border-bottom: 1px solid var(--panel-border);
  }

  .row > div {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .row p {
    color: var(--descriptionForeground);
    font-size: 12px;
  }

  input,
  select {
    flex: none;
    width: min(240px, 45%);
    padding: 5px 8px;
    border: 1px solid var(--panel-border);
    border-radius: 4px;
    background: var(--input-background);
    color: inherit;
    font: inherit;
  }

  .short {
    width: 88px;
  }

  input[type="checkbox"] {
    width: 16px;
    height: 16px;
    accent-color: var(--button-background);
  }

  /* A narrow group puts each control under its name. */
  @container (max-width: 440px) {
    .page {
      padding: 16px 12px 24px;
    }

    header,
    .row {
      flex-wrap: wrap;
    }

    h1 {
      min-width: 0;
      overflow-wrap: anywhere;
      font-size: 18px;
    }

    .row > div {
      flex-basis: 100%;
    }

    select,
    input:not([type="checkbox"], .short) {
      width: 100%;
    }
  }
</style>
