import { DEFAULT_PALETTES, parseInstanceTheme, THEME_TOKENS, themeContrastErrors, type InstanceTheme, type ThemeMode } from "./instanceTheme";

// only active views claim ownership. releasing a stale view cannot erase a newer one.
export function createInstanceTheme() {
  const claims: { palette: InstanceTheme | null }[] = [];
  let enabled = true;
  let mode: ThemeMode = "dark";
  const apply = () => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const palette = enabled ? claims.at(-1)?.palette?.[mode] : undefined;
    // clear the entire allowlist so sparse palettes and mode changes cannot leak values.
    for (const token of THEME_TOKENS) {
      root.style.removeProperty(`--${token}`);
      const value = palette?.[token];
      if (value !== undefined) root.style.setProperty(`--${token}`, value);
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", palette?.["bg-rail"] ?? DEFAULT_PALETTES[mode]["bg-rail"]);
  };
  return {
    claim(value: InstanceTheme | null | undefined) {
      const parsed = parseInstanceTheme(value);
      const entry = { palette: parsed && themeContrastErrors(parsed).length === 0 ? parsed : null };
      claims.push(entry);
      apply();
      return () => {
        const index = claims.indexOf(entry);
        if (index === -1) return;
        claims.splice(index, 1);
        apply();
      };
    },
    setEnabled(value: boolean) { enabled = value; apply(); },
    setMode(value: ThemeMode) { mode = value; apply(); },
  };
}

export const instanceTheme = createInstanceTheme();
