import { MediaClock } from "./clock";

export type TrackSource = "demo" | "file";

export interface Track {
  id: string;
  title: string;
  artist: string;
  url: string;
  duration?: number;
  source: TrackSource;
}

type Events = {
  change: void;
  ended: void;
};

/** Local-file + demo playback: one <audio>, playlist, WebAudio analyser. */
export class LocalPlayer {
  readonly audio: HTMLAudioElement;
  readonly clock: MediaClock;
  tracks: Track[] = [];
  index = -1;

  private listeners: { [K in keyof Events]: Set<(p: Events[K]) => void> } = { change: new Set(), ended: new Set() };
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levelBuf: Float32Array | null = null;
  private objectUrls: string[] = [];

  constructor() {
    this.audio = new Audio();
    this.audio.preload = "auto";
    this.clock = new MediaClock(this.audio);
    this.audio.addEventListener("ended", () => {
      this.next(true);
      this.emit("ended");
    });
    this.audio.addEventListener("loadedmetadata", () => {
      const t = this.tracks[this.index];
      if (t && !t.duration && Number.isFinite(this.audio.duration)) {
        t.duration = this.audio.duration;
        this.emit("change");
      }
    });
  }

  on<K extends keyof Events>(ev: K, cb: (p: Events[K]) => void): () => void {
    this.listeners[ev].add(cb);
    return () => this.listeners[ev].delete(cb);
  }

  private emit<K extends keyof Events>(ev: K, payload?: Events[K]) {
    for (const cb of this.listeners[ev]) cb(payload as Events[K]);
  }

  get current(): Track | null {
    return this.tracks[this.index] ?? null;
  }

  get playing(): boolean {
    return !this.audio.paused && !this.audio.ended;
  }

  addDemo(url: string): number {
    if (this.tracks.some((t) => t.source === "demo")) return this.tracks.findIndex((t) => t.source === "demo");
    this.tracks.push({ id: "demo", title: "Neon Hours", artist: "Verci Demo", url, source: "demo" });
    this.emit("change");
    return this.tracks.length - 1;
  }

  /** Ingest picked files; audio files become tracks, .lrc handled by caller. */
  addFiles(files: File[]): Track[] {
    const added: Track[] = [];
    for (const f of files) {
      if (!/^audio\//.test(f.type) && !/\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i.test(f.name)) continue;
      const url = URL.createObjectURL(f);
      this.objectUrls.push(url);
      const { title, artist } = parseTrackName(f.name);
      const track: Track = { id: `f${Date.now()}-${added.length}`, title, artist, url, source: "file" };
      this.tracks.push(track);
      added.push(track);
    }
    if (added.length) this.emit("change");
    return added;
  }

  async select(i: number, autoplay = true): Promise<void> {
    if (i < 0 || i >= this.tracks.length) return;
    this.index = i;
    this.audio.src = this.tracks[i].url;
    this.audio.load();
    this.emit("change");
    if (autoplay) await this.play();
  }

  async play(): Promise<void> {
    if (this.index < 0 && this.tracks.length > 0) await this.select(0, false);
    if (this.index < 0) return;
    this.ensureGraph();
    try {
      await this.ctx?.resume();
      await this.audio.play();
    } catch (e) {
      // Autoplay policies: caller surfaces the error via status.
      console.warn("play() failed", e);
    }
    this.emit("change");
  }

  pause(): void {
    this.audio.pause();
    this.emit("change");
  }

  async toggle(): Promise<void> {
    if (this.playing) this.pause();
    else await this.play();
  }

  async next(auto = false): Promise<void> {
    if (this.tracks.length === 0) return;
    const n = (this.index + 1) % this.tracks.length;
    await this.select(n, auto || this.playing || auto);
  }

  async prev(): Promise<void> {
    if (this.tracks.length === 0) return;
    if (this.audio.currentTime > 3) {
      this.audio.currentTime = 0;
      return;
    }
    const p = (this.index - 1 + this.tracks.length) % this.tracks.length;
    await this.select(p, true);
  }

  seekFraction(f: number): void {
    if (Number.isFinite(this.audio.duration)) this.audio.currentTime = Math.max(0, Math.min(1, f)) * this.audio.duration;
  }

  setVolume(v: number): void {
    this.audio.volume = Math.max(0, Math.min(1, v));
  }

  /** RMS level 0..1 of the playing audio (0 when analyser unavailable). */
  level(): number {
    if (!this.analyser || !this.levelBuf || this.audio.paused) return 0;
    this.analyser.getFloatTimeDomainData(this.levelBuf);
    let sum = 0;
    for (let i = 0; i < this.levelBuf.length; i++) sum += this.levelBuf[i] * this.levelBuf[i];
    return Math.min(1, Math.sqrt(sum / this.levelBuf.length) * 3.2);
  }

  private ensureGraph(): void {
    if (this.ctx) return;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      const src = this.ctx.createMediaElementSource(this.audio);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.82;
      this.levelBuf = new Float32Array(this.analyser.fftSize);
      src.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    } catch (e) {
      console.warn("audio graph unavailable", e);
      this.ctx = null;
    }
  }

  dispose(): void {
    for (const u of this.objectUrls) URL.revokeObjectURL(u);
    void this.ctx?.close();
  }
}

/** "Artist - Title.mp3" → { artist, title }; "Title.mp3" → { artist: unknown }. */
export function parseTrackName(filename: string): { title: string; artist: string } {
  const base = filename.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
  const m = /^(.+?)\s+-\s+(.+)$/.exec(base);
  if (m) return { artist: m[1].trim(), title: m[2].trim() };
  return { title: base, artist: "Unknown artist" };
}

export const localPlayer = new LocalPlayer();
