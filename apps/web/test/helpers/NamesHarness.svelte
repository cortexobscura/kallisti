<script lang="ts">
  import type { Component } from "svelte";
  import { setShownNames, type ShownNames } from "../../src/lib/displayNames";

  // A component below a client that knows display names.
  let { names, component: Tested, props }: { names: ShownNames; component: Component<any>; props: object } = $props();
  setShownNames(() => names);
</script>

<Tested {...props} />
