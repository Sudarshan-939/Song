/** One sung word with its time span, in seconds on the song timeline. */
export interface Word {
  text: string;
  start: number;
  end: number;
}

/** One lyric line: a run of words sharing a time span. */
export interface Line {
  words: Word[];
  start: number;
  end: number;
  text: string;
}

export type SyncLevel = "word" | "line" | "none";

export interface Lyrics {
  lines: Line[];
  /** How precise the timings are: per-word, per-line, or unsynced. */
  synced: SyncLevel;
  title?: string;
  artist?: string;
}

export const EMPTY_LYRICS: Lyrics = { lines: [], synced: "none" };

/** Index of the line active at time `t` (the last line whose start <= t), or -1. */
export function findLineIndex(lyrics: Lyrics, t: number): number {
  const lines = lyrics.lines;
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].start <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  // Between lines the previous line stays "active" through short pauses (< 0.9 s);
  // after a longer silence (or after the song's last line) nothing is active.
  if (ans >= 0 && t > lines[ans].end) {
    const nextStart = ans + 1 < lines.length ? lines[ans + 1].start : Number.POSITIVE_INFINITY;
    if (nextStart - t > 0.9) return -1;
  }
  return ans;
}

/** Index of the word active at time `t` within a line, or -1. */
export function findWordIndex(line: Line, t: number): number {
  const words = line.words;
  let lo = 0;
  let hi = words.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].start <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/** Progress through the active word, 0..1 (clamped). */
export function wordProgress(word: Word, t: number): number {
  const span = word.end - word.start;
  if (span <= 0) return t >= word.end ? 1 : 0;
  return Math.min(1, Math.max(0, (t - word.start) / span));
}

/** Build a line from plain text and explicit word timings. */
export function makeLine(text: string, start: number, end: number, wordTimes?: Array<[number, number]>): Line {
  const parts = text.split(/\s+/).filter(Boolean);
  const words: Word[] = [];
  if (wordTimes && wordTimes.length >= parts.length) {
    parts.forEach((w, i) => words.push({ text: w, start: wordTimes[i][0], end: wordTimes[i][1] }));
  } else {
    const dist = distributeWordTimes(parts, start, end);
    parts.forEach((w, i) => words.push({ text: w, start: dist[i][0], end: dist[i][1] }));
  }
  return { words, start, end, text: text.trim() };
}

/**
 * Split [start, end] across words, weighted by word length so long words hold
 * longer, with a small floor so one-letter words still register.
 */
export function distributeWordTimes(parts: string[], start: number, end: number): Array<[number, number]> {
  const n = parts.length;
  if (n === 0) return [];
  const weights = parts.map((w) => Math.max(1.2, w.replace(/[^\p{L}\p{N}']/gu, "").length));
  const total = weights.reduce((a, b) => a + b, 0);
  const span = Math.max(0.2, end - start);
  const out: Array<[number, number]> = [];
  let cur = start;
  for (let i = 0; i < n; i++) {
    const dur = (weights[i] / total) * span;
    out.push([cur, i === n - 1 ? end : cur + dur]);
    cur += dur;
  }
  return out;
}
