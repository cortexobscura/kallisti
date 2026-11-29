// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { afterdarkTheme, compositeColor, DEFAULT_PALETTES, parseInstanceTheme, THEME_TOKENS, themeContrastErrors, type InstanceTheme } from "../src/lib/instanceTheme";
import { createInstanceTheme } from "../src/lib/instanceTheme.svelte";

describe("instance palettes", () => {
  it("pins fallback colors to the actual stylesheet", () => {
    const css = readFileSync("src/app.css", "utf8");
    const values = (text: string) => Object.fromEntries([...text.matchAll(/--([a-z-]+):\s*(#[a-f0-9]{6})/gi)].map((m) => [m[1], m[2]]));
    const dark = values(css.match(/:root\s*\{([^}]+)\}/)![1]!);
    const light = { ...dark, ...values(css.match(/:root\[data-theme="light"\]\s*\{([^}]+)\}/)![1]!) };
    expect(DEFAULT_PALETTES.dark).toEqual(dark);
    expect(DEFAULT_PALETTES.light).toEqual(light);
  });

  it("normalizes colors and keeps missing, removal and configured distinct", () => {
    expect(parseInstanceTheme(undefined)).toBeUndefined();
    expect(parseInstanceTheme(null)).toBeNull();
    expect(parseInstanceTheme({})).toEqual({});
    expect(parseInstanceTheme({ dark: { accent: "#ABCDEF" } })).toEqual({ dark: { accent: "#abcdef" } });
  });

  it.each([
    { dark: { accent: "url(https://example.com)" } }, { dark: { accent: "var(--text)" } },
    { dark: { accent: "#fff" } }, { dark: { accent: "#ffffffff" } }, { dark: { accent: "red" } },
    { dark: { accent: "#123456; color:red" } }, { dark: { accent: "</style><script>" } },
    { dark: { accent: "#123456", "safe-top": "#123456" } }, { dark: { danger: "#123456" } },
    { dark: { accent: null } }, { dark: null }, { dark: [] }, { light: { accent: 123 } },
    { other: {} }, [], "#123456", JSON.parse('{"dark":{"__proto__":"#ffffff"}}'),
  ])("rejects the entire malformed palette: %j", (value) => {
    expect(parseInstanceTheme(value)).toBeUndefined();
  });

  it("validates both modes against merged defaults", () => {
    expect(themeContrastErrors({})).toEqual([]);
    expect(themeContrastErrors(afterdarkTheme)).toEqual([]);
    expect(themeContrastErrors({ dark: { text: DEFAULT_PALETTES.dark["bg-main"] } }).length).toBeGreaterThan(0);
    expect(themeContrastErrors({ light: { "bg-main": "#000000" } }).length).toBeGreaterThan(0);
  });
});

describe("active view theme ownership", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("style");
    document.head.innerHTML = '<meta name="theme-color" content="#222226">';
  });
  const color = (token: string) => document.documentElement.style.getPropertyValue(`--${token}`);
  const meta = () => document.querySelector('meta[name="theme-color"]')?.getAttribute("content");

  it("restores home after a remote view releases and ignores a repeated stale cleanup", () => {
    const manager = createInstanceTheme();
    const home = manager.claim(afterdarkTheme);
    const remote = manager.claim(null);
    expect(color("accent")).toBe("");
    remote();
    expect(color("accent")).toBe(afterdarkTheme.dark!.accent);
    remote();
    expect(color("accent")).toBe(afterdarkTheme.dark!.accent);
    home();
    expect(color("accent")).toBe("");
  });

  it("does not let an old cleanup erase a newer owner's palette", () => {
    const manager = createInstanceTheme();
    const old = manager.claim(null);
    manager.claim(afterdarkTheme);
    old();
    expect(color("accent")).toBe(afterdarkTheme.dark!.accent);
  });

  it("clears all tokens for older servers, removed and malformed palettes", () => {
    for (const value of [undefined, null, { dark: { accent: "url(evil)" } } as InstanceTheme, { dark: { text: "#1b1626", "bg-main": "#1b1626" } }]) {
      const manager = createInstanceTheme();
      manager.claim(afterdarkTheme);
      manager.claim(value);
      for (const token of THEME_TOKENS) expect(color(token)).toBe("");
    }
  });

  it("isolates shared tokens by mode and restores them on dark/system changes", () => {
    const manager = createInstanceTheme();
    manager.claim({ dark: afterdarkTheme.dark });
    expect(color("badge")).toBe(afterdarkTheme.dark!.badge);
    manager.setMode("light");
    for (const token of THEME_TOKENS) expect(color(token)).toBe("");
    expect(meta()).toBe(DEFAULT_PALETTES.light["bg-rail"]);
    manager.setMode("dark");
    expect(color("badge")).toBe(afterdarkTheme.dark!.badge);
  });

  it("updates the address-bar color on claim, mode, opt-out, reset and release", () => {
    const manager = createInstanceTheme();
    const release = manager.claim(afterdarkTheme);
    expect(meta()).toBe(afterdarkTheme.dark!["bg-rail"]);
    manager.setMode("light");
    expect(meta()).toBe(afterdarkTheme.light!["bg-rail"]);
    manager.setEnabled(false);
    expect(meta()).toBe(DEFAULT_PALETTES.light["bg-rail"]);
    expect(color("accent")).toBe("");
    manager.setEnabled(true);
    expect(meta()).toBe(afterdarkTheme.light!["bg-rail"]);
    release();
    expect(meta()).toBe(DEFAULT_PALETTES.light["bg-rail"]);
  });

  it("owns a validated copy instead of trusting subsequent mutation", () => {
    const manager = createInstanceTheme();
    const theme = structuredClone(afterdarkTheme);
    manager.claim(theme);
    theme.dark!.accent = "url(evil)";
    manager.setMode("dark");
    expect(color("accent")).toBe(afterdarkTheme.dark!.accent);
  });
});


describe("battle contrast regressions", () => {
  it.each([
    { light: { "text-on-accent": "#000000", "accent-strong": "#ffffff", badge: "#c85060" } },
    { dark: { highlight: "#ffffff" } },
    { light: { highlight: "#000000" } },
    { dark: { mention: "#ffffff" } },
  ])("rejects colors that hide real control/pill text: %j", (theme) => {
    expect(themeContrastErrors(theme).length).toBeGreaterThan(0);
  });
  it("composites encoded srgb channels like translucent css layers", () => {
    expect(compositeColor("#ffffff", "#000000", 0.22)).toBe("#383838");
    expect(compositeColor("#ffffff", "#000000", 0)).toBe("#000000");
    expect(compositeColor("#ffffff", "#000000", 1)).toBe("#ffffff");
  });
});
