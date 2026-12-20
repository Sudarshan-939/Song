/**
 * Clocks map wall time to song time. Everything that displays lyrics reads
 * exactly one of these, so sync quality depends only on the source.
 */

export interface Clock {
  /** Current position on the song timeline, seconds. */
  now(): number;
  /** Whether the source is actively advancing time. */
  running(): boolean;
}

/** Reads an <audio>/HTMLMediaElement, interpolating between samples for smoothness. */
export class MediaClock implements Clock {
  private lastPos = 0;
  private lastPerf = 0;
  private lastRate = 1;

  constructor(private el: HTMLMediaElement) {}

  now(): number {
    const perf = performance.now();
    if (!this.el.paused && !this.el.seeking) {
      const projected = this.lastPos + ((perf - this.lastPerf) / 1000) * this.lastRate;
      // Trust the element when it disagrees by more than 120 ms (seek, stall).
      if (Math.abs(projected - this.el.currentTime) > 0.12) {
        this.lastPos = this.el.currentTime;
        this.lastPerf = perf;
        return this.el.currentTime;
      }
      this.lastPos = projected;
      this.lastPerf = perf;
      return projected;
    }
    this.lastPos = this.el.currentTime;
    this.lastPerf = perf;
    return this.el.currentTime;
  }

  running(): boolean {
    return !this.el.paused && !this.el.ended;
  }
}

/**
 * Follow mode for embeds (Spotify iframe, Amazon Music) where the page cannot
 * read playback position: the user anchors the lyrics to the line they hear,
 * then the clock simply runs at wall rate from that anchor.
 */
export class FollowClock implements Clock {
  private anchorSong = 0;
  private anchorPerf = 0;
  private active = false;

  /** Map `songTime` to right now (the picked line is being sung at its 30% mark). */
  anchor(songTime: number): void {
    this.anchorSong = songTime;
    this.anchorPerf = performance.now();
    this.active = true;
  }

  /** Shift the mapping by a nudge, e.g. ±0.25 s. */
  nudge(seconds: number): void {
    if (!this.active) return;
    this.anchorSong += seconds;
  }

  clear(): void {
    this.active = false;
  }

  isAnchored(): boolean {
    return this.active;
  }

  now(): number {
    if (!this.active) return 0;
    return this.anchorSong + (performance.now() - this.anchorPerf) / 1000;
  }

  running(): boolean {
    return this.active;
  }
}

/** Applies the user's lyric offset (positive = lyrics later) over any clock. */
export class OffsetClock implements Clock {
  constructor(private inner: Clock, private offset = 0) {}

  setOffset(seconds: number): void {
    this.offset = seconds;
  }

  getOffset(): number {
    return this.offset;
  }

  now(): number {
    return this.inner.now() + this.offset;
  }

  running(): boolean {
    return this.inner.running();
  }
}

/** A clock fixed at a given time — used while paused so the display stays put. */
export class StaticClock implements Clock {
  constructor(private t = 0) {}
  now(): number {
    return this.t;
  }
  running(): boolean {
    return false;
  }
}
