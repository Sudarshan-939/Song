import { STYLES } from "../engine/styles";
import { store, useStore } from "../store";
import { Icon } from "./Icon";

function stepStyle(dir: number) {
  const i = STYLES.findIndex((s) => s.id === store.get().styleId);
  const next = STYLES[(i + dir + STYLES.length) % STYLES.length];
  store.set({ styleId: next.id });
  store.toast(`Style: ${next.name}`);
}

/** Big chevrons at the stage edges — step through styles like the reference window. */
export function StageArrows() {
  return (
    <>
      <button className="stage-arrow prev" onClick={() => stepStyle(-1)} title="Previous style (keys 1–9 also jump)">
        <Icon name="chevronL" size={26} />
      </button>
      <button className="stage-arrow next" onClick={() => stepStyle(1)} title="Next style (keys 1–9 also jump)">
        <Icon name="chevronR" size={26} />
      </button>
    </>
  );
}

/** Bottom-left block: family kicker, style name, description, position dots. */
export function StyleInfo() {
  const styleId = useStore((s) => s.styleId);
  const idx = Math.max(0, STYLES.findIndex((s) => s.id === styleId));
  const style = STYLES[idx];
  return (
    <div className="style-info">
      <div className="kicker">{style.family}</div>
      <div className="name">{style.name}</div>
      <div className="desc">{style.desc}</div>
      <div className="dots" role="tablist" aria-label="Styles">
        {STYLES.map((s, i) => (
          <button
            key={s.id}
            className={`dot-btn ${i === idx ? "active" : ""}`}
            onClick={() => store.set({ styleId: s.id })}
            title={s.name}
            aria-label={s.name}
          />
        ))}
      </div>
    </div>
  );
}

/** Bottom-right cluster: the All styles sheet + fullscreen. */
export function BottomActions() {
  const panel = useStore((s) => s.panel);
  return (
    <div className="bottom-actions">
      <button
        className={`pill ${panel === "styles" ? "active" : ""}`}
        onClick={() => store.set({ panel: panel === "styles" ? null : "styles" })}
      >
        All styles
      </button>
      <button
        className="pill ghost"
        onClick={() => {
          if (document.fullscreenElement) void document.exitFullscreen();
          else void document.documentElement.requestFullscreen();
        }}
        title="Fullscreen"
      >
        <Icon name="fullscreen" size={14} />
      </button>
    </div>
  );
}
