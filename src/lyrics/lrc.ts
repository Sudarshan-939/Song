import { distributeWordTimes, type Line, type Lyrics, type SyncLevel, makeLine } from "./types";

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TAG = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
const META_TAG = /^\[(ti|ar|al|by|offset):(.*)\]$/i;

function toSeconds(min: string, sec: string, frac?: string): number {
  let ms = 0;
  if (frac) ms = frac.length === 3 ? parseInt(frac, 10) : parseInt(frac, 10) * 10;
  return parseInt(min, 10) * 60 + parseInt(sec, 10) + ms / 1000;
}

interface RawLine {
  start: number;
  text: string;
  words: Array<{ text: string; start: number; end: number }> | null;
}

/**
 * Parse LRC text. Handles standard `[mm:ss.xx]` tags (several per line),
 * enhanced word tags `<mm:ss.xx>` inside the line, `[offset:…]` and
 * `[ti:/ar:/al:]` metadata. Returns synced="none" when no timestamps exist.
 */
export function parseLrc(src: string): Lyrics {
  const raw: RawLine[] = [];
  let offset = 0;
  let title: string | undefined;
  let artist: string | undefined;
  let hasWordTimes = false;

  for (const line of src.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const meta = META_TAG.exec(trimmed);
    if (meta) {
      const key = meta[1].toLowerCase();
      const val = meta[2].trim();
      if (key === "offset") offset = (parseInt(val, 10) || 0) / 1000;
      else if (key === "ti") title = val;
      else if (key === "ar") artist = val;
      continue;
    }

    TIME_TAG.lastIndex = 0;
    const stamps: number[] = [];
    let text = trimmed;
    let m: RegExpExecArray | null;
    while ((m = TIME_TAG.exec(trimmed)) !== null) {
      stamps.push(toSeconds(m[1], m[2], m[3]));
      text = text.slice(0, m.index) + text.slice(m.index + m[0].length);
    }
    if (stamps.length === 0) continue;
    text = text.trim();

    // Enhanced LRC: word-level tags inside the text.
    WORD_TAG.lastIndex = 0;
    const tags: Array<{ idx: number; len: number; time: number }> = [];
    let wm: RegExpExecArray | null;
    while ((wm = WORD_TAG.exec(text)) !== null) {
      tags.push({ idx: wm.index, len: wm[0].length, time: toSeconds(wm[1], wm[2], wm[3]) });
    }

    for (const stamp of stamps) {
      if (tags.length > 0) {
        const words = extractWordTimed(text, tags);
        if (words.length > 0) {
          hasWordTimes = true;
          raw.push({ start: stamp, text: words.map((w) => w.text).join(" "), words });
          continue;
        }
      }
      raw.push({ start: stamp, text, words: null });
    }
  }

  raw.sort((a, b) => a.start - b.start);

  // Derive end times: the next line's start (or a sensible default for the last).
  const lines: Line[] = raw.map((r, i) => {
    const nextStart = i + 1 < raw.length ? raw[i + 1].start : r.start + 3.5;
    const end = Math.max(r.start + 0.4, Math.min(nextStart - 0.05, r.start + 6)) + offset;
    const start = r.start + offset;
    if (r.words && r.words.length > 0) {
      const words = r.words.map((w) => ({ ...w, start: w.start + offset, end: w.end + offset }));
      return { words, start: Math.min(start, words[0].start), end: Math.max(end, words[words.length - 1].end), text: r.text };
    }
    const parts = r.text.split(/\s+/).filter(Boolean);
    const dist = distributeWordTimes(parts, start, end);
    return {
      words: parts.map((w, j) => ({ text: w, start: dist[j][0], end: dist[j][1] })),
      start,
      end,
      text: r.text,
    };
  });

  const synced: SyncLevel = lines.length === 0 ? "none" : hasWordTimes ? "word" : "line";
  return { lines, synced, title, artist };
}

function extractWordTimed(
  text: string,
  tags: Array<{ idx: number; len: number; time: number }>,
): Array<{ text: string; start: number; end: number }> {
  const words: Array<{ text: string; start: number; end: number }> = [];
  for (let i = 0; i < tags.length; i++) {
    const s = tags[i];
    const from = s.idx + s.len;
    const to = i + 1 < tags.length ? tags[i + 1].idx : text.length;
    const w = text.slice(from, to).trim();
    if (!w) continue;
    const end = i + 1 < tags.length ? tags[i + 1].time : s.time + 0.6;
    words.push({ text: w, start: s.time, end: Math.max(end, s.time + 0.05) });
  }
  return words;
}

/** Plain text (no timestamps) → unsynced lyrics; lines kept in order. */
export function parsePlainLyrics(src: string): Lyrics {
  const lines = src
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((text) => makeLine(text, 0, 1));
  return { lines, synced: "none" };
}

/** Auto-detect: LRC if it carries time tags, otherwise plain text. */
export function parseAnyLyrics(src: string): Lyrics {
  TIME_TAG.lastIndex = 0;
  return TIME_TAG.test(src) ? parseLrc(src) : parsePlainLyrics(src);
}

/** Serialize lyrics back to enhanced LRC (used by the tap-authoring tool). */
export function toLrc(lyrics: Lyrics, meta?: { title?: string; artist?: string }): string {
  const out: string[] = [];
  if (meta?.title) out.push(`[ti:${meta.title}]`);
  if (meta?.artist) out.push(`[ar:${meta.artist}]`);
  for (const line of lyrics.lines) {
    const mm = Math.floor(line.start / 60);
    const ss = (line.start - mm * 60).toFixed(2).padStart(5, "0");
    out.push(`[${String(mm).padStart(2, "0")}:${ss}]${line.text}`);
  }
  return out.join("\n");
}
