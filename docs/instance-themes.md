# Instance themes

Administrators of the built-in Kallisti server can set separate dark and light
color palettes in **Server settings → Overview → Server colors**. Enable an
override beside a color, pick its value, and save. Unchecked colors retain the
client's defaults. **Discard edits** restores the last received server palette;
**Remove server colors** deletes the saved palette and restores defaults for
connected clients. The editor keeps your draft while open; if another administrator
changes the palette, use **Discard edits** to load their latest values before
saving. Saving replaces their palette rather than merging drafts. Changes are stored in Kallisti's SQLite database and survive
restarts. Saving waits for the server's confirmation.

The **Load Afterdark palette** button fills both modes with an optional palette
inspired by violet neon, charcoal backgrounds and pale lavender lettering. It
only fills the form: save to publish it. The default Kallisti palette is unchanged
until an administrator saves colors.

Each member keeps their dark, light or system preference. **Settings → Use server
colors** is enabled by default and can be disabled on that device. A server cannot
force a mode. The currently displayed server supplies the colors; hidden server
connections do not take over the page. Switching servers, logging out, removing a
palette, or connecting to an older server clears the previous overrides.

## Validation and compatibility

Palettes contain only the 20 supported color tokens. Values must be six-digit
hex colors (`#rrggbb`). There is no custom CSS, external resource loading, layout
control, transparency or ability to change status colors. The server validates
size, shape, tokens and literal values; the client independently validates them
and rejects the entire palette if it is malformed or fails contrast checks.

The client checks the existing text/background pairs at 4.5:1. Additional text
surfaces, focus accents, badges and status indicators must meet 4.5:1 or 3:1 as
appropriate, or retain at least their upstream contrast where the existing
palette is already below that threshold. This does not claim full WCAG
conformance: checks include ordinary mention pills and tinted chat rows, but
image overlays and every possible visual state are not covered. The administration form blocks saving palettes that fail these
checks. Direct protocol clients can store structurally valid low-contrast colors,
but updated web/desktop clients will display defaults instead.

The palette is public branding, delivered by `/api/server` before login, the
sidecar `ready` message, and live `theme` events. It must not contain secrets.
Only a registered administrator on the built-in server can save or remove it;
guests, ordinary members, agent API tokens and external Murmur sessions cannot.
Older servers omit the field, so the administration controls remain hidden.
Older clients ignore the new fields and events. A malformed palette from an
untrusted server is treated as unavailable: defaults are shown and the server
color editor is hidden until a valid palette (or explicit removal) arrives.

Colors apply after server information loads. The initial page can briefly show
the default palette. No CSS is injected into server-rendered HTML, and installed
app manifest/splash colors remain unchanged. The browser address-bar color follows
the active palette once loaded. Desktop clients use the same runtime mechanism.

## Wire format

`{"type":"set-theme","theme":{"dark":{"accent":"#c896ef"},"light":{}}}`
replaces the whole palette; it is not a patch. The server accepts at most 4096
bytes in `theme`, normalizes hex colors to lowercase, and rejects duplicate keys,
unknown modes and unknown tokens. `{"type":"set-theme","theme":null}` removes
it. A successful request broadcasts `{"type":"theme","theme":...}`; a refused
request returns the existing management error response and does not broadcast.

## Verification and Afterdark smoke

Run `make check-themes` for focused validation and `make vet` for all Go packages.
The production smoke happens only after the requested independent review:

1. Record the exact Afterdark workload, current image digest and saved palette;
   preserve its database, volumes, host routing and Mumble ports.
2. Deploy the reviewed candidate using the existing deployment mechanism.
3. As an admin, load and save Afterdark. Confirm another connected client receives
   it, and a fresh login page does too. Check dark, light, system and opt-out.
4. Switch to an unthemed server and back; check colors and the address bar.
   Verify an ordinary member cannot save a palette.
5. Remove and restore the palette. Reconnect and confirm persistence. Restore the
   recorded image and palette if the smoke fails.

Local tests are not evidence of a successful live deployment or visual smoke.
