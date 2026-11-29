import { contrast } from "./contrast";

// only color tokens belong to the instance; layout and status semantics stay local.
export const THEME_TOKENS = [
  "bg-rail", "bg-sidebar", "bg-main", "bg-input", "bg-hover", "bg-active", "bg-menu",
  "text", "text-strong", "text-muted", "text-faint", "link", "accent", "accent-strong",
  "border", "border-subtle", "text-on-accent", "badge", "highlight", "mention",
] as const;
export type ColorToken = typeof THEME_TOKENS[number];
export type ThemeMode = "dark" | "light";
export type Palette = Partial<Record<ColorToken, string>>;
export type InstanceTheme = { dark?: Palette; light?: Palette };
type Colors = Record<ColorToken | "online" | "idle" | "dnd" | "danger", string>;

// pinned to app.css by a test, including the shared tokens inherited in light mode.
const dark: Colors = {
  "bg-rail": "#222226", "bg-sidebar": "#27272c", "bg-main": "#2d2d33", "bg-input": "#35353b",
  "bg-hover": "#35353c", "bg-active": "#404047", "bg-menu": "#1f1f23",
  text: "#dfe0e3", "text-strong": "#ffffff", "text-muted": "#a3a4ab", "text-faint": "#9e9fa5",
  link: "#4ea4e8", accent: "#3eb1a3", "accent-strong": "#2d8177", online: "#3fa66b",
  idle: "#e0a63b", dnd: "#e5534b", danger: "#e98184", border: "#1d1d21", "border-subtle": "#3a3a41",
  "text-on-accent": "#ffffff", badge: "#c62f32", highlight: "#5865f2", mention: "#f0b232",
};
export const DEFAULT_PALETTES: Record<ThemeMode, Readonly<Colors>> = {
  dark: Object.freeze(dark),
  light: Object.freeze({ ...dark,
    "bg-rail": "#e3e5e8", "bg-sidebar": "#f2f3f5", "bg-main": "#ffffff", "bg-input": "#ebedef",
    "bg-hover": "#e8e9ec", "bg-active": "#d8dade", "bg-menu": "#ffffff",
    text: "#2e3035", "text-strong": "#060607", "text-muted": "#55575f", "text-faint": "#5f6169",
    link: "#0a64bf", accent: "#1d7268", "accent-strong": "#1d7268", online: "#2c8653",
    idle: "#c98a12", dnd: "#d83c3e", danger: "#b8283f", border: "#d0d2d6", "border-subtle": "#d8dade",
  }),
};

const object = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

