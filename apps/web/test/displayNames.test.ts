import { describe, expect, it } from "vitest";
import { displayNameRequest, keptDisplayName, nameText, plainName, shownAuthor, shownNames, type DisplayNames } from "../src/lib/displayNames";
import { initialTextState, parseServerEvent, reduceText, type TextState } from "../src/lib/textChannels";

const handles = { 5: "mira", 6: "ally_k", 7: "tobi" };
const display = (name: string, showHandle = false): DisplayNames => ({ 5: { name, showHandle } });

describe("how a person is shown", () => {
  it("shows the display name, and the handle of everyone else", () => {
    const names = shownNames(display("Mira Quartz"), handles, []);
    expect(names.of(5, "mira")).toEqual({ name: "Mira Quartz", handle: "mira", double: false });
    expect(names.of(7, "tobi")).toEqual(plainName("tobi"));
    expect(names.byHandle("mira").name).toBe("Mira Quartz");
    expect(names.byHandle("nobody")).toEqual(plainName("nobody"));
  });

  it("shows both users with their handle when the server says so", () => {
    const names = shownNames({ 5: { name: "Quartz", showHandle: true }, 6: { name: "", showHandle: true } }, handles, []);
    expect(nameText(names.of(5, "mira"))).toBe("Quartz (@mira)");
    expect(nameText(names.of(6, "ally_k"))).toBe("ally_k (@ally_k)");
    expect(nameText(names.of(7, "tobi"))).toBe("tobi");
  });

  // The server compares registered users only.
  it.each(["juniper", "JUNIPER", "Jun1per", "junіper", "ｊuniper"])("shows both handles while a guest is called %s", (guest) => {
    const names = shownNames(display("Juniper"), handles, [guest, "other"]);
    expect(names.of(null, guest).double).toBe(true);
    expect(names.of(5, "mira").double).toBe(true);
    expect(names.of(null, "other").double).toBe(false);
    expect(shownNames(display("Juniper"), handles, ["other"]).of(5, "mira").double).toBe(false);
  });

  it("does not take the account's own messages without an id for a guest's", () => {
    const names = shownNames(display("Mira"), handles, ["mira"]);
    expect(names.of(5, "mira").double).toBe(false);
    expect(names.of(null, "mira")).toEqual(plainName("mira"));
  });

  it("is as before without display names and with older servers", () => {
    for (const names of [shownNames(null, handles, ["mira"]), shownNames({}, handles, ["mira"])]) {
      expect(names.of(5, "mira")).toEqual(plainName("mira"));
      expect(names.of(null, "mira")).toEqual(plainName("mira"));
      expect(nameText(names.of(5, "mira"), true)).toBe("mira");
    }
  });

  it("shows an author by id; without one, and for webhooks, the saved name", () => {
    const names = shownNames(display("Mira Quartz"), { 5: "mira2" }, []);
    expect(shownAuthor(names, { author: "mira", authorId: 5 }).name).toBe("Mira Quartz"); // renamed since
    expect(shownAuthor(names, { author: "mira" }).name).toBe("mira");
    const same = shownNames(display("Builds"), handles, []);
    expect(shownAuthor(same, { author: "Builds", webhook: { id: 1 } })).toEqual(plainName("Builds"));
  });

  it("writes both names where asked, and isolates right-to-left ones", () => {
    const of = (name: string) => shownNames(display(name), handles, []).of(5, "mira");
    expect(nameText(of("Mira Quartz"))).toBe("Mira Quartz");
    expect(nameText(of("Mira Quartz"), true)).toBe("Mira Quartz (@mira)");
    expect(nameText(of("שלום"))).toBe("\u2068שלום\u2069");
    expect(nameText(of("שלום"), true)).toBe("\u2068שלום\u2069 (@mira)");
  });
});

describe("display names from the server", () => {
  const apply = (state: TextState, ...events: object[]) => events.reduce<TextState>((s, e) => reduceText(s, parseServerEvent(JSON.stringify(e))!), state);
  const ready = { type: "ready", channels: [], uploadMax: 1, members: [{ id: 5, name: "mira" }] };

  it("takes them from ready, follows changes, and starts anew with the next ready", () => {
    let s = apply(initialTextState, { ...ready, displayNames: [{ id: 5, name: "Mira", showHandle: false }] });
    expect(s.displayNames).toEqual({ 5: { name: "Mira", showHandle: false } });
    s = apply(s, { type: "display-name", id: 6, name: "", showHandle: true }, { type: "display-name", id: 5, name: "Quartz", showHandle: true });
    expect(s.displayNames).toEqual({ 5: { name: "Quartz", showHandle: true }, 6: { name: "", showHandle: true } });
    s = apply(s, { type: "display-name", id: 5, name: "", showHandle: false });
    expect(s.displayNames).toEqual({ 6: { name: "", showHandle: true } });
    expect(s.members).toEqual({ 5: "mira" }); // the handle stays
    expect(apply(s, { ...ready, displayNames: [] }).displayNames).toEqual({}); // a resync
  });

  it("knows servers without display names, and leaves out broken ones", () => {
    expect(apply(initialTextState, ready).displayNames).toBeNull();
    expect(apply(initialTextState, { ...ready, displayNames: [{ id: 5, name: "Mira" }, null, { id: 6, name: "Al", showHandle: false }] }).displayNames).toEqual({ 6: { name: "Al", showHandle: false } });
    expect(parseServerEvent('{"type":"display-name","id":"5","name":"x","showHandle":false}')).toBeNull();
    expect(parseServerEvent('{"type":"display-name","id":5,"name":7,"showHandle":false}')).toBeNull();
  });

  it("takes a quote's author id, or none", () => {
    const message = (reply: object) => parseServerEvent(JSON.stringify({ type: "message", message: { id: 2, channel: 1, author: "tobi", text: "x", at: 1, reply } }));
    expect(message({ id: 1, author: "mira", authorId: 5, text: "y" })).toMatchObject({ message: { reply: { authorId: 5 } } });
    expect(message({ id: 1, author: "mira", text: "y" })).toMatchObject({ message: { reply: { author: "mira" } } });
    expect(message({ id: 1, author: "mira", authorId: "5", text: "y" })).toBeNull();
  });

  it("asks for a name, and knows how the server keeps it", () => {
    expect(JSON.parse(displayNameRequest('a "b"'))).toEqual({ type: "set-display-name", name: 'a "b"' });
    expect(keptDisplayName("  Mira   Quartz ", "mira")).toBe("Mira Quartz");
    expect(keptDisplayName("e\u0301", "mira")).toBe("\u00e9");
    expect(keptDisplayName(" mira ", "mira")).toBe("");
  });
});
