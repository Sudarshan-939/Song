import { describe, expect, it } from "vitest";
import { parseAnyLyrics, parseLrc, parsePlainLyrics, toLrc } from "../src/lyrics/lrc";

describe("parseLrc", () => {
  it("parses standard line-level LRC", () => {
    const src = `[ti:Test Song]
[ar:Someone]
[00:12.50]First line here
[00:15.00]Second line here
[00:20.00]Third one`;
    const l = parseLrc(src);
    expect(l.title).toBe("Test Song");
    expect(l.artist).toBe("Someone");
    expect(l.synced).toBe("line");
    expect(l.lines).toHaveLength(3);
    expect(l.lines[0].start).toBeCloseTo(12.5, 3);
    expect(l.lines[0].end).toBeCloseTo(14.95, 3); // next stamp − 0.05
    expect(l.lines[0].words.map((w) => w.text).join(" ")).toBe("First line here");
    // words distributed within the line span, monotonic
    const w = l.lines[0].words;
    for (let i = 1; i < w.length; i++) expect(w[i].start).toBeGreaterThanOrEqual(w[i - 1].start);
    expect(w[w.length - 1].end).toBeCloseTo(l.lines[0].end, 3);
  });

  it("parses enhanced word tags", () => {
    const src = `[00:01.00]<00:01.00>Gold<00:01.60>on<00:01.90>the<00:02.30>water`;
    const l = parseLrc(src);
    expect(l.synced).toBe("word");
    expect(l.lines).toHaveLength(1);
    const texts = l.lines[0].words.map((w) => w.text);
    expect(texts).toEqual(["Gold", "on", "the", "water"]);
    expect(l.lines[0].words[1].start).toBeCloseTo(1.6, 3);
    expect(l.lines[0].words[3].end).toBeCloseTo(2.9, 3); // last word gets +0.6 default
  });

  it("applies the offset tag once", () => {
    const src = `[offset:500]
[00:01.00]hello world`;
    const l = parseLrc(src);
    expect(l.lines[0].start).toBeCloseTo(1.5, 3);
  });

  it("handles multiple stamps on one line and mm:ss only", () => {
    const src = `[00:01]same line
[00:05]same line`;
    const l = parseLrc(src);
    expect(l.lines).toHaveLength(2);
    expect(l.lines[0].start).toBeCloseTo(1, 3);
  });

  it("returns empty for text without stamps", () => {
    const l = parseLrc("just some words\nno timestamps");
    expect(l.lines).toHaveLength(0);
    expect(l.synced).toBe("none");
  });
});

describe("parsePlainLyrics / parseAnyLyrics", () => {
  it("keeps lines unsynced", () => {
    const l = parsePlainLyrics("one\ntwo\n\nthree");
    expect(l.lines).toHaveLength(3);
    expect(l.synced).toBe("none");
  });

  it("auto-detects format", () => {
    expect(parseAnyLyrics("[00:01.00]hi").synced).toBe("line");
    expect(parseAnyLyrics("hi there").synced).toBe("none");
  });
});

describe("toLrc", () => {
  it("round-trips through parseLrc", () => {
    const src = `[00:03.00]City lights are waking
[00:07.50]Every window holds a song`;
    const parsed = parseLrc(src);
    const out = toLrc(parsed, { title: "X", artist: "Y" });
    const again = parseLrc(out);
    expect(again.lines).toHaveLength(2);
    expect(again.lines[0].start).toBeCloseTo(3, 2);
    expect(again.lines[1].text).toBe("Every window holds a song");
    expect(again.title).toBe("X");
  });
});
