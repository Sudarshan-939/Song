import { useSyncExternalStore } from "react";

export type SourceId = "local" | "spotify" | "amazon" | "spotify-embed";
export type PanelId =
  | "styles"
  | "playlist"
  | "status"
  | "spotify"
  | "amazon"
  | "size"
  | "font"
  | "timing"
  | "aesthetics"
  | null;
export type FontId = "system" | "rounded" | "serif" | "mono" | "display";
export type BgMode = "aurora" | "void" | "grain";
export type ThemeId = "midnight" | "ember" | "forest" | "ocean" | "mono" | "candy";

export interface Colors {
  text: string;
  highlight: string;
  secondary: string;
  accent: string;
}

export interface Settings {
  styleId: string;
  size: number; // percent, 60–160
  fontId: FontId;
  themeId: ThemeId;
  colors: Colors; // live colors (theme preset copies into here)
  bgMode: BgMode;
  offset: number; // lyric nudge, seconds
  showFps: boolean;
  volume: number;
}

/** The deferred beforeinstallprompt event, kept until the user installs. */
export interface InstallPromptEvent {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface UiState {
  source: SourceId;
  panel: PanelId;
  welcome: boolean;
  installModal: boolean;
  toast: string | null;
  deferredPrompt: InstallPromptEvent | null;
  linePicker: boolean;
}

export interface State extends Settings, UiState {}

export const THEMES: Record<ThemeId, { name: string; colors: Colors; bg: [string, string] }> = {
  midnight: { name: "Midnight", colors: { text: "#f2f5ff", highlight: "#8ab4ff", secondary: "#7d87a8", accent: "#3396ff" }, bg: ["#0a0d16", "#131a2e"] },
  ember: { name: "Ember", colors: { text: "#fff4ea", highlight: "#ffb35c", secondary: "#a08a7d", accent: "#ff7a3c" }, bg: ["#120c0a", "#241413"] },
  forest: { name: "Forest", colors: { text: "#effff5", highlight: "#7dffab", secondary: "#7f9d8d", accent: "#2fd97e" }, bg: ["#07120d", "#0f2318"] },
  ocean: { name: "Ocean", colors: { text: "#eefcff", highlight: "#7be7ff", secondary: "#7795a3", accent: "#2ec5ff" }, bg: ["#061018", "#0d2231"] },
  mono: { name: "Mono", colors: { text: "#f5f5f5", highlight: "#ffffff", secondary: "#8a8a8a", accent: "#e5e5e5" }, bg: ["#0b0b0b", "#161616"] },
  candy: { name: "Candy", colors: { text: "#fff3fa", highlight: "#ff9ad5", secondary: "#a58aa0", accent: "#ff5fb2" }, bg: ["#140a14", "#251028"] },
};

const FONTS: Record<FontId, { name: string; css: string; canvas: string }> = {
  system: {
    name: "System",
    css: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    canvas: "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  },
  rounded: {
    name: "Rounded",
    css: "'SF Pro Rounded', ui-rounded, 'Segoe UI Rounded', 'Varela Round', 'Nunito', system-ui, sans-serif",
    canvas: "ui-rounded, 'SF Pro Rounded', 'Varela Round', 'Nunito', system-ui, sans-serif",
  },
  serif: {
    name: "Serif",
    css: "'New York', ui-serif, Georgia, 'Times New Roman', serif",
    canvas: "ui-serif, 'New York', Georgia, 'Times New Roman', serif",
  },
  mono: {
    name: "Mono",
    css: "'SF Mono', ui-monospace, 'Cascadia Code', 'JetBrains Mono', Menlo, Consolas, monospace",
    canvas: "ui-monospace, 'SF Mono', 'Cascadia Code', 'JetBrains Mono', Menlo, Consolas, monospace",
  },
  display: {
    name: "Display",
    css: "Futura, 'Avenir Next', 'Century Gothic', 'Trebuchet MS', system-ui, sans-serif",
    canvas: "Futura, 'Avenir Next', 'Century Gothic', 'Trebuchet MS', system-ui, sans-serif",
  },
};

export const fontCss = (id: FontId) => FONTS[id].css;
export const fontCanvas = (id: FontId) => FONTS[id].canvas;
export const FONT_LIST = Object.entries(FONTS).map(([id, f]) => ({ id: id as FontId, name: f.name }));

const LS_SETTINGS = "verci.settings.v1";
const LS_WELCOMED = "verci.welcomed.v1";

/** localStorage that degrades to a no-op outside the browser (tests). */
const ls = {
  get(key: string): string | null {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      /* private mode etc. */
    }
  },
};

const defaults: State = {
  styleId: "visual",
  size: 100,
  fontId: "system",
  themeId: "midnight",
  colors: { ...THEMES.midnight.colors },
  bgMode: "aurora",
  offset: 0,
  showFps: true,
  volume: 0.85,
  source: "local",
  panel: null,
  welcome: !ls.get(LS_WELCOMED),
  installModal: false,
  toast: null,
  deferredPrompt: null,
  linePicker: false,
};

function loadSettings(): Partial<Settings> {
  try {
    const raw = ls.get(LS_SETTINGS);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return parsed;
  } catch {
    return {};
  }
}

let state: State = { ...defaults, ...loadSettings() };
const listeners = new Set<() => void>();

function persist(): void {
  const { styleId, size, fontId, themeId, colors, bgMode, offset, showFps, volume } = state;
  ls.set(LS_SETTINGS, JSON.stringify({ styleId, size, fontId, themeId, colors, bgMode, offset, showFps, volume }));
}

export const store = {
  get(): State {
    return state;
  },
  set(patch: Partial<State>): void {
    state = { ...state, ...patch };
    if (patch.welcome === false) ls.set(LS_WELCOMED, "1");
    const settingKeys: (keyof Settings)[] = ["styleId", "size", "fontId", "themeId", "colors", "bgMode", "offset", "showFps", "volume"];
    if (settingKeys.some((k) => k in patch)) persist();
    for (const l of listeners) l();
  },
  subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  toast(message: string): void {
    store.set({ toast: message });
    globalThis.setTimeout(() => {
      if (store.get().toast === message) store.set({ toast: null });
    }, 3200);
  },
};

export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(state),
    () => selector(state),
  );
}
