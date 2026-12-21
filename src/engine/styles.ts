import { clamp01, easeOutBack, easeOutCubic, roundRect, setFont, textWidth, wordIcon, type DrawEnv } from "./draw";
import type { Line } from "../lyrics/types";

export interface StyleDef {
  id: string;
  name: string;
  desc: string;
  family: "Kinetic type" | "Motion scenes" | "Native design";
  draw(env: DrawEnv): void;
  reset(): void;
}

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const UI = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/** Main lyric font size for the current viewport. */
const basePx = (env: DrawEnv) => Math.min(env.w * 0.058, env.h * 0.1) * env.scale;
const midPx = (env: DrawEnv) => Math.min(env.w * 0.045, env.h * 0.075) * env.scale;

function hash01(a: number, b: number): number {
  let x = (a * 374761393 + b * 668265263) ^ 0x5bf03635;
  x = (x ^ (x >>> 13)) * 1274126177;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967295;
}

function hexAlpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(255,255,255,${a})`;
  const v = parseInt(m[1], 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
}

function lineIdxOf(env: DrawEnv): number {
  return env.view.lineIdx;
}
function wordIdxOf(env: DrawEnv, line: Line): number {
  if (env.view.line !== line) {
    let idx = 0;
    for (let i = 0; i < line.words.length; i++) if (line.words[i].start <= env.t) idx = i;
    return idx;
  }
  return Math.max(0, env.view.wordIdx);
}

// ---------------------------------------------------------------- Kinetic: Visual

const visual: StyleDef = {
  id: "visual",
  name: "Visual",
  desc: "A centred stack of the line — each word lights up as it lands.",
  family: "Kinetic type",
  reset() {},
  draw(env) {
    const { ctx, w, h, colors, font } = env;
    const line = env.view.line;
    if (!line) return;
    const base = basePx(env);
    const n = line.words.length;
    const cx = w / 2;
    // Keep the whole stack inside the safe area (below top bar, above transport).
    const safeTop = 104;
    const safeBottom = h - 176;
    const rowH = Math.min(base * 1.26, (safeBottom - safeTop) / Math.max(1, n));
    const total = n * rowH;
    const top = safeTop + (safeBottom - safeTop - total) / 2 + rowH / 2;
    const wordIdx = wordIdxOf(env, line);

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < n; i++) {
      const word = line.words[i];
      const lit = word.start <= env.t;
      const isCur = i === wordIdx;
      const appear = easeOutCubic((env.lineAge - i * 0.045) / 0.28);
      if (appear <= 0) continue;
      const age = env.t - word.start;
      const pop = isCur && age < 0.4 ? 1 + 0.2 * (1 - easeOutBack(age / 0.4)) : 1;
      const pulse = isCur ? 1 + env.level * 0.05 : 1;
      const size = base * (isCur ? 1.12 : 0.92) * pop * pulse;
      const y = top + i * rowH + (1 - appear) * 16;
      const text = word.text;
      const tw = textWidth(ctx, text, font, size, 700);
      const icon = wordIcon(text);
      const iconSize = size * 0.9;

      ctx.globalAlpha = appear * (lit ? (isCur ? 1 : 0.92) : 0.3);
      ctx.fillStyle = isCur ? colors.highlight : lit ? colors.text : colors.secondary;
      setFont(ctx, font, size, 700);
      if (icon) {
        ctx.textAlign = "left";
        ctx.font = `${Math.round(iconSize)}px ${UI}`;
        ctx.fillText(icon, cx - tw / 2 - iconSize * 1.2, y + iconSize * 0.05);
        ctx.textAlign = "center";
        setFont(ctx, font, size, 700);
      }
      ctx.fillText(text, cx + (icon ? iconSize * 0.4 : 0), y);
    }
    ctx.restore();
  },
};

// ---------------------------------------------------------------- Kinetic: Fisheye

const fisheye: StyleDef = {
  id: "fisheye",
  name: "Fisheye",
  desc: "Three words through a lens — before, now and after.",
  family: "Kinetic type",
  reset() {},
  draw(env) {
    const { ctx, w, h, colors, font } = env;
    const line = env.view.line;
    if (!line) return;
    const base = basePx(env);
    const idx = wordIdxOf(env, line);
    const words = line.words;

    const trio: Array<{ text: string; cur: boolean }> = [];
    const prevT = idx >= 1 ? words[idx - 1].text : env.view.prev?.words[env.view.prev.words.length - 1]?.text;
    if (prevT) trio.push({ text: prevT, cur: false });
    trio.push({ text: words[Math.max(0, idx)].text, cur: true });
    const nextT = idx + 1 < words.length ? words[idx + 1].text : env.view.next?.words[0]?.text;
    if (nextT) trio.push({ text: nextT, cur: false });

    const cx = w / 2;
    const cy = h / 2;
    const gap = base * 1.02;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, base * 3.2);
    g.addColorStop(0, hexAlpha(colors.accent, 0.1));
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - base * 3.4, cy - base * 3.4, base * 6.8, base * 6.8);

    const slots = trio.length;
    trio.forEach((item, slot) => {
      const isCur = item.cur;
      const size = base * (isCur ? 1.42 : 0.66);
      const y = cy + (slot - (slots - 1) / 2) * gap;
      const age = isCur ? Math.max(0, env.t - words[Math.max(0, idx)].start) : 1;
      const pop = isCur && age < 0.4 ? 1 + 0.16 * (1 - easeOutBack(age / 0.4)) : 1;
      const s = size * pop;
      ctx.globalAlpha = isCur ? 1 : 0.42;
      ctx.fillStyle = isCur ? colors.highlight : colors.text;
      setFont(ctx, font, s, isCur ? 700 : 600);
      ctx.save();
      ctx.translate(cx, y);
      ctx.scale(isCur ? 1.07 : 0.95, isCur ? 0.97 : 1);
      ctx.fillText(item.text, 0, 0);
      ctx.restore();
    });
    ctx.restore();
  },
};

// ---------------------------------------------------------------- Kinetic: Ship

// Ship is drawn with a cumulative layout: every gap and glyph uses the same
// per-word scale, so words can never collide while receding into depth.

const ship: StyleDef = {
  id: "ship",
  name: "Ship",
  desc: "Words land one by one on a wall that drifts in 3D.",
  family: "Kinetic type",
  reset() {},
  draw(env) {
    const { ctx, w, h, colors, font, dt } = env;
    const line = env.view.line;
    if (!line) return;
    const base = basePx(env);
    const cx = w / 2;
    const cy = h / 2;
    const idx = wordIdxOf(env, line);
    const maxRowW = w * 0.72;

    type Placed = { text: string; x: number; y: number; w: number; i: number };
    const placed: Placed[] = [];
    let rowWords: Placed[] = [];
    let rowW = 0;
    const spaceW = textWidth(ctx, " ", font, base, 650);
    const rowH = base * 1.35;
    let row = 0;
    const estRows = Math.max(1, Math.ceil(line.words.length / 4));
    const flushRow = () => {
      const y = (row - (estRows - 1) / 2) * rowH;
      let x = -rowW / 2;
      for (const pw of rowWords) {
        pw.x = x;
        pw.y = y;
        x += pw.w + spaceW;
      }
      placed.push(...rowWords);
      rowWords = [];
      rowW = 0;
    };
    line.words.forEach((word, i) => {
      const tw = textWidth(ctx, word.text, font, base, 650);
      if (rowW > 0 && rowW + spaceW + tw > maxRowW) {
        flushRow();
        row++;
      }
      rowWords.push({ text: word.text, x: 0, y: 0, w: tw, i });
      rowW += (rowWords.length > 1 ? spaceW : 0) + tw;
    });
    if (rowWords.length) flushRow();

    // Scale shrinks with index-distance from the current word; positions are
    // laid out sequentially with matching scaled gaps → zero overlap.
    const ci = Math.max(0, placed.findIndex((p) => p.i === idx));
    const sOf = (d: number) => 700 / (700 + d * base * 1.05);
    const sList = placed.map((p) => sOf(Math.abs(p.i - idx)));
    const centers = new Array<number>(placed.length).fill(0);
    centers[ci] = 0;
    let edge = (placed[ci]?.w ?? 0) * sList[ci] / 2;
    for (let j = ci + 1; j < placed.length; j++) {
      const gap = spaceW * sList[j - 1];
      centers[j] = edge + gap + (placed[j].w * sList[j]) / 2;
      edge = centers[j] + (placed[j].w * sList[j]) / 2;
    }
    let ledge = -((placed[ci]?.w ?? 0) * sList[ci]) / 2;
    for (let j = ci - 1; j >= 0; j--) {
      const gap = spaceW * sList[j + 1];
      centers[j] = ledge - gap - (placed[j].w * sList[j]) / 2;
      ledge = centers[j] - (placed[j].w * sList[j]) / 2;
    }
    void dt;

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const bob = Math.sin(env.elapsed * 0.6) * 5;
    for (let j = 0; j < placed.length; j++) {
      const p = placed[j];
      const word = line.words[p.i];
      if (word.start > env.t) continue; // lands when sung
      const land = easeOutCubic((env.t - word.start) / 0.5);
      const z = (1 - land) * 700;
      const s = sList[j] * (700 / (700 + z));
      // centers already contain the per-word perspective scale — never re-scale.
      const sx = cx + centers[j];
      const sy = cy + p.y * sList[j] + (1 - land) * 26 + bob * s;
      const isCur = p.i === idx;
      const size = base * s * (isCur ? 1.12 : 1);
      ctx.globalAlpha = (isCur ? 1 : 0.62) * (0.35 + 0.65 * land);
      ctx.fillStyle = isCur ? colors.highlight : colors.text;
      if (isCur) {
        ctx.shadowColor = colors.accent;
        ctx.shadowBlur = 16;
      }
      setFont(ctx, font, size, isCur ? 700 : 620);
      ctx.fillText(p.text, sx, sy);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  },
};

// ---------------------------------------------------------------- Motion: Codestyle

const codestyle: StyleDef = {
  id: "codestyle",
  name: "Codestyle",
  desc: "Your lyric as a line of code, typed under a blinking cursor.",
  family: "Motion scenes",
  reset() {},
  draw(env) {
    const { ctx, w, h, colors, elapsed } = env;
    const line = env.view.line;
    if (!line) return;
    const lineIdx = lineIdxOf(env);
    const size = midPx(env) * 0.92;
    const lineH = size * 1.9;
    const cx = w / 2;
    const cy = h / 2;
    const idx = wordIdxOf(env, line);
    const all = env.lyrics.lines;

    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    // previous lines, fully typed, dim
    for (let k = Math.max(0, lineIdx - 4); k < lineIdx; k++) {
      const l = all[k];
      if (!l) continue;
      const y = cy - (lineIdx - k) * lineH - lineH * 0.2;
      if (y < size) continue;
      const prefix = `const l${k + 1} = "`;
      const full = `${prefix}${l.text}"`;
      const fw = textWidth(ctx, full, MONO, size, 500);
      const x = cx - fw / 2;
      ctx.globalAlpha = 0.3;
      setFont(ctx, MONO, size, 500);
      ctx.fillStyle = colors.accent;
      ctx.fillText("const", x, y);
      const kwW = textWidth(ctx, "const", MONO, size, 500);
      ctx.fillStyle = colors.secondary;
      const mid = ` l${k + 1} = "`;
      ctx.fillText(mid, x + kwW, y);
      ctx.fillStyle = colors.text;
      ctx.fillText(`${l.text}"`, x + kwW + textWidth(ctx, mid, MONO, size, 500), y);
    }

    // current line: typed word by word, red block cursor
    const y = cy;
    const prefix = `const l${lineIdx + 1} = "`;
    const full = `${prefix}${line.text}"`;
    const fw = textWidth(ctx, full, MONO, size, 500);
    let x = cx - fw / 2;

    setFont(ctx, MONO, size, 500);
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.accent;
    ctx.fillText("const", x, y);
    x += textWidth(ctx, "const", MONO, size, 500);
    ctx.fillStyle = colors.secondary;
    const mid = ` l${lineIdx + 1} = "`;
    ctx.fillText(mid, x, y);
    x += textWidth(ctx, mid, MONO, size, 500);

    let cursorX = x;
    const spaceW = textWidth(ctx, " ", MONO, size, 500);
    for (let i = 0; i <= idx && i < line.words.length; i++) {
      const word = line.words[i];
      const isCur = i === idx;
      let text = word.text;
      if (isCur) {
        const chars = Math.max(0, Math.round(word.text.length * env.wordProgress));
        text = word.text.slice(0, chars);
        if (!text) break;
      }
      const tw = textWidth(ctx, text, MONO, size, 500);
      ctx.fillStyle = isCur ? colors.highlight : colors.text;
      ctx.globalAlpha = isCur ? 1 : 0.85;
      ctx.fillText(text, cursorX, y);
      cursorX += tw;
      if (!isCur && i < idx) {
        ctx.fillStyle = colors.secondary;
        ctx.globalAlpha = 0.7;
        ctx.fillText(" ", cursorX, y);
        cursorX += spaceW;
      }
    }

    // closing quote once the line is done
    if (idx >= line.words.length - 1 && env.wordProgress >= 1) {
      ctx.fillStyle = colors.secondary;
      ctx.globalAlpha = 0.8;
      ctx.fillText('"', cursorX, y);
      cursorX += textWidth(ctx, '"', MONO, size, 500);
    }

    // blinking red cursor
    if (Math.floor(elapsed * 2.6) % 2 === 0) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ff5f57";
      ctx.fillRect(cursorX + 2, y - size * 0.62, size * 0.5, size * 1.24);
    }
    ctx.restore();
  },
};

