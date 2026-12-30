// @vitest-environment jsdom
import { initialState, type ServerState } from "@kallisti/protocol";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Client from "../src/components/Client.svelte";
import type { Connection } from "../src/lib/connection.svelte";
import { AWAY_AFTER_MS } from "../src/lib/presence";
import type { Place } from "../src/lib/place";
import { createPushHold, PUSH_WAIT_MS, type PushHold } from "../src/lib/pushHold";
import { settings } from "../src/lib/settings.svelte";
import { initialTextState, type ServerEvent, type TextState } from "../src/lib/textChannels";
import { createContextDemand } from "../src/lib/voice/contextDemand";

// The page's own notifications against the server's push (see lib/pushHold).
const MINE = "https://fcm.googleapis.com/mine";
let shown: string[] = [];
let endpoint: string | null = MINE;
let client: ReturnType<typeof mount> | null = null;

const open = (pushHold?: PushHold) => {
  const listeners = new Set<(ev: ServerEvent) => void>();
  const state = {
    ...initialState, status: "synced", session: 1, rootPermissions: 0,
    channels: { 0: { id: 0, name: "Root", parent: null, description: "", descriptionHash: null, position: 0, temporary: false, links: [] } },
    users: { 1: { session: 1, name: "me", channelId: 0, userId: 1, comment: "", selfMute: true, selfDeaf: false } },
  } as unknown as ServerState;
  let text = $state.raw<TextState>({ ...initialTextState, available: true, channels: [{ id: 3, name: "general" }, { id: 4, name: "random" }] });
  const noop = vi.fn();
  const connection = {
    state, get text() { return text; }, httpBase: "https://example.test", account: false,
    capture: null, playback: null, audio: null, streams: null, closed: false, info: {}, send: vi.fn(),
    onTextEvent: (fn: (ev: ServerEvent) => void) => (listeners.add(fn), () => listeners.delete(fn)),
    fetchComment: noop, fetchTextures: noop, fetchDescriptions: noop, setAway: vi.fn(),
    requestHistory: noop, markRead: noop, previews: noop, fileLinks: noop, typing: noop,
  };
  const target = document.createElement("div");
  document.body.append(target);
  client = mount(Client, { target, props: { connection: connection as unknown as Connection, audioDemand: createContextDemand(), pushHold, resume: { view: { kind: "text", id: 4 }, thread: null } as unknown as Place } });
  flushSync();
  return {
    setAway: connection.setAway,
    tell: (ev: ServerEvent) => listeners.forEach((f) => f(ev)),
    dnd: () => (text = { ...text, ownStatus: { status: "dnd" } }),
    // A click on a channel in the list.
    go: (name: string) => {
      const row = [...target.querySelectorAll<HTMLElement>("button, a")].find((b) => b.textContent?.trim() === name);
      if (!row) throw new Error(`no ${name}`);
      row.click();
      flushSync();
    },
  };
};
const idle = () => vi.advanceTimersByTimeAsync(AWAY_AFTER_MS + 15_000);
const look = (on: boolean) => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: on ? "visible" : "hidden" });
  document.dispatchEvent(new Event("visibilitychange"));
};
const mention = (id: number): ServerEvent => ({ type: "message", message: { id, channel: 3, author: "bob", text: "@me hi", at: 0, verified: false } });

beforeEach(() => {
  vi.useFakeTimers();
  [shown, endpoint] = [[], MINE];
  localStorage.clear();
  look(false);
  settings.update({ notifications: true });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal("Notification", class {
    static permission = "granted";
    constructor(title: string) { shown.push(title); }
  });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
    addEventListener() {}, removeEventListener() {},
    getRegistration: async () => ({ scope: `${location.origin}/`, pushManager: { getSubscription: async () => endpoint && { endpoint } } }),
  } });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(async () => {
  settings.update({ notifications: false });
  if (client) await unmount(client);
  client = null;
  document.body.replaceChildren();
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(document, "visibilityState");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("notifications of a page with push in its browser", () => {
  it("come at once while the user is there", async () => {
    const { tell } = open();
    tell(mention(7));
    expect(shown).toHaveLength(1);
  });

  it("stay out when idle and the browser got the push, and come when it did not", async () => {
    const { tell, setAway } = open();
    await idle();
    expect(setAway).toHaveBeenLastCalledWith(true);
    tell(mention(7));
    tell({ type: "pushed", message: 7, endpoint: MINE });
    await vi.advanceTimersByTimeAsync(2 * PUSH_WAIT_MS);
    expect(shown).toHaveLength(0);
    tell(mention(8)); // active on another device: no push
    await vi.advanceTimersByTimeAsync(PUSH_WAIT_MS);
    expect(shown).toHaveLength(1);
  });

  it("come at once when idle without push in this browser", async () => {
    endpoint = null;
    const { tell } = open();
    await idle();
    tell(mention(7));
    await vi.advanceTimersByTimeAsync(0);
    expect(shown).toHaveLength(1);
  });

  // Held at 0 s, then what happens, then the end of the wait.
  const during = async (then: (c: ReturnType<typeof open>) => unknown, hold?: PushHold) => {
    const c = open(hold);
    await idle();
    c.tell(mention(7));
    await vi.advanceTimersByTimeAsync(1000);
    expect(shown).toHaveLength(0);
    await then(c);
    await vi.advanceTimersByTimeAsync(PUSH_WAIT_MS);
    return shown.length;
  };

  it("stay out when the user came back and opened the chat meanwhile", async () => {
    expect(await during((c) => (look(true), c.go("general")))).toBe(0);
  });

  it("come when the user came back but looks at another chat", async () => {
    expect(await during(() => look(true))).toBe(1);
  });

  it("stay out after do not disturb or notifications off meanwhile", async () => {
    expect(await during((c) => c.dnd())).toBe(0);
    await unmount(client!);
    expect(await during(() => settings.update({ notifications: false }))).toBe(0);
  });

  it("come when another tab took the lead meanwhile", async () => {
    // The other tab of the account, on the same channel (see lib/notifyLeader).
    const channels: { onmessage: ((e: { data: unknown }) => void) | null }[] = [];
    vi.stubGlobal("BroadcastChannel", class {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      constructor() { channels.push(this); }
      addEventListener(_: string, f: (e: { data: unknown }) => void) { this.onmessage = f; }
      postMessage() {}
      close() {}
    });
    const lead = () => channels.forEach((c) => c.onmessage?.({ data: { type: "active", id: "other", at: Date.now() + 1 } }));
    let tell: ReturnType<typeof open>["tell"] = () => {};
    expect(await during((c) => ((tell = c.tell), lead()))).toBe(1);
    tell(mention(8)); // the other tab's now
    await vi.advanceTimersByTimeAsync(PUSH_WAIT_MS);
    expect(shown).toHaveLength(1);
  });

  it("stay out when the client is gone, and come from the next one after a reconnect", async () => {
    const close = async () => {
      await unmount(client!);
      client = null;
    };
    const hold = createPushHold();
    expect(await during(close, hold)).toBe(0);
    expect(await during(async () => (await close(), open(hold)), hold)).toBe(1);
  });
});
