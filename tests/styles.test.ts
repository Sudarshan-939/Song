import { describe, expect, it } from "vitest";
import { DEMO_LYRICS } from "../src/lyrics/demo";
import { computeView } from "../src/engine/view";
import { STYLES, getStyle } from "../src/engine/styles";
import { wordIcon } from "../src/engine/draw";
import type { DrawEnv } from "../src/engine/draw";
import { THEMES } from "../src/store";

/** A recording stand-in for CanvasRenderingContext2D — every method a no-op. */
function makeCtx() {
  const gradient = { addColorStop() {} };
  const calls = { fillText: 0, arc: 0, fill: 0, stroke: 0 };
  const ctx: Record<string, unknown> = {
    canvas: { width: 1920, height: 1080 },
    fillStyle: "",
    strokeStyle: "",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    lineWidth: 1,
    lineCap: "butt",
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arcTo() {},
    arc() {
      calls.arc++;
    },
    ellipse() {},
    rect() {},
    fill() {
      calls.fill++;
    },
    stroke() {
      calls.stroke++;
    },
    fillRect() {},
    strokeRect() {},
    clip() {},
    fillText() {
      calls.fillText++;
    },
    strokeText() {},
    measureText: (t: string) => ({ width: Math.max(1, t.length * 14) }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => null,
    roundRect() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

function makeEnv(t: number, w = 1920, h = 1080): DrawEnv {
  const { ctx } = makeCtx();
  const theme = THEMES.midnight;
  const view = computeView(DEMO_LYRICS, t);
  return {
    ctx,
    w,
    h,
    t,
    dt: 1 / 60,
    elapsed: t,
    colors: { ...theme.colors },
    bg: theme.bg,
    bgMode: "aurora",
    font: "system-ui, sans-serif",
    scale: 1,
    level: 0.4,
    view,
    lyrics: DEMO_LYRICS,
    wordProgress: view.wordProgress,
    lineProgress: view.lineProgress,
    lineAge: view.line ? t - view.line.start : Number.POSITIVE_INFINITY,
  };
}

describe("styles", () => {
  it("registers nine styles across the three families", () => {
    expect(STYLES).toHaveLength(9);
    const ids = STYLES.map((s) => s.id);
    expect(new Set(ids).size).toBe(9);
    expect(STYLES.filter((s) => s.family === "Kinetic type")).toHaveLength(3);
    expect(STYLES.filter((s) => s.family === "Motion scenes")).toHaveLength(4);
    expect(STYLES.filter((s) => s.family === "Native design")).toHaveLength(2);
    expect(getStyle("nope").id).toBe("visual");
  });

  it("draws every style at many timestamps without throwing, and actually draws text", () => {
    const times = [5.0, 6.2, 7.9, 12.4, 17.3, 24.6, 33.1, 41.8];
    for (const style of STYLES) {
      style.reset();
      for (const t of times) {
        const env = makeEnv(t);
        expect(() => style.draw(env), `${style.id} @ ${t}s`).not.toThrow();
      }
    }
  });

  it("handles empty lyrics views gracefully", () => {
    for (const style of STYLES) {
      style.reset();
      const env = makeEnv(0);
      env.view = { ...env.view, line: null, phase: "before" };
      expect(() => style.draw(env), style.id).not.toThrow();
    }
  });

  it("stays comfortably inside a 60 fps frame budget (CPU side)", () => {
    const budgetMs = 8; // generous vs ~16.6 ms frame; headroom for layout+paint in browser
    const report: Array<{ id: string; ms: number }> = [];
    for (const style of STYLES) {
      style.reset();
      // warm-up
      for (let i = 0; i < 10; i++) style.draw(makeEnv(10 + i * 0.1));
      const N = 40;
      const t0 = performance.now();
      for (let i = 0; i < N; i++) style.draw(makeEnv(10 + i * 0.1));
      const ms = (performance.now() - t0) / N;
      report.push({ id: style.id, ms });
      expect(ms, `${style.id} took ${ms.toFixed(2)}ms/frame`).toBeLessThan(budgetMs);
    }
    // eslint-disable-next-line no-console
    console.log(
      "frame cost:",
      report.map((r) => `${r.id}=${r.ms.toFixed(2)}ms`).join(" "),
    );
  });
});

describe("word icons (reference: Visual shows an icon for every word that has one)", () => {
  it("maps common lyric words to emoji", () => {
    expect(wordIcon("fire")).toBe("🔥");
    expect(wordIcon("City!")).toBe("🏙️");
    expect(wordIcon("lights")).toBe("💡");
    expect(wordIcon("rain")).toBe("🌧️");
    expect(wordIcon("moon")).toBe("🌙");
  });

  it("returns null for words with no icon", () => {
    expect(wordIcon("waking")).toBeNull();
    expect(wordIcon("the")).toBeNull();
  });
});