// ---------------------------------------------------------------- Motion: Branches

const branches: StyleDef = {
  id: "branches",
  name: "Branches",
  desc: "A path draws itself, and each word lights a node on it.",
  family: "Motion scenes",
  reset() {},
  draw(env) {
    const { ctx, w, h, colors, font } = env;
    const line = env.view.line;
    if (!line) return;
    const base = basePx(env) * 0.95;
    const x0 = w * 0.08;
    const x1 = w * 0.92;
    const cy = h / 2;
    const seed = lineIdxOf(env);
    const ptAt = (s: number): [number, number] => {
      const x = x0 + (x1 - x0) * s;
      const y = cy + Math.sin(s * Math.PI * 2 + seed) * h * 0.055 + Math.sin(s * Math.PI * 6 + seed * 1.7) * h * 0.018;
      return [x, y];
    };

    ctx.save();
    ctx.lineCap = "round";

    // the path draws itself with the line
    const p = clamp01(env.lineProgress);
    const segs = 56;
    ctx.beginPath();
    const [hx, hy] = ptAt(0);
    ctx.moveTo(hx, hy);
    for (let i = 1; i <= segs; i++) {
      const s = i / segs;
      if (s > p) break;
      const [x, y] = ptAt(s);
      ctx.lineTo(x, y);
    }
    const [ex, ey] = ptAt(p);
    ctx.lineTo(ex, ey);
    ctx.strokeStyle = hexAlpha(colors.accent, 0.55);
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // small branch off the start
    const [sx, sy] = ptAt(0.04);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx - w * 0.03, sy - h * 0.07, sx + w * 0.02, sy - h * 0.1);
    ctx.strokeStyle = hexAlpha(colors.secondary, 0.4);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx + w * 0.02, sy - h * 0.1, 3, 0, Math.PI * 2);
    ctx.fillStyle = hexAlpha(colors.secondary, 0.55);
    ctx.fill();

    // nodes, one per word
    const idx = wordIdxOf(env, line);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < line.words.length; i++) {
      const word = line.words[i];
      const s = clamp01((word.start - line.start) / Math.max(0.001, line.end - line.start)) * 0.96 + 0.02;
      const [nx, ny] = ptAt(s);
      const lit = word.start <= env.t;
      const isCur = i === idx;
      const appear = easeOutCubic((env.lineAge - i * 0.05) / 0.3);
      if (appear <= 0) continue;
      ctx.globalAlpha = appear;
      if (isCur) {
        const pulse = 1 + env.level * 0.35 + Math.sin(env.elapsed * 7) * 0.12;
        ctx.beginPath();
        ctx.arc(nx, ny, 7 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(colors.highlight, 0.25);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(nx, ny, isCur ? 5.5 : 4.2, 0, Math.PI * 2);
      if (lit) {
        ctx.fillStyle = isCur ? colors.highlight : colors.accent;
        ctx.fill();
      } else {
        ctx.strokeStyle = hexAlpha(colors.secondary, 0.55);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      const age = env.t - word.start;
      if (lit && age >= 0 && age < 2.2) {
        const alpha = age < 0.5 ? 1 : 1 - ((age - 0.5) / 1.7) * 0.75;
        ctx.globalAlpha = appear * alpha;
        ctx.fillStyle = isCur ? colors.highlight : colors.text;
        const size = base * (isCur ? 1 : 0.8);
        setFont(ctx, font, size, isCur ? 700 : 600);
        ctx.fillText(word.text, nx, ny - size * 1.45);
      }
    }
    ctx.restore();
  },
};

// ---------------------------------------------------------------- Motion: Constellation

interface Star {
  x: number;
  y: number;
}
let skyStars: Star[] | null = null;
const lineStarsCache = new Map<number, Star[]>();

function getLineStars(lineIdx: number, w: number, h: number): Star[] {
  const key = lineIdx * 100000 + Math.round(w / 50) * 100 + Math.round(h / 50);
  const hit = lineStarsCache.get(key);
  if (hit) return hit;
  const stars: Star[] = [];
  for (let i = 0; i < 16; i++) {
    stars.push({
      x: w * (0.1 + hash01(lineIdx + 1, i * 7 + 1) * 0.8),
      y: h * (0.16 + hash01(lineIdx + 1, i * 13 + 5) * 0.68),
    });
  }
  if (lineStarsCache.size > 40) lineStarsCache.clear();
  lineStarsCache.set(key, stars);
  return stars;
}

const constellation: StyleDef = {
  id: "constellation",
  name: "Constellation",
  desc: "The line drawn as a constellation, star by star.",
  family: "Motion scenes",
  reset() {
    skyStars = null;
    lineStarsCache.clear();
  },
  draw(env) {
    const { ctx, w, h, colors, font, elapsed } = env;
    const line = env.view.line;
    if (!line) return;
    const base = basePx(env) * 0.8;

    if (!skyStars) {
      skyStars = [];
      for (let i = 0; i < 130; i++) skyStars.push({ x: hash01(i, 3), y: hash01(i, 9) });
    }

    ctx.save();
    for (let i = 0; i < skyStars.length; i++) {
      const s = skyStars[i];
      const tw = 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(elapsed * (1 + (i % 5) * 0.37) + i));
      ctx.globalAlpha = tw;
      ctx.fillStyle = colors.text;
      ctx.fillRect(s.x * w, s.y * h, 1.6, 1.6);
    }

    const lineIdx = lineIdxOf(env);
    const pts = getLineStars(lineIdx, w, h);
    const idx = wordIdxOf(env, line);

    if (lineIdx > 0) {
      const prevPts = getLineStars(lineIdx - 1, w, h);
      ctx.globalAlpha = 0.14;
      ctx.strokeStyle = colors.secondary;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < Math.min(8, prevPts.length); i++) {
        const p = prevPts[i];
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < line.words.length && i < pts.length; i++) {
      if (line.words[i].start > env.t) break;
      const p = pts[i];
      if (!started) {
        ctx.moveTo(p.x, p.y);
        started = true;
      } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < line.words.length && i < pts.length; i++) {
      const word = line.words[i];
      const p = pts[i];
      const lit = word.start <= env.t;
      const isCur = i === idx;
      const appear = easeOutCubic((env.lineAge - i * 0.05) / 0.3);
      if (appear <= 0) continue;
      ctx.globalAlpha = appear * (lit ? 1 : 0.22);
      if (isCur) {
        const r = 11 + Math.sin(elapsed * 9) * 1.6 + env.level * 4;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.4);
        g.addColorStop(0, hexAlpha(colors.highlight, 0.85));
        g.addColorStop(0.35, hexAlpha(colors.highlight, 0.28));
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, isCur ? 5 : lit ? 3.4 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = isCur ? colors.highlight : lit ? colors.text : colors.secondary;
      ctx.fill();

      const age = env.t - word.start;
      if (lit && age < 1.6) {
        const alpha = isCur ? 1 : Math.max(0.3, 1 - age / 1.6);
        ctx.globalAlpha = appear * alpha;
        ctx.fillStyle = isCur ? colors.highlight : colors.text;
        const size = base * (isCur ? 1.05 : 0.8);
        setFont(ctx, font, size, isCur ? 700 : 600);
        const side = p.x > w * 0.72 ? -1 : 1;
        ctx.textAlign = side > 0 ? "left" : "right";
        ctx.fillText(word.text, p.x + side * (isCur ? 22 : 14), p.y - 14);
        ctx.textAlign = "center";
      }
    }
    ctx.restore();
  },
};

