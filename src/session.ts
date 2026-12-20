import { FollowClock } from "./player/clock";
import type { EmbedTarget } from "./player/embeds";
import { DEMO_ARTIST, DEMO_LYRICS, DEMO_TITLE } from "./lyrics/demo";
import { distributeWordTimes, EMPTY_LYRICS, type Lyrics } from "./lyrics/types";
import type { Track } from "./player/local";

/**
 * App session: which lyrics belong to which track, the follow-mode clock for
 * embeds, and the tap-authoring tool for plain-text lyrics.
 */
class Session {
  lyrics: Lyrics = EMPTY_LYRICS;
  lyricsTrackId: string | null = null;
  follow = new FollowClock();
  embed: EmbedTarget | null = null;
  embedTitle = "";
  /** Tap-authoring state when the current lyrics have no timestamps. */
  authoring: { next: number; total: number } | null = null;

  private cache = new Map<string, Lyrics>();
  private listeners = new Set<() => void>();

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  private emit(): void {
    for (const cb of this.listeners) cb();
  }

  /** Lyrics for a track id, from cache (or demo/none). */
  lookup(track: Track | null): Lyrics | null {
    if (!track) return null;
    if (track.source === "demo") return DEMO_LYRICS;
    return this.cache.get(track.id) ?? null;
  }

  attach(trackId: string, lyrics: Lyrics): void {
    this.cache.set(trackId, lyrics);
    if (this.lyricsTrackId === trackId) {
      this.lyrics = lyrics;
      this.authoring = null;
      this.emit();
    }
  }

  attachToTrack(track: Track, lyrics: Lyrics): void {
    this.attach(track.id, lyrics);
    if (this.lyricsTrackId !== track.id) {
      /* attached for later */
    }
  }

  /** Load the right sheet when the current track changes. */
  loadForTrack(track: Track | null): void {
    const id = track?.id ?? null;
    if (id === this.lyricsTrackId) return; // same track (metadata refresh etc.)
    this.lyricsTrackId = id;
    this.lyrics = this.lookup(track) ?? EMPTY_LYRICS;
    this.authoring = null;
    this.follow.clear();
    this.emit();
  }

  setLyrics(lyrics: Lyrics, trackId: string | null): void {
    if (trackId) this.cache.set(trackId, lyrics);
    this.lyrics = lyrics;
    this.lyricsTrackId = trackId;
    this.authoring = null;
    this.emit();
  }

  setEmbed(target: EmbedTarget | null, title = ""): void {
    this.embed = target;
    this.embedTitle = title;
    this.follow.clear();
    this.emit();
  }

  // ---- tap authoring -------------------------------------------------------

  beginAuthoring(): boolean {
    if (this.lyrics.lines.length === 0 || this.lyrics.synced !== "none") return false;
    for (const l of this.lyrics.lines) {
      l.start = 0;
      l.end = 0;
      l.words = [];
    }
    this.authoring = { next: 0, total: this.lyrics.lines.length };
    this.emit();
    return true;
  }

  /** Stamp the current time onto the next un-stamped line. */
  stamp(time: number): void {
    if (!this.authoring) return;
    const { next, total } = this.authoring;
    if (next >= total) return;
    this.lyrics.lines[next].start = time;
    this.authoring = { next: next + 1, total };
    if (next + 1 >= total) this.finishAuthoring();
    this.emit();
  }

  cancelAuthoring(): void {
    this.authoring = null;
    this.emit();
  }

  private finishAuthoring(): void {
    const lines = this.lyrics.lines;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const nextStart = i + 1 < lines.length ? lines[i + 1].start : l.start + 3.5;
      l.end = Math.max(l.start + 0.5, Math.min(nextStart - 0.05, l.start + 6));
      const parts = l.text.split(/\s+/).filter(Boolean);
      const dist = distributeWordTimes(parts, l.start, l.end);
      l.words = parts.map((w, j) => ({ text: w, start: dist[j][0], end: dist[j][1] }));
    }
    this.lyrics = { ...this.lyrics, synced: "line" };
    this.authoring = null;
    if (this.lyricsTrackId) this.cache.set(this.lyricsTrackId, this.lyrics);
    this.emit();
  }

  /** Demo meta helper for exports. */
  static demoMeta() {
    return { title: DEMO_TITLE, artist: DEMO_ARTIST };
  }
}

export const session = new Session();
