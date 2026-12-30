// @vitest-environment jsdom
import { flushSync, mount, unmount, type ComponentProps } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DisplayName from "../src/components/DisplayName.svelte";
import { flush, submit } from "./helpers/composer.svelte";

const mounted: ReturnType<typeof mount>[] = [];
afterEach(async () => { for (const c of mounted.splice(0)) await unmount(c); });
const render = (props: ComponentProps<typeof DisplayName>) => {
  mounted.push(mount(DisplayName, { target: document.body, props }));
  flushSync();
};
const text = (el: Element | null) => el!.textContent!.replace(/\s+/g, " ").trim();

describe("the display name field", () => {
  const field = () => document.querySelector<HTMLInputElement>(".display-name input")!;
  const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>(".display-name button")].find((b) => b.textContent === label);
  const type = (value: string) => { field().value = value; field().dispatchEvent(new Event("input", { bubbles: true })); flushSync(); };

  it("saves a new name once, trimmed", async () => {
    const onSave = vi.fn(async () => {});
    render({ handle: "mira", current: "", onSave });
    expect(button("Save")!.disabled).toBe(true);
    expect(button("Remove")).toBeUndefined();
    type("  Mira Quartz ");
    submit(".display-name");
    await flush();
    expect(onSave.mock.calls).toEqual([["Mira Quartz"]]);
  });

  it("shows why the server refused, and keeps what was typed", async () => {
    const onSave = vi.fn(async () => { throw new Error("this name is reserved"); });
    render({ handle: "mira", current: "Mira", onSave });
    type("admin");
    submit(".display-name");
    await vi.waitFor(() => { flushSync(); expect(text(document.querySelector(".display-name .buttons"))).toContain("this name is reserved"); });
    expect(field().value).toBe("admin");
    expect(button("Save")!.disabled).toBe(false);
  });

  it("removes the name", async () => {
    const onSave = vi.fn(async () => {});
    render({ handle: "mira", current: "Mira", onSave });
    button("Remove")!.click();
    await flush();
    expect(onSave.mock.calls).toEqual([[""]]);
  });
});
