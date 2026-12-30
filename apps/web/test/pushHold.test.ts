import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPushHold, PUSH_WAIT_MS } from "../src/lib/pushHold";

const note = { title: "bob", body: "hi", channel: 3 };
const other = { ...note, body: "again" };
// A hold with a client that shows, in a browser with this subscription.
const setup = (endpoint: () => Promise<string | null> = async () => MINE) => {
  const [held, show] = [createPushHold(), vi.fn()];
  const detach = held.showWith(show);
  return { ...held, show, detach, hold: (message: number, n = note) => held.hold(message, n, endpoint) };
};
const MINE = "https://fcm.googleapis.com/mine";

describe("createPushHold", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it("is quiet when this browser got the push", async () => {
    const { show, ...held } = setup();
    held.hold(7);
    held.pushed(7, "https://fcm.googleapis.com/phone");
    held.pushed(7, MINE);
    await later(2 * PUSH_WAIT_MS);
    expect(show).not.toHaveBeenCalled();
  });

  it("shows it when only other browsers or other messages were pushed, or none (an active device, the minute's limit, an older server)", async () => {
    const { show, ...held } = setup();
    held.hold(7);
    held.pushed(7, "https://fcm.googleapis.com/phone");
    held.pushed(8, MINE);
    await later(PUSH_WAIT_MS - 1);
    expect(show).not.toHaveBeenCalled();
    await later(1);
    expect(show).toHaveBeenCalledOnce();
    held.pushed(7, MINE); // too late
    await later(PUSH_WAIT_MS);
    expect(show).toHaveBeenCalledOnce();
  });

  it("shows it at once without push in this browser", async () => {
    for (const none of [async () => null, async () => Promise.reject(new Error("no service worker"))]) {
      const { show, hold } = setup(none);
      hold(7);
      await later(0);
      expect(show).toHaveBeenCalledOnce();
      await later(PUSH_WAIT_MS);
      expect(show).toHaveBeenCalledOnce();
    }
  });

  it("knows a push told before this browser's endpoint is known", async () => {
    const { show, ...held } = setup(() => new Promise((r) => setTimeout(() => r(MINE), 100)));
    held.hold(7);
    held.pushed(7, MINE);
    await later(2 * PUSH_WAIT_MS);
    expect(show).not.toHaveBeenCalled();
  });

  it("does not wait for a browser that never answers", async () => {
    const { show, hold } = setup(() => new Promise(() => {}));
    hold(7);
    await later(PUSH_WAIT_MS);
    expect(show).toHaveBeenCalledOnce();
  });

  it("holds each message by itself", async () => {
    const { show, ...held } = setup();
    held.hold(7);
    held.hold(8, other); // dropped by the server: one push a minute
    held.pushed(7, MINE);
    await later(PUSH_WAIT_MS);
    expect(show.mock.calls).toEqual([[other]]);
  });

  it("gives what is held to the client there at the end, to none without one", async () => {
    const { show, ...held } = setup();
    held.hold(7);
    const next = vi.fn();
    const leave = held.showWith(next); // a reconnect: the new client, then the old one goes
    held.detach();
    await later(PUSH_WAIT_MS);
    expect(show).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledExactlyOnceWith(note);
    held.hold(8);
    leave();
    await later(PUSH_WAIT_MS);
    expect(next).toHaveBeenCalledOnce();
  });

  it("forgets everything when cleared, also while the endpoint is asked for", async () => {
    for (const endpoint of [async () => MINE, async () => null]) {
      const { show, ...held } = setup(endpoint);
      held.hold(7);
      held.hold(8, other);
      held.clear();
      await later(2 * PUSH_WAIT_MS);
      expect(show).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    }
  });
});
