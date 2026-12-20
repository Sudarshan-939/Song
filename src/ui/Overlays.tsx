import { useEffect, useState, useSyncExternalStore } from "react";
import { openFilePicker, playDemo, requestInstall } from "../actions";
import { localPlayer } from "../player/local";
import { session } from "../session";
import { store, useStore } from "../store";
import { Icon } from "./Icon";

// ---------------------------------------------------------------- Welcome

export function Welcome() {
  const welcome = useStore((s) => s.welcome);
  if (!welcome) return null;
  return (
    <div className="overlay-center" onClick={() => store.set({ welcome: false })}>
      <div className="card" onClick={(e) => e.stopPropagation()}>
        <h1>
          Verci <span style={{ color: "var(--accent)" }}>free</span>
        </h1>
        <p className="lead">
          Lyrics on your screen that light <b>one word at a time</b> — synced to the moment each word is sung. From your own songs, Spotify or
          Amazon Music. No account, no license key.
        </p>
        <div className="btn-row">
          <button className="pill primary" onClick={() => void playDemo()}>
            <Icon name="play" size={15} /> Play the demo
          </button>
          <button className="pill" onClick={openFilePicker}>
            <Icon name="folder" size={15} /> Open your songs
          </button>
          <button className="pill" onClick={requestInstall}>
            <Icon name="download" size={15} /> Install app
          </button>
        </div>
        <p className="hint" style={{ marginTop: 14 }}>
          Drop audio and <span className="kbd">.lrc</span> files anywhere. <span className="kbd">Space</span> play · <span className="kbd">1–9</span>{" "}
          styles · <span className="kbd">S</span> sync · <span className="kbd">F</span> fullscreen.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Install modal

function platformLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  if (/Mac OS X|Macintosh/i.test(ua)) return "mac";
  if (/Windows/i.test(ua)) return "windows";
  return "linux";
}

export function InstallModal() {
  const open = useStore((s) => s.installModal);
  const [platform] = useState(platformLabel);
  if (!open) return null;

  const browser = /Edg\//.test(navigator.userAgent) ? "Edge" : /Chrome\//.test(navigator.userAgent) ? "Chrome" : /Safari\//.test(navigator.userAgent) ? "Safari" : "your browser";

  const steps: Record<string, string[]> = {
    ios: ["In Safari, tap the Share button.", "Choose “Add to Home Screen”.", "Tap Add — Verci opens full-screen from your home screen."],
    android: ["In Chrome, tap the three-dot menu.", "Choose “Install app” or “Add to Home screen”.", "Confirm — Verci lands on your home screen."],
    mac: browser === "Safari"
      ? ["In Safari, choose File → Add to Dock.", "Confirm — Verci opens as its own app."]
      : ["Click the install icon at the right of the address bar.", "Or open the three-dot menu → “Install Verci…”.", "Confirm Install — it appears in your Dock."],
    windows: ["Click the install icon at the right of the address bar (Edge/Chrome).", "Or open the three-dot menu → “Install Verci”.", "Confirm — it lands on your taskbar and Start menu."],
    linux: ["In Chrome/Chromium, open the three-dot menu.", "Choose “Install Verci…”.", "Confirm — it appears in your app launcher."],
  };

  return (
    <div className="overlay-center" onClick={() => store.set({ installModal: false })}>
      <div className="card" onClick={(e) => e.stopPropagation()}>
        <h2>
          <Icon name="download" size={20} /> Download & install Verci
        </h2>
        <p>
          Verci is a web app — installing it takes one click and it opens like a native app, offline shell included. It's free, forever.
        </p>
        <ol className="install-steps">
          {steps[platform].map((s, i) => (
            <li key={i}>
              <span className="n">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <div className="btn-row">
          <button className="pill primary" onClick={requestInstall}>
            Try one-click install
          </button>
          <button className="pill" onClick={() => store.set({ installModal: false })}>
            Close
          </button>
        </div>
        <p className="hint" style={{ marginTop: 12 }}>
          Tip: if the one-click button is greyed out, your browser already has it installed — use the steps above instead.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Toast

export function Toast() {
  const toast = useStore((s) => s.toast);
  if (!toast) return null;
  return <div className="toast">{toast}</div>;
}

// ---------------------------------------------------------------- Stage hint

export function StageHint() {
  const lyrics = useSyncedLyrics();
  const source = useStore((s) => s.source);
  const authoring = session.authoring;

  if (authoring || lyrics.lines.length > 0) return null;

  const [big, small] =
    source === "local"
      ? ["No lyrics on screen yet", "Play the demo, open your songs, or paste lyrics — plain text works: press T to stamp each line."]
      : source === "spotify"
        ? ["Waiting for a song", "Connect Spotify, play something, then attach lyrics from Songs."]
        : ["Paste a link to begin", "Open a Spotify or Amazon Music link from the panel, then sync with S."];

  return (
    <div className="stage-hint">
      <div className="big">{big}</div>
      <div className="small">{small}</div>
    </div>
  );
}

function useSyncedLyrics() {
  return useSyncExternalStore(
    session.subscribe,
    () => session.lyrics,
    () => session.lyrics,
  );
}

// ---------------------------------------------------------------- Authoring

export function AuthoringBanner() {
  const state = useSessionState();
  const authoring = state.authoring;
  const lyrics = state.lyrics;
  if (!authoring) return null;
  const next = lyrics.lines[authoring.next];
  return (
    <div className="authoring">
      <div className="progress">
        Tap-sync · line {Math.min(authoring.next + 1, authoring.total)} of {authoring.total} — press <span className="kbd">T</span> when this line
        starts
      </div>
      <div className="next-line">{next ? next.text : "All stamped — syncing…"}</div>
      <div className="btn-row" style={{ justifyContent: "center", marginTop: 0 }}>
        <button className="pill" onClick={() => session.cancelAuthoring()}>
          Cancel
        </button>
        <button className="pill" onClick={() => session.stamp(localPlayer.clock.now())}>
          Stamp now
        </button>
      </div>
    </div>
  );
}

function useSessionState() {
  const [, force] = useState(0);
  useEffect(() => session.subscribe(() => force((n) => n + 1)), []);
  return session;
}

// ---------------------------------------------------------------- Follow mode

export function FollowCard() {
  const source = useStore((s) => s.source);
  const embed = useSyncExternalStore(
    session.subscribe,
    () => session.embed,
    () => session.embed,
  );
  const [, force] = useState(0);
  const show = (source === "amazon" || source === "spotify-embed") && !!embed;
  if (!show || !embed) return null;
  const anchored = session.follow.isAnchored();

  return (
    <div className="follow-card">
      <h4>
        <Icon name="sync" size={14} /> Follow mode · {embed.label}
      </h4>
      <p>
        The song plays in its own player, which this page can't read. Pick the line you hear and the lyrics run from that anchor at real speed.
      </p>
      <div className="btn-row">
        <button className="pill primary" onClick={() => store.set({ linePicker: true })}>
          Pick the line <span className="kbd">S</span>
        </button>
        <button
          className="pill"
          onClick={() => {
            session.follow.nudge(-0.25);
            force((n) => n + 1);
          }}
        >
          −0.25s
        </button>
        <button
          className="pill"
          onClick={() => {
            session.follow.nudge(0.25);
            force((n) => n + 1);
          }}
        >
          +0.25s
        </button>
        <button
          className="pill ghost"
          onClick={() => {
            session.setEmbed(null);
            store.set({ source: "local", panel: "playlist" });
          }}
        >
          Close
        </button>
      </div>
      <p className="hint" style={{ marginTop: 8, marginBottom: 0 }}>
        {anchored ? "✓ Anchored — lyrics follow the song." : "Not anchored yet — the words won't move until you pick a line."}
      </p>
    </div>
  );
}

export function LinePicker() {
  const open = useStore((s) => s.linePicker);
  const lyrics = useSyncExternalStore(
    session.subscribe,
    () => session.lyrics,
    () => session.lyrics,
  );
  if (!open || lyrics.lines.length === 0) return null;

  const center = session.follow.isAnchored() ? session.follow.now() : 0;
  let idx = 0;
  if (session.follow.isAnchored()) {
    let lo = 0;
    let hi = lyrics.lines.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lyrics.lines[mid].start <= center) {
        idx = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
  }
  const from = Math.max(0, idx - 5);
  const to = Math.min(lyrics.lines.length - 1, idx + 6);

  return (
    <div className="overlay-center" onClick={() => store.set({ linePicker: false })}>
      <div className="line-picker" onClick={(e) => e.stopPropagation()}>
        <h2 style={{ marginTop: 0 }}>Which line is singing now?</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          Pick the line you hear — the lyrics lock to it. Nudge with <span className="kbd">[</span> <span className="kbd">]</span> if it's a hair
          early or late.
        </p>
        {Array.from({ length: to - from + 1 }, (_, k) => {
          const i = from + k;
          const line = lyrics.lines[i];
          return (
            <button
              key={i}
              className={`lp-line ${i === idx ? "near" : ""}`}
              onClick={() => {
                session.follow.anchor(line.start + (line.end - line.start) * 0.3);
                store.set({ linePicker: false });
                store.toast(`Synced to “${line.text.slice(0, 42)}${line.text.length > 42 ? "…" : ""}”`);
              }}
            >
              {line.text}
              <small>
                {Math.floor(line.start / 60)}:{String(Math.floor(line.start % 60)).padStart(2, "0")}
                {i === idx ? " · currently shown" : ""}
              </small>
            </button>
          );
        })}
        <div className="btn-row">
          <button className="pill" onClick={() => store.set({ linePicker: false })}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