// ---------------------------------------------------------------- Motion: Web

const web: StyleDef = {
  id: "web",
  name: "Web",
  desc: "A web per line — every word gets its own strand.",
  family: "Motion scenes",
  reset() {},
  draw(env) {
    const { ctx, w, h, colors, font, elapsed } = env;
    const line = env.view.line;
    if (!line) return;
    const base = basePx(env) * 0.8;
    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.min(w, h) * 0.4;
    const lineIdx = lineIdxOf(env);
    const rot = elapsed * 0.05 + lineIdx * 0.4;
    const nodePos = (i: number): [number, number] => {
      const ring = (i % 4) + 1;
      const angleIdx = (i * 5 + lineIdx) % 12;
      const a = rot + (angleIdx / 12) * Math.PI * 2;
      const r = (ring / 4) * maxR;
      return [cx + Math.cos(a) * r * 1.22, cy + Math.sin(a) * r * 0.84];
    };

    ctx.save();
    ctx.strokeStyle = hexAlpha(colors.secondary, 0.22);
    ctx.lineWidth = 1.1;
    for (let ring = 1; ring <= 4; ring++) {
      const r = (ring / 4) * maxR;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.22, r * 0.84, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = hexAlpha(colors.secondary, 0.16);
    for (let a = 0; a < 12; a++) {
      const ang = rot + (a / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * maxR * 1.22, cy + Math.sin(ang) * maxR * 0.84);
      ctx.stroke();
    }

    const idx = wordIdxOf(env, line);
    ctx.strokeStyle = hexAlpha(colors.accent, 0.5);
    ctx.lineWidth = 1.6;
    for (let i = 0; i < line.words.length; i++) {
      if (line.words[i].start > env.t) break;
      const [nx, ny] = nodePos(i);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(nx, ny);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, 5 + env.level * 3, 0, Math.PI * 2);
    ctx.fillStyle = colors.accent;
    ctx.fill();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < line.words.length; i++) {
      const word = line.words[i];
      const [nx, ny] = nodePos(i);
      const lit = word.start <= env.t;
      const isCur = i === idx;
      const appear = easeOutCubic((env.lineAge - i * 0.05) / 0.3);
      if (appear <= 0) continue;
      ctx.globalAlpha = appear;
      if (isCur) {
        ctx.beginPath();
        ctx.arc(nx, ny, 12 + env.level * 5, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(colors.highlight, 0.22);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(nx, ny, isCur ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = lit ? (isCur ? colors.highlight : colors.accent) : hexAlpha(colors.secondary, 0.7);
      ctx.fill();

      const age = env.t - word.start;
      if (lit && age < 2.4) {
        ctx.globalAlpha = appear * (age < 0.5 ? 1 : 1 - ((age - 0.5) / 1.9) * 0.7);
        ctx.fillStyle = isCur ? colors.highlight : colors.text;
        const size = base * (isCur ? 1.05 : 0.82);
        setFont(ctx, font, size, isCur ? 700 : 600);
        ctx.fillText(word.text, cx + (nx - cx) * 1.35, cy + (ny - cy) * 1.35);
      }
    }
    ctx.restore();
  },
};

// ---------------------------------------------------------------- Native: Thread

type Row = Array<{ text: string; w: number; i: number }>;

function wrapWords(env: DrawEnv, line: Line, font: string, size: number, maxW: number): Row[] {
  const { ctx } = env;
  const rows: Row[] = [[]];
  let rowW = 0;
  const spaceW = textWidth(ctx, " ", font, size, 550);
  line.words.forEach((word, i) => {
    const tw = textWidth(ctx, word.text, font, size, 550);
    const cur = rows[rows.length - 1];
    if (cur.length && rowW + spaceW + tw > maxW) {
      rows.push([]);
      rowW = 0;
    }
    cur.push({ text: word.text, w: tw, i });
    rowW += (cur.length > 1 ? spaceW : 0) + tw;
  });
  return rows;
}

const thread: StyleDef = {
  id: "thread",
  name: "Thread",
  desc: "Lyrics as a text thread — one bubble per line.",
  family: "Native design",
  reset() {},
  draw(env) {
    const { ctx, w, h, colors } = env;
    const lineIdx = lineIdxOf(env);
    const line = env.view.line;
    if (!line) return;
    const font = UI;
    // Bubbles read like a phone screen: compact, never viewport-sized.
    const size = Math.max(12, Math.min(w * 0.023, h * 0.04)) * env.scale;
    const padX = size * 0.78;
    const padY = size * 0.55;
    const maxW = Math.min(w * 0.52, 520);
    const spaceW = textWidth(ctx, " ", font, size, 550);

    interface Bubble {
      line: Line;
      idx: number;
      x: number;
      y: number;
      bw: number;
      bh: number;
      rows: Row[];
      out: boolean;
      age: number;
    }
    const bubbles: Bubble[] = [];
    const from = Math.max(0, lineIdx - 4);
    const to = Math.min(env.lyrics.lines.length - 1, lineIdx + 1);
    for (let k = from; k <= to; k++) {
      const l = env.lyrics.lines[k];
      if (k > lineIdx && l.start > env.t) continue;
      const rows = wrapWords(env, l, font, size, maxW - padX * 2);
      const textWid = Math.max(...rows.map((r) => r.reduce((a, b) => a + b.w, 0) + Math.max(0, r.length - 1) * spaceW));
      const bw = textWid + padX * 2;
      const bh = rows.length * size * 1.42 + padY * 2;
      bubbles.push({ line: l, idx: k, x: 0, y: 0, bw, bh, rows, out: k % 2 === 0, age: env.t - l.start });
    }

    let y = h * 0.80; // clear the transport bar
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      y -= b.bh + 12;
      b.y = y;
      b.x = b.out ? w - b.bw - w * 0.06 : w * 0.06;
    }

    ctx.save();
    ctx.textBaseline = "middle";
    for (const b of bubbles) {
      const appear = easeOutCubic(b.age / 0.35);
      if (appear <= 0) continue;
      const isCurrent = b.idx === lineIdx;
      const slide = (1 - appear) * 18;
      const baseAlpha = appear * (isCurrent ? 1 : 0.72);

      ctx.save();
      ctx.globalAlpha = baseAlpha;
      const cxr = b.x + b.bw / 2;
      const cyr = b.y + b.bh / 2;
      ctx.translate(cxr, cyr + slide);
      if (isCurrent) ctx.scale(1.015, 1.015);
      ctx.translate(-cxr, -cyr);

      // bubble body + tail
      roundRect(ctx, b.x, b.y, b.bw, b.bh, Math.min(20, b.bh * 0.42));
      ctx.fillStyle = b.out ? colors.accent : "rgba(32,33,40,0.94)";
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = isCurrent ? 18 : 10;
      ctx.shadowOffsetY = 4;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      ctx.beginPath();
      if (b.out) {
        ctx.moveTo(b.x + b.bw - 18, b.y + b.bh - 4);
        ctx.lineTo(b.x + b.bw - 4, b.y + b.bh + 10);
        ctx.lineTo(b.x + b.bw - 32, b.y + b.bh - 4);
      } else {
        ctx.moveTo(b.x + 18, b.y + b.bh - 4);
        ctx.lineTo(b.x + 4, b.y + b.bh + 10);
        ctx.lineTo(b.x + 32, b.y + b.bh - 4);
      }
      ctx.closePath();
      ctx.fill();

      // words, lit progressively inside the current bubble
      ctx.textAlign = "left";
      const curWIdx = wordIdxOf(env, b.line);
      for (let r = 0; r < b.rows.length; r++) {
        const row = b.rows[r];
        const rowY = b.y + padY + size * 0.72 + r * size * 1.42;
        let x = b.x + padX;
        for (const cell of row) {
          const word = b.line.words[cell.i];
          let alpha = 1;
          let weight = 550;
          if (isCurrent) {
            if (cell.i === curWIdx) {
              alpha = 0.55 + 0.45 * env.wordProgress;
              weight = 650;
            } else {
              alpha = word.start <= env.t ? 1 : 0.45;
            }
          } else {
            alpha = 0.8;
          }
          ctx.globalAlpha = baseAlpha * alpha;
          ctx.fillStyle = "#ffffff";
          setFont(ctx, font, size, weight);
          ctx.fillText(cell.text, x, rowY);
          x += cell.w + spaceW;
        }
      }
      ctx.restore();
    }
    ctx.restore();
  },
};

// ---------------------------------------------------------------- Native: Money

const money: StyleDef = {
  id: "money",
  name: "Money",
  desc: "The song as a run of payments — one row per line.",
  family: "Native design",
  reset() {},
  draw(env) {
    const { ctx, w, h, colors } = env;
    const lineIdx = lineIdxOf(env);
    const line = env.view.line;
    if (!line) return;
    const font = UI;
    const size = midPx(env) * 0.9;
    const rowH = size * 1.55 + 18;
    const cx = w / 2;
    const cy = (104 + (h - 176)) / 2; // center of the safe area
    const cardW = Math.min(w * 0.7, 640);
    const from = Math.max(0, lineIdx - 3);
    const to = Math.min(env.lyrics.lines.length - 1, lineIdx + 3);

    ctx.save();
    ctx.textBaseline = "middle";
    for (let k = from; k <= to; k++) {
      const l = env.lyrics.lines[k];
      const isCur = k === lineIdx;
      const age = env.t - l.start;
      const appear = k <= lineIdx ? easeOutCubic(Math.min(1, Math.max(0, age) / 0.4)) : 0.55;
      if (appear <= 0) continue;
      const slot = k - lineIdx;
      const slide = k > lineIdx ? (1 - appear) * 30 : 0;
      const y = cy + slot * rowH + slide + (isCur ? (0.5 - env.lineProgress) * rowH * 0.35 : 0);
      const x = cx - cardW / 2;

      ctx.save();
      ctx.globalAlpha = appear * (isCur ? 1 : k < lineIdx ? 0.5 : 0.3);

      if (isCur) {
        roundRect(ctx, x, y - rowH * 0.44, cardW, rowH * 0.88, 16);
        ctx.fillStyle = "rgba(255,255,255,0.07)";
        ctx.shadowColor = "rgba(0,0,0,0.4)";
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 6;
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        roundRect(ctx, x + 10, y - rowH * 0.26, 4, rowH * 0.52, 2);
        ctx.fillStyle = colors.accent;
        ctx.fill();
      }

      // icon disc with a note
      ctx.beginPath();
      ctx.arc(x + 34, y, 13, 0, Math.PI * 2);
      ctx.fillStyle = isCur ? colors.accent : hexAlpha(colors.secondary, 0.5);
      ctx.fill();
      ctx.textAlign = "center";
      setFont(ctx, font, 14, 700);
      ctx.fillStyle = isCur ? "#0a0d16" : colors.text;
      ctx.fillText("♪", x + 34, y + 1);

      const amount = `$${(l.words.length * 1.75).toFixed(2)}`;
      const amountW = textWidth(ctx, amount, MONO, size * 0.9, 650);
      ctx.textAlign = "right";
      setFont(ctx, MONO, size * 0.9, 650);
      ctx.fillStyle = isCur ? colors.highlight : colors.secondary;
      ctx.fillText(amount, x + cardW - 18, y);

      ctx.textAlign = "left";
      const spaceW = textWidth(ctx, " ", font, size, 550);
      const textLimit = x + cardW - 30 - amountW - 20;
      let tx = x + 60;
      const wordIdx = wordIdxOf(env, l);
      for (let i = 0; i < l.words.length; i++) {
        const word = l.words[i];
        const weight = isCur && i === wordIdx ? 650 : 550;
        const tw = textWidth(ctx, word.text, font, size, weight);
        if (tx + tw > textLimit) break;
        if (isCur) {
          ctx.globalAlpha = appear * (word.start <= env.t ? 1 : 0.35);
        }
        ctx.fillStyle = isCur && i === wordIdx ? colors.highlight : colors.text;
        setFont(ctx, font, size, weight);
        ctx.textAlign = "left";
        ctx.fillText(word.text, tx, y);
        tx += tw + spaceW;
      }
      ctx.restore();
    }
    ctx.restore();
  },
};

// ---------------------------------------------------------------- registry

export const STYLES: StyleDef[] = [visual, fisheye, ship, codestyle, branches, constellation, web, thread, money];

export function getStyle(id: string): StyleDef {
  return STYLES.find((s) => s.id === id) ?? STYLES[0];
}
