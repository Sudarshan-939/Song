import { findLineIndex, findWordIndex, wordProgress, type Line, type Lyrics } from "../lyrics/types";

export interface View {
  lineIdx: number;
  line: Line | null;
  wordIdx: number;
  wordProgress: number;
  litWords: number;
  lineProgress: number;
  prev: Line | null;
  next: Line | null;
  phase: "before" | "active" | "after" | "empty";
}

const EMPTY: View = {
  lineIdx: -1,
  line: null,
  wordIdx: -1,
  wordProgress: 0,
  litWords: 0,
  lineProgress: 0,
  prev: null,
  next: null,
  phase: "empty",
};

/** Derive the display state for song time `t`. Pure — safe to call per frame. */
export function computeView(lyrics: Lyrics, t: number): View {
  const lines = lyrics.lines;
  if (lines.length === 0) return EMPTY;

  const idx = findLineIndex(lyrics, t);
  if (idx < 0) {
    if (t < lines[0].start) {
      return { ...EMPTY, phase: "before", next: lines[0] };
    }
    const last = lines[lines.length - 1];
    return {
      ...EMPTY,
      phase: "after",
      lineIdx: lines.length - 1,
      line: last,
      wordIdx: last.words.length - 1,
      wordProgress: 1,
      litWords: last.words.length,
      lineProgress: 1,
      prev: lines.length > 1 ? lines[lines.length - 2] : null,
    };
  }

  const line = lines[idx];
  const wordIdx = findWordIndex(line, t);
  const lit = line.words.filter((w) => w.start <= t).length;
  const span = Math.max(0.001, line.end - line.start);
  return {
    lineIdx: idx,
    line,
    wordIdx,
    wordProgress: wordIdx >= 0 ? wordProgress(line.words[wordIdx], t) : 0,
    litWords: lit,
    lineProgress: Math.min(1, Math.max(0, (t - line.start) / span)),
    prev: idx > 0 ? lines[idx - 1] : null,
    next: idx + 1 < lines.length ? lines[idx + 1] : null,
    phase: "active",
  };
}
