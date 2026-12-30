import { getContext, setContext } from "svelte";
import type { Members } from "./members";

// Display names (built-in server): what registered users want to be
// called, next to their fixed name (the handle). Only to show: whatever is
// sent, stored, compared or looked up keeps using the handle or the id.

// name "": none, only someone else's display name looks like the handle.
// showHandle: others look the same, so the handle goes next to the name.
export type DisplayName = { name: string; showHandle: boolean };
export type DisplayNames = Readonly<Record<number, DisplayName>>; // by user id

// How to show someone; double: with the handle next to the name.
export type ShownName = { name: string; handle: string; double: boolean };
export const plainName = (name: string): ShownName => ({ name, handle: name, double: false });

export type ShownNames = {
  // By user id; null: someone without one (a guest). name: the handle.
  of: (id: number | null, name: string) => ShownName;
  // Where the server tells only the handle (typing, poll voters).
  byHandle: (name: string) => ShownName;
};
const PLAIN: ShownNames = { of: (_, name) => plainName(name), byHandle: plainName };

// The server compares names by their looks (names.Looks, Unicode TS 39),
// but only those of registered users. A guest without a registration is
// compared here, with the letters most often taken for Latin ones. Too
// strict only shows a handle more.
const LATIN: Record<string, string> = {
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", ѕ: "s", і: "i", ј: "j", ԁ: "d", ԛ: "q", ԝ: "w", һ: "h", ӏ: "l",
  α: "a", β: "b", ε: "e", η: "n", ι: "i", κ: "k", μ: "u", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", γ: "y", ζ: "z", ı: "i",
};
const look = (name: string) =>
  [...name.normalize("NFKD").toLowerCase()]
    .map((c) => LATIN[c] ?? c)
    .join("")
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
    .replace(/^[@\s]+|\s+$/g, "")
    .replace(/[i1|]/g, "l")
    .replace(/0/g, "o")
    .replace(/m/g, "rn");
const key = (name: string) => name.normalize("NFC").toLowerCase();

// handles: registered users by id. guests: names without a user id, of
// people online and of authors in the open chats.
export const shownNames = (display: DisplayNames | null, handles: Members, guests: readonly string[]): ShownNames => {
  const entries = Object.entries(display ?? {}).map(([id, d]) => ({ ...d, id: Number(id), handle: handles[Number(id)] }));
  if (!display || !entries.length) return PLAIN;
  const ids = new Map(entries.flatMap((e) => (e.handle === undefined ? [] : [[e.handle, e.id]])));
  const named = new Map<string, (string | undefined)[]>(); // look -> handles
  for (const e of entries) if (e.name) named.set(look(e.name), [...(named.get(look(e.name)) ?? []), e.handle]);
  // Old messages of the account itself have no id either: no double.
  const takenBy = (guest: string) => (named.get(look(guest)) ?? []).some((h) => h === undefined || key(h) !== key(guest));
  const taken = new Set(guests.filter(takenBy).map(look));
  const doubles = new Set(entries.filter((e) => e.showHandle || (e.name && taken.has(look(e.name)))).map((e) => e.id));
  const of = (id: number | null, name: string): ShownName =>
    id === null ? { ...plainName(name), double: takenBy(name) } : { name: display[id]?.name || name, handle: name, double: doubles.has(id) };
  return { of, byHandle: (name) => of(ids.get(name) ?? null, name) };
};

// Whose name an author's is, for ShownNames.of: the user id, null for a
// guest; undefined for a webhook's post (its name may be anyone's).
type Authored = { authorId?: number; webhook?: unknown };
export const authorOf = (m: Authored) => (m.webhook ? undefined : (m.authorId ?? null));
export const shownAuthor = (names: ShownNames, m: Authored & { author: string }): ShownName => {
  const id = authorOf(m);
  return id === undefined ? plainName(m.author) : names.of(id, m.author);
};

// The handle goes next to the name. both: whoever has a display name (the
// profile, and what acts on a person).
export const withHandle = (s: ShownName, both = false) => s.double || (both && s.name !== s.handle);

// Right-to-left letters would move the text around the name: isolated,
// as <bdi> does it in HTML.
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
const isolated = (text: string) => (RTL.test(text) ? `\u2068${text}\u2069` : text);

// A name in plain text (labels, titles, notifications); HTML has
// UserName.svelte.
export const nameText = (s: ShownName, both = false) =>
  withHandle(s, both) ? `${isolated(s.name)} (@${isolated(s.handle)})` : s.name === s.handle ? s.name : isolated(s.name);

// The request to set or clear ("") ours, and the event that answers it.
// The server keeps names in NFC with single spaces; the own handle is none.
export const displayNameRequest = (name: string) => JSON.stringify({ type: "set-display-name", name });
export const keptDisplayName = (name: string, handle: string) => {
  const kept = name.split(/\s+/).filter(Boolean).join(" ").normalize("NFC");
  return kept === handle ? "" : kept;
};

// Components below the client get the current server's names (as avatars
// do, see avatar.ts).
const KEY = Symbol("display names");
export const setShownNames = (get: () => ShownNames) => setContext(KEY, get);
export const shownNamesFor = (): (() => ShownNames) => getContext<(() => ShownNames) | undefined>(KEY) ?? (() => PLAIN);
