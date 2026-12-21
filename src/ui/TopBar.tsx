import { useEffect, useState } from "react";
import { isStandalone, requestInstall } from "../actions";
import { localPlayer } from "../player/local";
import { spotify } from "../player/spotify";
import { session } from "../session";
import { store, useStore, type SourceId } from "../store";
import { Icon } from "./Icon";
import { fpsState } from "./fps";

const SOURCES: Array<{ id: SourceId; label: string; icon: "music" | "spotify" | "amazon" }> = [
  { id: "local", label: "My songs", icon: "music" },
  { id: "spotify", label: "Spotify", icon: "spotify" },
  { id: "amazon", label: "Amazon Music", icon: "amazon" },
];

export function TopBar() {
  const source = useStore((s) => s.source);
  const panel = useStore((s) => s.panel);
  const deferred = useStore((s) => s.deferredPrompt);
  const [localOn, setLocalOn] = useState(false);
  const [spotifyOn, setSpotifyOn] = useState(false);
  const [amazonOn, setAmazonOn] = useState(false);
  const [installed] = useState(() => isStandalone());

  useEffect(() => {
    const update = () => setLocalOn(!!localPlayer.current);
    update();
    const off = localPlayer.on("change", update);
    const offSp = spotify.onStatus(() => setSpotifyOn(spotify.status === "device"));
    const offEm = session.subscribe(() => setAmazonOn(!!session.embed));
    return () => {
      off();
      offSp();
      offEm();
    };
  }, []);

  const dotFor = (id: SourceId) => (id === "local" ? localOn : id === "spotify" ? spotifyOn : amazonOn);

  const SETTINGS_TABS: Array<{ id: "size" | "font" | "timing" | "aesthetics"; label: string }> = [
    { id: "size", label: "Size" },
    { id: "font", label: "Font" },
    { id: "timing", label: "Timing" },
    { id: "aesthetics", label: "Aesthetics" },
  ];

  return (
    <header className="chrome topbar">
      <div className="top-left">
        <div className="pill brand">
          <Icon name="music" size={17} />
          Verci
          <span className="free-tag">Free</span>
        </div>

        <nav className="pill source-tabs" aria-label="Music source">
          {SOURCES.map((s) => (
            <button
              key={s.id}
              className={`tab ${source === s.id ? "active" : ""}`}
              onClick={() => {
                store.set({ source: s.id, panel: s.id === "local" ? "playlist" : s.id === "spotify" ? "spotify" : "amazon" });
              }}
              title={s.label}
            >
              <Icon name={s.icon} size={15} />
              <span className="label">{s.label}</span>
              <span className={`dot ${dotFor(s.id) ? "on" : ""}`} />
            </button>
          ))}
        </nav>
      </div>

      <nav className="pill settings-tabs" aria-label="Settings">
        {SETTINGS_TABS.map((t) => (
          <button
            key={t.id}
            className={`tab ${panel === t.id ? "active" : ""}`}
            onClick={() => store.set({ panel: panel === t.id ? null : t.id })}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="top-right">
        {useStore((s) => s.showFps) && <FpsPill />}
        <button
          className="pill"
          onClick={() => store.set({ panel: panel === "status" ? null : "status" })}
          title="Player status"
        >
          <Icon name="info" size={15} />
        </button>
        <button
          className="pill primary"
          onClick={requestInstall}
          title={installed ? "Installed" : "Download and install the app"}
          disabled={installed}
        >
          <Icon name="download" size={15} />
          {installed ? "Installed" : deferred ? "Install app" : "Download"}
        </button>
      </div>
    </header>
  );
}

function FpsPill() {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setFps(fpsState.value), 400);
    return () => window.clearInterval(t);
  }, []);
  return (
    <span className={`fps-badge ${fps && fps < 50 ? "low" : ""}`} title="Rendering frames per second">
      {fps > 0 ? `${fps} FPS` : "— FPS"}
    </span>
  );
}
