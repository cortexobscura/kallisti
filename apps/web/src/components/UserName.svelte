<script lang="ts">
  import { nameText, plainName, shownNamesFor, withHandle, type ShownName } from "../lib/displayNames";
  import { splitName } from "../lib/userName";

  // A person's name: the display name if they have one, and the handle next
  // to it where names look alike (see lib/displayNames). An account from
  // another server's home (@host) faded.
  // id: the user id (null: a guest); undefined: just this name (a webhook's).
  // both: the handle next to every display name. wrap: a long name takes
  // more lines (else it is cut, but not the handle's start).
  // shown: worked out already (a friend on another server).
  let { name, id, both = false, wrap = false, shown }: { name: string; id?: number | null; both?: boolean; wrap?: boolean; shown?: ShownName } = $props();
  const names = shownNamesFor();
  const s = $derived(shown ?? (id === undefined ? plainName(name) : names().of(id, name)));
  const beside = $derived(withHandle(s, both));
</script>

{#snippet handle()}
  {@const parts = splitName(s.handle)}
  {parts.own}{#if parts.host}<span class="host">@{parts.host}</span>{/if}
{/snippet}

{#if s.name === s.handle && !beside}
  {@render handle()}
{:else}
  <span class="shown" class:wrap title={wrap ? undefined : nameText(s, both)}
    ><bdi>{#if s.name === s.handle}{@render handle()}{:else}{s.name}{/if}</bdi>{#if beside}{" "}<span class="at">@<bdi>{s.handle}</bdi></span>{/if}</span
  >
{/if}

<style>
  .host {
    opacity: 0.55;
    font-weight: normal;
  }
  /* A line height of its own: emoji and other scripts' fonts are taller,
     and would push the lines around the name apart. */
  .shown {
    line-height: 1.3;
    display: inline-flex;
    align-items: baseline;
    gap: 0.35em;
    max-width: 100%;
    vertical-align: bottom;
  }
  .shown > * {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* The name gives way first: the handle tells who it is. */
  .shown > .at {
    flex-shrink: 0;
    max-width: 65%;
  }
  .at {
    font-size: 0.85em;
    font-weight: normal;
    opacity: 0.75;
  }
  .shown.wrap,
  .shown.wrap > * {
    display: inline;
    white-space: normal;
    overflow-wrap: anywhere;
  }
</style>
