import type { Lyrics } from "../lyrics/types";
import type { BgMode, Colors } from "../store";
import type { View } from "./view";

export interface DrawEnv {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  t: number; // song time (offset applied)
  dt: number;
  elapsed: number; // seconds since stage start
  colors: Colors;
  bg: [string, string];
  bgMode: BgMode;
  font: string; // canvas font family stack
  scale: number; // size percent / 100
  level: number; // audio rms 0..1
  /** Current lyric view for this frame. */
  view: View;
  /** Full lyric sheet (styles may read neighbouring lines). */
  lyrics: Lyrics;
  /** Progress through the active word, 0..1. */
  wordProgress: number;
  /** Progress through the active line, 0..1. */
  lineProgress: number;
  /** Seconds since the active line began (0 before it starts, Infinity when idle). */
  lineAge: number;
}

// ---------- measurement cache ----------

const measureCache = new Map<string, number>();

export function setFont(ctx: CanvasRenderingContext2D, family: string, px: number, weight = 600): void {
  ctx.font = `${weight} ${Math.round(px)}px ${family}`;
}

export function textWidth(ctx: CanvasRenderingContext2D, text: string, family: string, px: number, weight = 600): number {
  const key = `${weight}|${Math.round(px)}|${family}|${text}`;
  const hit = measureCache.get(key);
  if (hit !== undefined) return hit;
  setFont(ctx, family, px, weight);
  const w = ctx.measureText(text).width;
  if (measureCache.size > 900) measureCache.clear();
  measureCache.set(key, w);
  return w;
}

export function clearMeasureCache(): void {
  measureCache.clear();
}

// ---------- shapes ----------

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, rr);
    return;
  }
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export const easeOutCubic = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
export const easeOutBack = (x: number) => {
  const c = 1.70158;
  const p = Math.min(1, Math.max(0, x));
  return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
};
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

// ---------- background ----------

let grainPattern: CanvasPattern | null = null;

function ensureGrain(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (grainPattern) return grainPattern;
  try {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    if (!g) return null;
    const img = g.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 110 + Math.random() * 90;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 26;
    }
    g.putImageData(img, 0, 0);
    grainPattern = ctx.createPattern(c, "repeat");
    return grainPattern;
  } catch {
    return null;
  }
}

export interface BackgroundOptions {
  bg: [string, string];
  bgMode: BgMode;
  elapsed: number;
  colors: Colors;
}

/**
 * Paint the ambient background into `ctx` (a cacheable offscreen buffer —
 * the stage regenerates it only when the theme changes or the aurora drifts).
 */
export function paintBackground(ctx: CanvasRenderingContext2D, w: number, h: number, opts: BackgroundOptions): void {
  const { bg, bgMode, elapsed, colors } = opts;
  const grad = ctx.createLinearGradient(0, 0, w * 0.35, h);
  grad.addColorStop(0, bg[0]);
  grad.addColorStop(1, bg[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (bgMode === "aurora") {
    // Two slow drifting glows.
    const a = elapsed * 0.11;
    const blobs: Array<[number, number, number, string]> = [
      [w * (0.28 + 0.1 * Math.sin(a)), h * (0.3 + 0.08 * Math.cos(a * 0.8)), Math.max(w, h) * 0.45, colors.accent],
      [w * (0.75 + 0.08 * Math.cos(a * 0.7)), h * (0.7 + 0.09 * Math.sin(a * 0.9)), Math.max(w, h) * 0.5, colors.highlight],
    ];
    ctx.save();
    ctx.globalAlpha = 0.075;
    ctx.globalCompositeOperation = "lighter";
    for (const [x, y, r, color] of blobs) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  if (bgMode !== "void") {
    const pattern = ensureGrain(ctx);
    if (pattern) {
      ctx.save();
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
}

// ---------- word icons (Visual / Fisheye Visual) ----------

const ICONS: Record<string, string> = {
  i: "👁️", me: "🙋", you: "👉", we: "🙌",
  fire: "🔥", burn: "🔥", flame: "🔥", hot: "🔥",
  moon: "🌙", night: "🌃", dark: "🌑",
  sun: "☀️", day: "🌤️", morning: "🌅",
  star: "⭐", stars: "✨", shine: "✨", glow: "✨", shimmer: "✨",
  heart: "❤️", love: "💕", kiss: "💋",
  rain: "🌧️", storm: "⛈️", water: "💧", tears: "💧",
  sky: "☁️", cloud: "☁️", clouds: "☁️", wind: "💨",
  city: "🏙️", street: "🛣️", road: "🛣️", lane: "🛣️", drive: "🚗", car: "🚗",
  neon: "💡", light: "💡", lights: "💡", lamp: "💡",
  window: "🪟", door: "🚪", home: "🏠", house: "🏠",
  song: "🎵", songs: "🎵", music: "🎵", sing: "🎤", singer: "🎤", beat: "🥁",
  dance: "💃", move: "🕺",
  time: "⏳", hour: "⏰", clock: "⏰", minute: "⏳",
  gold: "🪙", coin: "🪙", money: "💵", dollar: "💵",
  dream: "💭", think: "🧠", mind: "🧠",
  name: "🏷️", word: "📝", words: "📝", letter: "✉️", message: "💬", talk: "💬", call: "📞", phone: "📱",
  roadtrip: "🛣️", travel: "✈️", fly: "✈️", airplane: "✈️",
  diamond: "💎", crystal: "💎", ice: "🧊", cold: "🥶", warm: "🔥",
  alive: "⚡", energy: "⚡", power: "⚡", electric: "⚡", lightning: "⚡",
  ocean: "🌊", wave: "🌊", sea: "🌊", river: "💦",
  flower: "🌸", rose: "🌹", garden: "🌷", leaf: "🍃", tree: "🌳", forest: "🌲",
  amber: "🧡", ember: "🧡", ember_s: "🧡",
  gold2: "🪙", city2: "🏙️",
  forever: "♾️", never: "🚫", yes: "✅", no: "❌", ok: "👌",
};

/** Emoji for a lyric word when one exists (Visual-family styles). */
export function wordIcon(word: string): string | null {
  const key = word.toLowerCase().replace(/[^\p{L}]/gu, "");
  return ICONS[key] ?? null;
}
