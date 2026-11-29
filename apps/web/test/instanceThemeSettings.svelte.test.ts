// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import InstanceThemeSettings from "../src/components/InstanceThemeSettings.svelte";
import { afterdarkTheme } from "../src/lib/instanceTheme";
import { confirmsManage } from "../src/lib/saveFeedback";
import { parseServerEvent } from "../src/lib/textChannels";

const mounted: ReturnType<typeof mount>[] = [];
afterEach(async () => {
  for (const component of mounted.splice(0)) await unmount(component);
  document.body.replaceChildren();
});
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;
const click = (label: string) => { button(label).click(); flushSync(); };
const show = (onSave = vi.fn(async () => {})) => {
  mounted.push(mount(InstanceThemeSettings, { target: document.body, props: { theme: afterdarkTheme, onSave } }));
  flushSync();
  return onSave;
};

describe("instance theme administration", () => {
  it("waits for server confirmation, surfaces failure, and allows retry", async () => {
    let reject!: (error: Error) => void;
    const save = vi.fn(() => new Promise<void>((_, no) => { reject = no; }));
    show(save);
    click("Save server colors");
    expect(save).toHaveBeenCalledWith(afterdarkTheme);
    expect(document.querySelector("fieldset")!.disabled).toBe(true);
    expect(document.body.textContent).not.toContain("Server colors saved.");
    reject(new Error("permission revoked"));
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')?.textContent).toBe("permission revoked"));
    expect(document.querySelector("fieldset")!.disabled).toBe(false);
  });

  it("blocks unreadable colors but still permits removing the palette", async () => {
    const save = show();
    const text = document.querySelector<HTMLInputElement>('input[aria-label="Dark Text"]')!;
    text.value = afterdarkTheme.dark!["bg-main"]!;
    text.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(button("Save server colors").disabled).toBe(true);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("contrast");
    click("Save server colors");
    expect(save).not.toHaveBeenCalled();
    click("Remove server colors");
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith(null));
  });

  it("loads both Afterdark modes without publishing until save", async () => {
    const save = vi.fn(async () => {});
    mounted.push(mount(InstanceThemeSettings, { target: document.body, props: { theme: null, onSave: save } }));
    flushSync();
    click("Load Afterdark palette");
    expect(save).not.toHaveBeenCalled();
    const select = document.querySelector("select")!;
    select.value = "light";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    expect(document.querySelector<HTMLInputElement>('input[aria-label="Light Accent"]')!.value).toBe(afterdarkTheme.light!.accent);
    click("Save server colors");
    await vi.waitFor(() => expect(document.querySelector('[role="status"]')?.textContent).toBe("Server colors saved."));
    expect(save).toHaveBeenCalledWith(afterdarkTheme);
  });

  it("only confirms a matching canonical palette or explicit removal", () => {
    const confirms = confirmsManage({ theme: { dark: { text: "#ABCDEF", accent: "#123456" } } })!;
    expect(confirms(parseServerEvent('{"type":"theme","theme":{"dark":{"accent":"#123456","text":"#abcdef"}}}')!)).toBe(true);
    expect(confirms(parseServerEvent('{"type":"theme","theme":null}')!)).toBe(false);
    expect(confirms(parseServerEvent('{"type":"theme","theme":{"dark":{"text":"#abcdef"}}}')!)).toBe(false);
    expect(confirms(parseServerEvent('{"type":"theme","theme":{"dark":{"text":"url(x)"}}}')!)).toBe(false);
    const removed = confirmsManage({ theme: null })!;
    expect(removed(parseServerEvent('{"type":"theme","theme":null}')!)).toBe(true);
    expect(removed(parseServerEvent('{"type":"theme"}')!)).toBe(false);
    expect(removed(parseServerEvent('{"type":"ready","channels":[],"theme":null}')!)).toBe(true);
    expect(confirms(parseServerEvent('{"type":"ready","channels":[],"theme":{"dark":{"accent":"#123456","text":"#abcdef"}}}')!)).toBe(true);
  });
});
