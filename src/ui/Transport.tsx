import { useEffect, useRef, useState, type MouseEvent } from "react";
import { nextTrack, prevTrack, seekFraction, togglePlay } from "../actions";
import { localPlayer } from "../player/local";
import { spotify } from "../player/spotify";
import { session } from "../session";
import { store, useStore } from "../store";
import { STYLES } from "../engine/styles";
import { Icon } from "./Icon";

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function Transport() {
  const source = useStore((s) => s.source);
  const styleId = useStore((s) => s.styleId);
  const panel = useStore((s) => s.panel);
  const volume = useStore((s) => s.volume);
  const [playing, setPlaying] = useState(false);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [canSeek, setCanSeek] = useState(true);

  const fillRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const seekRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => {
      setPlaying(source === "local" ? localPlayer.playing : source === "spotify" ? spotify.clock.running() : false);
      if (source === "local") {
        const t = localPlayer.current;
        setTitle(t?.title ?? "Nothing playing");
        setArtist(t?.artist ?? "Open songs or play the demo");
        setCanSeek(true);
      } else if (source === "spotify") {
        setTitle(spotify.track?.name ?? "Spotify");
        setArtist(spotify.track?.artist ?? (spotify.status === "device" ? "Search and play a track" : "Connect Spotify in the panel"));
        setCanSeek(true);
      } else {
        setTitle(session.embedTitle || (source === "amazon" ? "Amazon Music" : "Spotify embed"));
        setArtist("Follow mode — sync the lyrics to the player");
        setCanSeek(false);
      }
    };
    update();
    const offs = [
      localPlayer.on("change", update),
      spotify.onStatus(update),
      session.subscribe(update),
      store.subscribe(update),
    ];
    const interval = window.setInterval(update, 700);
    return () => {
      offs.forEach((o) => o());
      window.clearInterval(interval);
    };
  }, [source]);

  // smooth time/seek updates without re-rendering React
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      let cur = 0;
      let dur = 0;
      if (source === "local") {
        cur = localPlayer.audio.currentTime;
        dur = localPlayer.audio.duration || 0;
      } else if (source === "spotify") {
        cur = spotify.clock.now();
        dur = spotify.durationMs / 1000;
      }
      const f = dur > 0 ? Math.min(1, cur / dur) : 0;
      if (fillRef.current) fillRef.current.style.width = `${f * 100}%`;
      if (knobRef.current) knobRef.current.style.left = `${f * 100}%`;
      if (timeRef.current) timeRef.current.textContent = dur > 0 ? `${fmt(cur)} / ${fmt(dur)}` : fmt(cur);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [source]);

  const styleIdx = Math.max(0, STYLES.findIndex((s) => s.id === styleId));
  const cycleStyle = (dir: number) => {
    const next = STYLES[(styleIdx + dir + STYLES.length) % STYLES.length];
    store.set({ styleId: next.id });
  };

  const onSeek = (e: MouseEvent<HTMLDivElement>) => {
    if (!canSeek || !seekRef.current) return;
    const rect = seekRef.current.getBoundingClientRect();
    seekFraction((e.clientX - rect.left) / rect.width);
  };

  return (
    <div className="chrome transport">
      <div className="row">
        <button className="icon-btn" onClick={() => void prevTrack()} disabled={source !== "local"} title="Previous">
          <Icon name="prev" size={16} />
        </button>
        <button className="icon-btn big" onClick={() => void togglePlay()} title={playing ? "Pause" : "Play"}>
          <Icon name={playing ? "pause" : "play"} size={22} />
        </button>
        <button className="icon-btn" onClick={() => void nextTrack()} disabled={source !== "local"} title="Next">
          <Icon name="next" size={16} />
        </button>

        <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 680, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 220 }}>
            {title}
          </div>
          <div style={{ fontSize: 11, color: "var(--dim)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 220 }}>
            {artist}
          </div>
        </div>

        <div className="seek" ref={seekRef} onClick={onSeek} style={{ opacity: canSeek ? 1 : 0.35, pointerEvents: canSeek ? "auto" : "none" }}>
          <div className="track" />
          <div className="fill" ref={fillRef} />
          <div className="knob" ref={knobRef} />
        </div>
        <span className="time" ref={timeRef}>
          0:00
        </span>

        <div className="volume">
          <button
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            onClick={() => {
              const v = volume > 0 ? 0 : 0.85;
              store.set({ volume: v });
              localPlayer.setVolume(v);
            }}
            title="Mute"
          >
            <Icon name={volume > 0 ? "volume" : "mute"} size={15} />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => {
              const v = Number(e.target.value);
              store.set({ volume: v });
              localPlayer.setVolume(v);
            }}
          />
        </div>
      </div>

      <div className="row" style={{ padding: "7px 12px" }}>
        <div className="style-cycler">
          <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => cycleStyle(-1)} title="Previous style">
            <Icon name="chevronL" size={15} />
          </button>
          <span className="name">{STYLES[styleIdx].name}</span>
          <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => cycleStyle(1)} title="Next style">
            <Icon name="chevronR" size={15} />
          </button>
        </div>
        <button className={`pill ${panel === "styles" ? "active" : ""}`} onClick={() => store.set({ panel: panel === "styles" ? null : "styles" })}>
          Styles
        </button>
        <button className={`pill ${panel === "playlist" ? "active" : ""}`} onClick={() => store.set({ panel: panel === "playlist" ? null : "playlist" })}>
          <Icon name="list" size={14} /> Songs
        </button>
        <button className={`pill ${panel === "settings" ? "active" : ""}`} onClick={() => store.set({ panel: panel === "settings" ? null : "settings" })}>
          <Icon name="gear" size={14} /> Look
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
    </div>
  );
}
