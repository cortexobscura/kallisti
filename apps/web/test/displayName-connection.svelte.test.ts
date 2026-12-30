// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("../src/lib/voice/capture.svelte", () => ({ createCapture: vi.fn() }));
vi.mock("../src/lib/voice/playback.svelte", () => ({ createPlayback: vi.fn() }));
vi.mock("../src/lib/stream/client.svelte", () => ({ createStreamClient: () => null, streamingSupported: () => false }));
import { encodeMessage } from "@kallisti/protocol";
import { connect, type Connection } from "../src/lib/connection.svelte";
import { Socket } from "./helpers/socket";

let c: Connection, ws: Socket;
const frame = (data: Uint8Array) => ws.onmessage!({ data: data.slice().buffer as unknown as string });
const event = (name: string, id = 5) => ws.reply({ type: "display-name", id, name, showHandle: false });
const asked = () => ws.sent.filter((s) => typeof s === "string" && s.includes("set-display-name")).map((s) => JSON.parse(s).name);
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  c = connect("wss://example.test", { username: "mira" }, null);
  ws = Socket.latest;
  frame(encodeMessage("UserState", { session: 1, name: "mira", userId: 5 }));
  frame(encodeMessage("ServerSync", { session: 1 }));
  ws.reply({ type: "ready", channels: [], uploadMax: 1, members: [{ id: 5, name: "mira" }], displayNames: [] });
});
afterEach(() => { c.close(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("is done once the server tells the name back, not with someone else's or another name", async () => {
  const done = vi.fn();
  const saved = c.setDisplayName(" Mira  Quartz ").then(done);
  expect(asked()).toEqual([" Mira  Quartz "]); // the server decides how it is kept
  event("Mira Quartz", 6);
  event("Mira");
  await vi.advanceTimersByTimeAsync(0);
  expect(done).not.toHaveBeenCalled();
  event("Mira Quartz");
  await saved;
  expect(c.text.displayNames![5]).toEqual({ name: "Mira Quartz", showHandle: false });
});

it("clears the name, also with the own handle", async () => {
  for (const name of ["", "mira"]) {
    event("Mira");
    const saved = c.setDisplayName(name);
    event("");
    await saved;
    expect(c.text.displayNames).toEqual({});
  }
});

it.each([{ about: "display-name" }, { about: "rate", request: "set-display-name" }])("fails with the server's reason (%o)", async (about) => {
  const failed = expect(c.setDisplayName("admin")).rejects.toThrow("this name is reserved");
  ws.reply({ type: "error", message: "slow down", about: "rate", request: "set-status" }); // another request's
  ws.reply({ type: "error", message: "this name is reserved", ...about });
  await failed;
  expect(c.text.displayNames).toEqual({});
});

it("shows a refusal next to its field only, not over the chat", () => {
  ws.reply({ type: "error", message: "this name is reserved", about: "display-name" });
  expect(c.text.lastError).toBeNull();
});

it("fails without an answer, and when the connection is gone", async () => {
  const silent = expect(c.setDisplayName("Mira")).rejects.toThrow();
  await vi.advanceTimersByTimeAsync(10_000);
  await silent;
  const cut = expect(c.setDisplayName("Mira")).rejects.toThrow();
  ws.close();
  await cut;
  ws.readyState = 3;
  await expect(c.setDisplayName("Mira")).rejects.toThrow();
});
