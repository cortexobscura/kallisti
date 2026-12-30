<script lang="ts">
  import { t } from "../lib/i18n.svelte";
  import { busyLabel } from "../lib/saveFeedback";
  import { createSave } from "../lib/saveFeedback.svelte";
  import SaveStatus from "./SaveStatus.svelte";

  // Set, change or remove our display name (see lib/displayNames). The
  // server checks it: its refusal shows next to the buttons.
  // current "": none. onSave: settles with the server's answer.
  let { handle, current, onSave }: { handle: string; current: string; onSave: (name: string) => Promise<void> } = $props();

  const MAX = 32; // characters, as the server counts them
  let draft = $derived(current);
  const count = $derived([...draft.trim()].length);
  const save = createSave();
  const submit = (name: string) => save.run(async () => {
    await onSave(name);
    draft = current; // as the server keeps it
  });
</script>

<form class="display-name" onsubmit={(e) => (e.preventDefault(), submit(draft.trim()))}>
  <label>
    <span class="label-row">{t("settings.displayName")} <span class="count">{count}/{MAX}</span></span>
    <input bind:value={draft} placeholder={handle} dir="auto" autocomplete="off" maxlength="200" aria-describedby="display-name-hint" />
  </label>
  <span class="hint" id="display-name-hint">{t("settings.displayNameHint", { handle })}</span>
  <div class="buttons">
    <button type="submit" disabled={save.busy || draft.trim() === current}>{busyLabel(save.state, t("common.save"))}</button>
    {#if current}<button type="button" disabled={save.busy} onclick={() => submit("")}>{t("common.remove")}</button>{/if}
    <SaveStatus save={save.state} />
  </div>
</form>

<style>
  .display-name {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-bottom: 16px;
    margin-bottom: 16px;
    border-bottom: 1px solid var(--border-subtle);
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .label-row {
    display: flex;
    justify-content: space-between;
  }
  .count {
    font-weight: normal;
    color: var(--text-faint);
  }
  input {
    padding: 10px;
    border: none;
    border-radius: 4px;
    background: var(--bg-rail);
    color: var(--text);
    font: inherit;
    font-size: 14px;
    font-weight: 400;
  }
  .hint {
    font-size: 12px;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  button {
    padding: 8px 14px;
    border-radius: 6px;
    background: var(--bg-input);
    color: var(--text);
  }
  button:disabled {
    opacity: 0.6;
  }
</style>
