import { describe, expect, it } from "vitest";
import { FollowClock } from "../src/player/clock";
import { parseStreamingUrl } from "../src/player/embeds";
import { computeView } from "../src/engine/view";
import { findLineIndex } from "../src/lyrics/types";
import { parseLrc } from "../src/lyrics/lrc";

describe("FollowClock", () => {
  it("stays at zero before an anchor", () => {
    const c = new FollowClock();
    expect(c.isAnchored()).toBe(false);
    expect(c.now()).toBe(0);
    expect(c.running()).toBe(false);
  });

  it("runs at wall speed from the anchor", () => {
    const c = new FollowClock();
    c.anchor(42);
    expect(c.isAnchored()).toBe(true);
    const t0 = c.now();
    expect(t0).toBeGreaterThanOrEqual(42);
    expect(t0).toBeLessThan(42.5);
    expect(c.running()).toBe(true);
  });

  it("nudge shifts the mapping without restarting time", () => {
    const c = new FollowClock();
    c.anchor(10);
    const before = c.now();
    c.nudge(0.25);
    expect(c.now() - before).toBeCloseTo(0.25, 1);
    c.nudge(-0.5);
    expect(c.now() - before).toBeCloseTo(-0.25, 1);
  });

  it("clear removes the anchor", () => {
    const c = new FollowClock();
    c.anchor(5);
    c.clear();
    expect(c.isAnchored()).toBe(false);
    expect(c.now()).toBe(0);
  });
});

describe("computeView phases", () => {
  const lrc = parseLrc(`[00:05.00]alpha beta gamma
[00:10.00]delta epsilon
[00:15.00]zeta eta theta`);

  it("before / active / after", () => {
    expect(computeView(lrc, 1).phase).toBe("before");
    expect(computeView(lrc, 6).phase).toBe("active");
    expect(computeView(lrc, 6).lineIdx).toBe(0);
    expect(computeView(lrc, 20).phase).toBe("after");
    expect(computeView(lrc, 20).litWords).toBe(3);
  });

  it("findLineIndex skips large gaps", () => {
    const gapped = parseLrc(`[00:01.00]one
[00:40.00]two`);
    expect(findLineIndex(gapped, 5)).toBe(0); // inside first line's span
    expect(findLineIndex(gapped, 20)).toBe(-1); // long silence between lines
    expect(findLineIndex(gapped, 41)).toBe(1);
  });
});

describe("parseStreamingUrl", () => {
  it("parses Spotify links", () => {
    const t = parseStreamingUrl("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT");
    expect(t?.kind).toBe("spotify-track");
    expect(t?.embedUrl).toBe("https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT");
    const album = parseStreamingUrl("https://open.spotify.com/intl-de/album/5R8SkzK2eLZ3bE4KuX3r5q?si=abc");
    expect(album?.kind).toBe("spotify-album");
    expect(album?.embedUrl).toContain("/embed/album/5R8SkzK2eLZ3bE4KuX3r5q");
  });

  it("parses Amazon Music links, keeping country host and trackAsin", () => {
    const t = parseStreamingUrl("https://music.amazon.com/albums/B09XYZ123?trackAsin=B09ABC456");
    expect(t?.kind).toBe("amazon-album");
    expect(t?.embedUrl).toBe("https://music.amazon.com/embed/B09XYZ123/?trackAsin=B09ABC456");
    const pl = parseStreamingUrl("https://music.amazon.co.uk/playlists/B07WWHZ4J2");
    expect(pl?.kind).toBe("amazon-playlist");
    expect(pl?.embedUrl).toContain("music.amazon.co.uk/embed/B07WWHZ4J2");
    const track = parseStreamingUrl("https://music.amazon.com/tracks/B00FF00001");
    expect(track?.kind).toBe("amazon-track");
  });

  it("rejects artist pages and strangers", () => {
    expect(parseStreamingUrl("https://music.amazon.com/artists/B07VLT5PQ8/verci")).toBeNull();
    expect(parseStreamingUrl("https://example.com/nope")).toBeNull();
    expect(parseStreamingUrl("")).toBeNull();
    expect(parseStreamingUrl("not a url at all ///")).toBeNull();
  });
});
