import { describe, expect, it } from "vitest";
import { DEMO_DURATION_S, renderDemoSong } from "../src/audio/demoSynth";
import { DEMO_LYRICS } from "../src/lyrics/demo";
import { encodeWav } from "../src/audio/wav";
import { computeView } from "../src/engine/view";

describe("demo song", () => {
  it("renders a non-silent stereo buffer of the advertised length", () => {
    const { left, right } = renderDemoSong();
    const expected = Math.round(DEMO_DURATION_S * 44100);
    expect(left.length).toBe(expected);
    expect(right.length).toBe(expected);
    let peak = 0;
    let sum = 0;
    for (let i = 0; i < left.length; i += 97) {
      const v = Math.abs(left[i]);
      peak = Math.max(peak, v);
      sum += v;
    }
    expect(peak).toBeGreaterThan(0.3);
    expect(peak).toBeLessThanOrEqual(1.0);
    expect(sum / (left.length / 97)).toBeGreaterThan(0.02); // not near-silent
    // stereo separation: channels must differ somewhere
    let diff = 0;
    for (let i = 0; i < left.length; i += 311) diff += Math.abs(left[i] - right[i]);
    expect(diff).toBeGreaterThan(1);
  });

  it("encodes a valid WAV header", async () => {
    const { left, right } = renderDemoSong();
    const blob = encodeWav([left, right], 44100);
    expect(blob.type).toBe("audio/wav");
    const buf = new Uint8Array(await blob.arrayBuffer());
    const tag = (o: number) => String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]);
    expect(tag(0)).toBe("RIFF");
    expect(tag(8)).toBe("WAVE");
    expect(tag(12)).toBe("fmt ");
    expect(tag(36)).toBe("data");
    const sampleRate = buf[24] | (buf[25] << 8) | (buf[26] << 16) | (buf[27] << 24);
    expect(sampleRate).toBe(44100);
    const dataBytes = buf[40] | (buf[41] << 8) | (buf[42] << 16) | (buf[43] << 24);
    expect(dataBytes).toBe(left.length * 4); // 16-bit stereo
  });
});

describe("demo lyrics", () => {
  it("has 8 word-synced lines inside the song", () => {
    expect(DEMO_LYRICS.lines).toHaveLength(8);
    expect(DEMO_LYRICS.synced).toBe("word");
    for (const line of DEMO_LYRICS.lines) {
      expect(line.start).toBeGreaterThan(0);
      expect(line.end).toBeLessThan(DEMO_DURATION_S);
      expect(line.end).toBeGreaterThan(line.start);
      let prev = -1;
      for (const w of line.words) {
        expect(w.start).toBeGreaterThanOrEqual(prev);
        expect(w.end).toBeGreaterThan(w.start);
        prev = w.start;
      }
    }
  });

  it("advances word-by-word as time passes", () => {
    const line = DEMO_LYRICS.lines[2];
    const before = computeView(DEMO_LYRICS, line.start - 0.5);
    const mid = computeView(DEMO_LYRICS, line.words[1].start + 0.05);
    expect(before.lineIdx).toBe(1); // still on previous line
    expect(mid.lineIdx).toBe(2);
    expect(mid.wordIdx).toBe(1);
    expect(mid.litWords).toBeGreaterThanOrEqual(2);
    expect(mid.wordProgress).toBeGreaterThan(0);
    expect(mid.wordProgress).toBeLessThanOrEqual(1);
  });
});
