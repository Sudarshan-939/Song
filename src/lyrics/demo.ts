import { DEMO_LINE_S, DEMO_LYRIC_START_BAR, DEMO_BAR_S, DEMO_LINES } from "../audio/demoSynth";
import { distributeWordTimes, type Line, type Lyrics } from "./types";

/** Original lyrics written for the built-in demo track. */
const DEMO_TEXT = [
  "City lights are waking up the rain",
  "Every window holds a different song",
  "We trace the neon down the lane",
  "Where the night feels safe and long",
  "Hold the moment let it glow",
  "Nothing here but time to burn",
  "Sing it soft and sing it slow",
  "Watch the amber embers turn",
];

const FIRST_LINE_T = DEMO_LYRIC_START_BAR * DEMO_BAR_S - DEMO_BAR_S; // bar 3 → 4.8 s

function build(): Lyrics {
  const lines: Line[] = DEMO_TEXT.map((text, i) => {
    const start = FIRST_LINE_T + i * DEMO_LINE_S + 0.1;
    const end = start + DEMO_LINE_S - 0.6;
    const parts = text.split(/\s+/);
    const dist = distributeWordTimes(parts, start, end);
    return {
      text,
      start,
      end,
      words: parts.map((w, j) => ({ text: w, start: dist[j][0], end: dist[j][1] })),
    };
  });
  return { lines, synced: "word", title: "Neon Hours", artist: "Verci Demo" };
}

export const DEMO_LYRICS: Lyrics = build();
export const DEMO_TITLE = "Neon Hours";
export const DEMO_ARTIST = "Verci Demo";
export const DEMO_LINE_COUNT = DEMO_LINES;
