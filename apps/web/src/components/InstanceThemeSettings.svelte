<script lang="ts">
  import { t } from "../lib/i18n.svelte";
  import { untrack } from "svelte";
  import { THEME_TOKENS, DEFAULT_PALETTES, afterdarkTheme, themeContrastErrors, type InstanceTheme, type ThemeMode } from "../lib/instanceTheme";

  const labels = {
    "bg-rail": "admin.color.bg-rail",
    "bg-sidebar": "admin.color.bg-sidebar",
    "bg-main": "admin.color.bg-main",
    "bg-input": "admin.color.bg-input",
    "bg-hover": "admin.color.bg-hover",
    "bg-active": "admin.color.bg-active",
    "bg-menu": "admin.color.bg-menu",
    "text": "admin.color.text",
    "text-strong": "admin.color.text-strong",
    "text-muted": "admin.color.text-muted",
    "text-faint": "admin.color.text-faint",
    "link": "admin.color.link",
    "accent": "admin.color.accent",
    "accent-strong": "admin.color.accent-strong",
    "border": "admin.color.border",
    "border-subtle": "admin.color.border-subtle",
    "text-on-accent": "admin.color.text-on-accent",
    "badge": "admin.color.badge",
    "highlight": "admin.color.highlight",
    "mention": "admin.color.mention",
  } as const;

  let { theme, onSave }: { theme?: InstanceTheme | null; onSave: (theme: InstanceTheme | null) => Promise<void> } = $props();
  const copy = (value: InstanceTheme | null | undefined): InstanceTheme => JSON.parse(JSON.stringify(value ?? {}));
  let draft = $state<InstanceTheme>(untrack(() => copy(theme)));
  let mode = $state<ThemeMode>("dark");
  let busy = $state(false);
  let message = $state("");
  let failed = $state(false);
  const errors = $derived(themeContrastErrors(draft));
  const tokens = $derived(draft[mode] ?? {});

  function change(token: typeof THEME_TOKENS[number], value: string | undefined) {
    const next = { ...draft[mode] };
    if (value === undefined) delete next[token];
    else next[token] = value;
    draft = { ...draft, [mode]: next };
    message = "";
  }

  async function save(value: InstanceTheme | null) {
    if (busy || (value !== null && themeContrastErrors(value).length)) return;
    busy = true;
    message = "";
    failed = false;
    try {
      await onSave(value);
      draft = copy(value);
      message = value === null ? t("admin.colorsRemoved") : t("admin.colorsSaved");
    } catch (err) {
      failed = true;
      message = err instanceof Error ? err.message : String(err);
    } finally {
      busy = false;
    }
  }
</script>

<details>
  <summary>{t("admin.colorsTitle")}</summary>
  <p>{t("admin.colorsNote")}</p>
  <fieldset disabled={busy}>
    <div class="actions">
      <label>{t("settings.theme")} <select bind:value={mode}><option value="dark">{t("settings.themeDark")}</option><option value="light">{t("settings.themeLight")}</option></select></label>
      <button type="button" onclick={() => { draft = copy(afterdarkTheme); message = ""; }}>{t("admin.colorsAfterdark")}</button>
      <button type="button" onclick={() => { draft = copy(theme); message = ""; }}>{t("admin.colorsDiscard")}</button>
    </div>
    <div class="colors">
      {#each THEME_TOKENS as token}
        <div class="color">
          <label class="override"><input type="checkbox" checked={tokens[token] !== undefined} onchange={(e) => change(token, e.currentTarget.checked ? DEFAULT_PALETTES[mode][token] : undefined)} />{t(labels[token])}</label>
          <input type="color" aria-label={`${t(mode === "dark" ? "settings.themeDark" : "settings.themeLight")} ${t(labels[token])}`} value={tokens[token] ?? DEFAULT_PALETTES[mode][token]} disabled={tokens[token] === undefined} oninput={(e) => change(token, e.currentTarget.value)} />
        </div>
      {/each}
    </div>
    {#if errors.length}
      <div role="alert"><p>{t("admin.colorsContrast")}</p><ul>{#each errors as error}<li>{error}</li>{/each}</ul></div>
    {/if}
    <div class="actions">
      <button type="button" disabled={errors.length > 0} onclick={() => save(draft)}>{busy ? t("admin.colorsSaving") : t("admin.colorsSave")}</button>
      <button type="button" onclick={() => save(null)}>{t("admin.colorsRemove")}</button>
    </div>
  </fieldset>
  {#if message}<p role={failed ? "alert" : "status"}>{message}</p>{/if}
</details>

<style>
  details { margin: 1rem 0; }
  summary { cursor: pointer; font-weight: 600; }
  p { color: var(--text-muted); }
  fieldset { border: 0; padding: 0; min-width: 0; }
  .colors { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.5rem; margin: 1rem 0; }
  .color, .actions { display: flex; align-items: center; gap: 0.5rem; }
  .color { justify-content: space-between; }
  .override { display: flex; align-items: center; gap: 0.4rem; }
  .actions { flex-wrap: wrap; }
  input[type="color"] { width: 3rem; height: 2rem; padding: 0; }
</style>
