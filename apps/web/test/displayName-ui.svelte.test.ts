// @vitest-environment jsdom
import { flushSync, mount, unmount, type Component } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import MembersDialog from "../src/components/MembersDialog.svelte";
import ModerationDialog from "../src/components/ModerationDialog.svelte";
import UserName from "../src/components/UserName.svelte";
import { shownNames } from "../src/lib/displayNames";
import type { DisplayMessage } from "../src/lib/textChannels";
import { flush, input, show, submit } from "./helpers/composer.svelte";
import NamesHarness from "./helpers/NamesHarness.svelte";

const handles = { 5: "mira", 6: "ally_k" };
const named = (name: string, showHandle = false) => shownNames({ 5: { name, showHandle } }, handles, []);
const mounted: ReturnType<typeof mount>[] = [];
afterEach(async () => { for (const c of mounted.splice(0)) await unmount(c); });
const render = (component: Component<any>, props: object, names = named("Mira Quartz")) => {
  mounted.push(mount(NamesHarness, { target: document.body, props: { names, component, props } }));
  flushSync();
};
const text = (el: Element | null = document.body) => el!.textContent!.replace(/\s+/g, " ").trim();

describe("a person's name", () => {
  it("shows the display name, with the handle where names look alike or both are asked for", () => {
    render(UserName, { name: "mira", id: 5 });
    expect(text()).toBe("Mira Quartz");
    render(UserName, { name: "mira", id: 5, both: true });
    expect(text()).toContain("Mira Quartz @mira");
  });

  it("draws markup as text, and keeps the direction of a name inside it", () => {
    render(UserName, { name: "mira", id: 5 }, named('<img src=x onerror="alert(1)"> &amp;', true));
    expect(document.querySelector("img")).toBeNull();
    expect(text()).toBe('<img src=x onerror="alert(1)"> &amp; @mira');
    expect(document.querySelectorAll("bdi")).toHaveLength(2);
  });

  it("adds no element for people without one, a guest and a webhook's name", () => {
    render(UserName, { name: "ally_k", id: 6 });
    render(UserName, { name: "mira", id: null });
    render(UserName, { name: "mira" });
    expect(document.body.children).toHaveLength(0);
    expect(document.body.textContent).toMatch(/^\s*ally_k\s*mira\s*mira\s*$/);
  });
});

describe("display names in a chat", () => {
  const line = (id: number, extra: Partial<DisplayMessage> = {}): DisplayMessage => ({ actor: null, actorName: "mira", authorId: 5, channelIds: [], treeIds: [], sessions: [], text: `text ${id}`, at: id, peer: null, source: { id, text: `text ${id}` }, ...extra });
  const authors = () => [...document.querySelectorAll(".author")].map((e) => text(e));

  it("shows authors by id, and the saved name of others", () => {
    show({ messages: [line(1), line(2, { actorName: "ally_k", authorId: 6 }), line(3, { actorName: "gone", authorId: undefined })] }, named("Mira Quartz"));
    expect(authors()).toEqual(["Mira Quartz", "ally_k", "gone"]);
  });

  it("does not show a webhook with an account's name", () => {
    show({ messages: [line(1, { authorId: undefined, webhook: 1 })] }, named("Mira Quartz"));
    expect(authors()).toEqual(["mira"]);
  });

  it("shows a quote's author by id, else the saved name", () => {
    const reply = { id: 1, author: "mira", text: "x" };
    show({ messages: [line(2, { reply: { ...reply, authorId: 5 } }), line(3, { reply })] }, named("Mira Quartz"));
    expect([...document.querySelectorAll(".quote strong")].map((e) => text(e))).toEqual(["Mira Quartz", "mira"]);
  });

  it("replies by message id, with the shown name only on screen", () => {
    const { onSend } = show({ messages: [line(1)] }, named("Mira Quartz"));
    document.querySelector<HTMLButtonElement>('[data-message="1"] button[aria-label="Reply"]')!.click();
    flushSync();
    expect(text(document.querySelector(".replying"))).toContain("Mira Quartz");
    input(document.querySelector(".composer textarea")!, "hello");
    submit();
    expect(onSend).toHaveBeenCalledWith("hello", 1, false);
  });

  it("suggests and inserts the handle in a mention, and blocks by it", () => {
    const { onSend } = show({ messages: [line(1)], people: ["ally_k", "mira"], blocked: (name: string | null) => name === "Mira Quartz" }, named("Mira Quartz"));
    expect(authors()).toEqual(["Mira Quartz"]); // only the handle is blocked or not
    const box = document.querySelector<HTMLTextAreaElement>(".composer textarea")!;
    box.focus();
    input(box, "@mir");
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    expect(box.value).toBe("@mira ");
    submit();
    expect(onSend.mock.calls[0]![0].trim()).toBe("@mira");
  });

  it("names both in a direct chat's title only if needed, and writes to the handle", () => {
    show({ title: "Mira Quartz", person: named("Mira Quartz").of(5, "mira"), kind: "dm" }, named("Mira Quartz"));
    expect(text(document.querySelector("h1"))).toBe("Mira Quartz");
    expect(document.querySelector<HTMLTextAreaElement>(".composer textarea")!.placeholder).toBe("Message @mira");
  });
});

describe("actions on a person", () => {
  it("shows the handle too in the users list", () => {
    const noop = vi.fn(async () => {});
    const onUnregister = vi.fn(async () => {});
    render(ModerationDialog, {
      bans: null, registered: [{ userId: 5, name: "mira" }, { userId: 6, name: "ally_k" }], mayDelete: () => true,
      rights: { bans: false, editBans: false, users: true, emoji: false }, onLoad: vi.fn(), onSetBans: noop, onUnregister,
      emoji: [], onAddEmoji: noop, onDeleteEmoji: noop, stickers: [], onAddSticker: noop, onEditSticker: noop, onDeleteSticker: noop, onClose: vi.fn(),
    });
    expect([...document.querySelectorAll("li strong")].map((e) => text(e))).toEqual(["Mira Quartz @mira", "ally_k"]);
  });

  it("shows the handle too where members are chosen, and saves ids and handles", async () => {
    const onSubmit = vi.fn(async () => {});
    render(MembersDialog, { name: "staff", members: [], registered: [{ userId: 5, name: "mira" }, { userId: 6, name: "ally_k" }], onLoad: vi.fn(), onSubmit, onClose: vi.fn() });
    const select = document.querySelector("select")!;
    expect([...select.options].map((o) => o.textContent)).toContain("Mira Quartz (@mira)");
    select.value = "5";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    expect(text(document.querySelector("li"))).toContain("Mira Quartz @mira");
    submit("dialog form");
    await flush();
    expect(onSubmit).toHaveBeenCalledWith([{ id: 5, name: "mira" }]);
  });
});