// undefined means absent or malformed, null is an explicit reset. never partially accept input.
export function parseInstanceTheme(value: unknown): InstanceTheme | null | undefined {
  if (value === null) return null;
  if (!object(value) || Object.keys(value).some((key) => key !== "dark" && key !== "light")) return undefined;
  const theme: InstanceTheme = {};
  for (const mode of ["dark", "light"] as const) {
    if (!Object.hasOwn(value, mode)) continue;
    const input = value[mode];
    if (!object(input) || Object.keys(input).length > THEME_TOKENS.length) return undefined;
    const palette: Palette = {};
    for (const [token, color] of Object.entries(input)) {
      if (!(THEME_TOKENS as readonly string[]).includes(token) || typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return undefined;
      palette[token as ColorToken] = color.toLowerCase();
    }
    theme[mode] = palette;
  }
  return theme;
}

const TEXT_PAIRS: readonly (readonly [keyof Colors, keyof Colors])[] = [
  ["text", "bg-main"], ["text-muted", "bg-main"], ["text-muted", "bg-sidebar"],
  ["text-faint", "bg-main"], ["text-faint", "bg-input"], ["accent", "bg-input"],
  ["accent", "bg-main"], ["link", "bg-main"], ["danger", "bg-input"], ["text", "bg-menu"],
  ["text-muted", "bg-rail"], ["text-strong", "bg-active"],
  ["text-on-accent", "accent-strong"], ["text-on-accent", "badge"],
];

// css srgb mixing with transparent leaves the color unchanged and scales alpha.
// compositing that layer over an opaque surface mixes the encoded srgb channels.
export function compositeColor(foreground: string, background: string, alpha: number): string {
  return "#" + [1, 3, 5].map((offset) => Math.round(
    parseInt(foreground.slice(offset, offset + 2), 16) * alpha +
    parseInt(background.slice(offset, offset + 2), 16) * (1 - alpha),
  ).toString(16).padStart(2, "0")).join("");
}

export function themeContrastErrors(theme: InstanceTheme): string[] {
  const errors: string[] = [];
  for (const mode of ["dark", "light"] as const) {
    const base = DEFAULT_PALETTES[mode];
    const colors = { ...base, ...theme[mode] };
    const check = (fg: keyof Colors, bg: keyof Colors, minimum: number) => {
      const ratio = contrast(colors[fg], colors[bg]);
      if (ratio + 1e-9 < minimum) errors.push(`${mode}: ${fg} / ${bg} (${ratio.toFixed(2)}:1; minimum ${minimum.toFixed(2)}:1)`);
    };
    for (const [fg, bg] of TEXT_PAIRS) check(fg, bg, 4.5);
    for (const bg of ["danger", "accent"] as const) {
      check("text-on-accent", bg, Math.min(4.5, contrast(base["text-on-accent"], base[bg])));
    }
    // ordinary chat pills and tinted rows, including pills nested in tinted rows.
    const rowTints = [null, ["highlight", 0.2], ["mention", 0.1]] as const;
    for (const row of rowTints) {
      const surface = (p: Readonly<Colors>) => row ? compositeColor(p[row[0]], p["bg-main"], row[1]) : p["bg-main"];
      const checkTint = (fg: keyof Colors, tint: "highlight" | "mention" | null, alpha: number) => {
        const background = (p: Readonly<Colors>) => tint ? compositeColor(p[tint], surface(p), alpha) : surface(p);
        const minimum = Math.min(4.5, contrast(base[fg], background(base)));
        const ratio = contrast(colors[fg], background(colors));
        if (ratio + 1e-9 < minimum) errors.push(`${mode}: ${fg} / ${tint ?? row?.[0] ?? "background"} tint (${ratio.toFixed(2)}:1; minimum ${minimum.toFixed(2)}:1)`);
      };
      checkTint("link", "highlight", 0.22);
      checkTint("text", "mention", 0.25);
      for (const fg of ["text", "text-muted", "link"] as const) checkTint(fg, null, 0);
    }
    for (const bg of ["bg-main", "bg-menu"] as const) {
      const minimum = Math.min(4.5, contrast(base.text, compositeColor(base.highlight, base[bg], 0.3)));
      const ratio = contrast(colors.text, compositeColor(colors.highlight, colors[bg], 0.3));
      if (ratio + 1e-9 < minimum) errors.push(`${mode}: text / highlight tint (${ratio.toFixed(2)}:1; minimum ${minimum.toFixed(2)}:1)`);
    }
    // secondary text on selected/hovered surfaces must not become less legible.
    for (const fg of ["text", "text-strong", "text-muted", "text-faint"] as const) {
      for (const bg of ["bg-main", "bg-sidebar", "bg-rail", "bg-menu", "bg-input", "bg-hover", "bg-active"] as const) {
        check(fg, bg, Math.min(4.5, contrast(base[fg], base[bg])));
      }
    }
    for (const fg of ["accent", "badge", "online", "idle", "dnd"] as const) {
      for (const bg of ["bg-main", "bg-sidebar", "bg-rail"] as const) {
        // some upstream status/badge pairs are below 3:1 already. do not worsen them.
        check(fg, bg, Math.min(3, contrast(base[fg], base[bg])));
      }
    }
  }
  return errors;
}

// inspired by afterdark's violet neon, charcoal background and pale lettering.
export const afterdarkTheme: InstanceTheme = {
  dark: {
    "bg-rail": "#0d0b14", "bg-sidebar": "#15111f", "bg-main": "#1b1626", "bg-input": "#241d30",
    "bg-hover": "#30243e", "bg-active": "#382845", "bg-menu": "#100d18",
    text: "#eee7f5", "text-strong": "#fcf8ff", "text-muted": "#c3b3d0", "text-faint": "#b5a2c4",
    link: "#d2a4ff", accent: "#ba86e2", "accent-strong": "#794298", border: "#30213e",
    "border-subtle": "#463252", "text-on-accent": "#ffffff", badge: "#a63eb5", highlight: "#b278e4", mention: "#d8a557",
  },
  light: {
    "bg-rail": "#eee9f5", "bg-sidebar": "#f8f4fc", "bg-main": "#ffffff", "bg-input": "#f1eaf7",
    "bg-hover": "#ede4f5", "bg-active": "#e4d8ef", "bg-menu": "#fffaff",
    text: "#2c2036", "text-strong": "#1c1226", "text-muted": "#66516f", "text-faint": "#6b5575",
    link: "#73369b", accent: "#74408d", "accent-strong": "#74408d", border: "#d0bfdc",
    "border-subtle": "#e0d2e9", "text-on-accent": "#ffffff", badge: "#a12f78", highlight: "#74408d", mention: "#895a10",
  },
};
