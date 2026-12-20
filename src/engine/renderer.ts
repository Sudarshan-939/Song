import { paintBackground, type DrawEnv } from "./draw";
import { computeView } from "./view";
import { getStyle, type StyleDef } from "./styles";
import { fontCanvas, THEMES, type State } from "../store";
import type { Lyrics } from "../lyrics/types";

/** Everything the stage needs from the app, injected so the engine stays pure. */
export interface StageSource {
  clockNow(): number;
  lyrics(): Lyrics;
  settings(): State;
  level(): number;
}

export interface StageCallbacks {
  onFps(fps: number): void;
  onEmptyState?(kind: "no-lyrics" | "unsynced"): void;
}

const FPS_SAMPLE = 60;

export class Stage {
  private ctx: CanvasRenderingContext2D;
  private raf = 0;
  private lastFrame = 0;
  private startedAt = 0;
  private fpsTimes: number[] = [];
  private fpsEmitAt = 0;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  private style: StyleDef;
  private styleId = "";
  private lyricsRef: Lyrics | null = null;
  private stopped = true;
  private ro: ResizeObserver | null = null;
  /** Cached ambient background, regenerated on theme/size change (aurora: slowly). */
  private bgCanvas: HTMLCanvasElement | null = null;
  private bgCtx: CanvasRenderingContext2D | null = null;
  private bgKey = "";
  private bgPaintedAt = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private source: StageSource,
    private cb: StageCallbacks = { onFps() {} },
  ) {
    const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
    if (!ctx) throw new Error("2D canvas unavailable");
    this.ctx = ctx;
    this.style = getStyle(source.settings().styleId);
    this.styleId = this.style.id;
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  private onVisibility = () => {
    if (document.hidden) this.stopLoop();
    else if (!this.stopped) this.startLoop();
  };

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (w === this.cssW && h === this.cssH && dpr === this.dpr) return;
    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  start(): void {
    this.stopped = false;
    this.startedAt = performance.now();
    this.lastFrame = 0;
    this.startLoop();
  }

  stop(): void {
    this.stopped = true;
    this.stopLoop();
  }

  destroy(): void {
    this.stop();
    this.ro?.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
  }

  private startLoop(): void {
    if (this.raf) return;
    this.lastFrame = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  private stopLoop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.fpsTimes.length = 0;
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = this.lastFrame ? Math.min(0.1, (now - this.lastFrame) / 1000) : 1 / 60;
    this.lastFrame = now;

    // fps tracking
    this.fpsTimes.push(dt);
    if (this.fpsTimes.length > FPS_SAMPLE) this.fpsTimes.shift();
    if (now - this.fpsEmitAt > 250 && this.fpsTimes.length > 10) {
      const avg = this.fpsTimes.reduce((a, b) => a + b, 0) / this.fpsTimes.length;
      this.cb.onFps(Math.round(1 / avg));
      this.fpsEmitAt = now;
    }

    this.render(dt, now);
  };

  /** Render one frame — public so tests can drive it directly. */
  render(dt: number, nowMs = performance.now()): void {
    const s = this.source.settings();
    const lyrics = this.source.lyrics();

    // style / lyric sheet changes reset style-local state
    if (s.styleId !== this.styleId) {
      this.style.reset();
      this.style = getStyle(s.styleId);
      this.styleId = s.styleId;
    }
    if (lyrics !== this.lyricsRef) {
      this.style.reset();
      this.lyricsRef = lyrics;
    }

    const ctx = this.ctx;
    const w = this.cssW;
    const h = this.cssH;
    const t = this.source.clockNow() + s.offset;
    const elapsed = (nowMs - this.startedAt) / 1000;
    const theme = THEMES[s.themeId] ?? THEMES.midnight;
    const view = computeView(lyrics, t);

    const env: DrawEnv = {
      ctx,
      w,
      h,
      t,
      dt,
      elapsed,
      colors: s.colors,
      bg: theme.bg,
      bgMode: s.bgMode,
      font: fontCanvas(s.fontId),
      scale: s.size / 100,
      level: this.source.level(),
      view,
      lyrics,
      wordProgress: view.wordProgress,
      lineProgress: view.lineProgress,
      lineAge: view.line ? t - view.line.start : Number.POSITIVE_INFINITY,
    };

    ctx.save();

    // Ambient background: paint into a half-res buffer, reuse between frames.
    const bgKey = `${s.themeId}|${s.bgMode}|${w}x${h}`;
    const auroraDrift = s.bgMode === "aurora" && nowMs - this.bgPaintedAt > 350;
    if (!this.bgCanvas || !this.bgCtx) {
      this.bgCanvas = document.createElement("canvas");
      this.bgCtx = this.bgCanvas.getContext("2d", { alpha: false });
    }
    if (this.bgCtx && (bgKey !== this.bgKey || auroraDrift || this.bgPaintedAt === 0)) {
      const bw = Math.max(1, Math.ceil(w / 2));
      const bh = Math.max(1, Math.ceil(h / 2));
      if (this.bgCanvas.width !== bw || this.bgCanvas.height !== bh) {
        this.bgCanvas.width = bw;
        this.bgCanvas.height = bh;
      }
      paintBackground(this.bgCtx, bw, bh, { bg: theme.bg, bgMode: s.bgMode, elapsed, colors: s.colors });
      this.bgKey = bgKey;
      this.bgPaintedAt = nowMs;
    }
    if (this.bgCanvas) ctx.drawImage(this.bgCanvas, 0, 0, w, h);

    if (lyrics.lines.length > 0 && view.line && lyrics.synced !== "none") {
      // fade the display in/out around the lyric sheet
      let fade = 1;
      if (view.phase === "before") fade = 0;
      else if (view.phase === "after") {
        const last = lyrics.lines[lyrics.lines.length - 1];
        fade = Math.max(0, 1 - (t - last.end) / 1.6);
      }
      if (fade > 0) {
        ctx.globalAlpha = fade;
        try {
          this.style.draw(env);
        } catch (e) {
          console.error("style draw failed", e);
        }
        ctx.globalAlpha = 1;
      }
    } else {
      this.cb.onEmptyState?.(lyrics.synced === "none" ? "unsynced" : "no-lyrics");
    }
    ctx.restore();
  }
}
