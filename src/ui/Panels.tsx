import { useEffect, useState, type ReactNode } from "react";
import { applyPastedLyrics, exportLrc, openFilePicker, playDemo } from "../actions";
import { DEMO_ARTIST, DEMO_LYRICS, DEMO_TITLE } from "../lyrics/demo";
import type { SyncLevel } from "../lyrics/types";
import { localPlayer, type Track } from "../player/local";
import { spotify } from "../player/spotify";
import { session } from "../session";
import { FONT_LIST, store, THEMES, useStore, type BgMode, type FontId, type ThemeId } from "../store";
import { STYLES } from "../engine/styles";
import { Icon } from "./Icon";

export function PanelShell({
  title,
  side,
  dataPanel,
  children,
}: {
  title: string;
  side: "left" | "right" | "center" | "bottom";
  dataPanel?: string;
  children: ReactNode;
}) {
  return (
    <aside className={`panel ${side}`} data-panel={dataPanel}>
      <div className="panel-head">
        <h2>{title}</h2>
        <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => store.set({ panel: null })}>
          <Icon name="close" size={15} />
        </button>
      </div>
      <div className="panel-body">{children}</div>
    </aside>
  );
}

// ---------------------------------------------------------------- Styles

export function StylePanel() {
  const styleId = useStore((s) => s.styleId);
  const families = ["Kinetic type", "Motion scenes", "Native design"] as const;
  return (
    <PanelShell title="All styles" side="bottom" dataPanel="styles">
      <p className="hint">The timings never change — only the way the words arrive. Press keys 1–9 to jump.</p>
      {families.map((fam) => (
        <div className="section" key={fam}>
          <h3>{fam}</h3>
          <div className="style-grid">
            {STYLES.filter((s) => s.family === fam).map((s) => (
              <button key={s.id} className={`style-tile ${styleId === s.id ? "active" : ""}`} onClick={() => store.set({ styleId: s.id })}>
                <div className="family">{fam}</div>
                <div className="sname">{s.name}</div>
                <div className="preview" data-style-preview={s.id}>
                  {previewGlyph(s.id)}
                </div>
              </button>
            ))}
          </div>
        </div>
      ))}
    </PanelShell>
  );
}

function previewGlyph(id: string): string {
  switch (id) {
    case "visual":
      return "✦ fire";
    case "fisheye":
      return "the moon";
    case "ship":
      return "land →";
    case "codestyle":
      return "const x = …";
    case "branches":
      return "●——●——●";
    case "constellation":
      return "⋆ · ✧ · ⋆";
    case "web":
      return "◎ ✦ ◎";
    case "thread":
      return "💬 bub";
    case "money":
      return "▮ $4.20";
    default:
      return "•";
  }
}

// ---------------------------------------------------------------- Settings

export type SettingsSection = "size" | "font" | "timing" | "aesthetics";

const SETTINGS_TITLES: Record<SettingsSection, string> = {
  size: "Size",
  font: "Font",
  timing: "Timing",
  aesthetics: "Aesthetics",
};

export function SettingsPanel({ section }: { section: SettingsSection }) {
  const s = useStore((x) => x);
  const set = store.set.bind(store);
  return (
    <PanelShell title={SETTINGS_TITLES[section]} side="center" dataPanel={section}>
      {section === "size" && (
        <div className="section">
          <div className="slider-row">
            <span style={{ fontSize: 12, color: "var(--dim)" }}>A</span>
            <input type="range" min={60} max={160} value={s.size} onChange={(e) => set({ size: Number(e.target.value) })} />
            <span style={{ fontSize: 14, fontWeight: 700, minWidth: 44, textAlign: "right" }}>{s.size}%</span>
            <button className="pill ghost" style={{ padding: "5px 10px" }} onClick={() => set({ size: 100 })}>
              Reset
            </button>
          </div>
          <p className="hint">How big the words land on screen.</p>
        </div>
      )}

      {section === "font" && (
        <div className="section">
          <div className="seg">
            {FONT_LIST.map((f) => (
              <button key={f.id} className={s.fontId === f.id ? "active" : ""} onClick={() => set({ fontId: f.id as FontId })}>
                {f.name}
              </button>
            ))}
          </div>
          <p className="hint">Five typefaces — the timings never change.</p>
        </div>
      )}

      {section === "timing" && (
        <div className="section">
          <div className="slider-row">
            <input type="range" min={-300} max={300} value={Math.round(s.offset * 100)} onChange={(e) => set({ offset: Number(e.target.value) / 100 })} />
            <span style={{ fontSize: 13, fontWeight: 700, minWidth: 64, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
              {s.offset >= 0 ? "+" : ""}
              {s.offset.toFixed(2)}s
            </span>
            <button className="pill ghost" style={{ padding: "5px 10px" }} onClick={() => set({ offset: 0 })}>
              Reset
            </button>
          </div>
          <p className="hint">
            Lyrics early or late? Nudge them. Also <span className="kbd">[</span> and <span className="kbd">]</span> on the keyboard.
          </p>
        </div>
      )}

      {section === "aesthetics" && (
        <>
          <div className="section">
            <h3>Theme</h3>
            <div className="seg" style={{ marginBottom: 12 }}>
              {(Object.keys(THEMES) as ThemeId[]).map((id) => (
                <button key={id} className={s.themeId === id ? "active" : ""} onClick={() => set({ themeId: id, colors: { ...THEMES[id].colors } })}>
                  {THEMES[id].name}
                </button>
              ))}
            </div>
            <div className="color-wells">
              <label className="color-well">
                Text
                <input type="color" value={s.colors.text} onChange={(e) => set({ colors: { ...s.colors, text: e.target.value } })} />
              </label>
              <label className="color-well">
                Highlight
                <input type="color" value={s.colors.highlight} onChange={(e) => set({ colors: { ...s.colors, highlight: e.target.value } })} />
              </label>
              <label className="color-well">
                Secondary
                <input type="color" value={s.colors.secondary} onChange={(e) => set({ colors: { ...s.colors, secondary: e.target.value } })} />
              </label>
              <label className="color-well">
                Accent
                <input type="color" value={s.colors.accent} onChange={(e) => set({ colors: { ...s.colors, accent: e.target.value } })} />
              </label>
            </div>
          </div>

          <div className="section">
            <h3>Background</h3>
            <div className="seg">
              {(
                [
                  ["aurora", "Aurora"],
                  ["void", "Void"],
                  ["grain", "Grain"],
                ] as Array<[BgMode, string]>
              ).map(([id, label]) => (
                <button key={id} className={s.bgMode === id ? "active" : ""} onClick={() => set({ bgMode: id })}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="section">
            <div className="row-item">
              <label>FPS meter</label>
              <input
                type="checkbox"
                checked={s.showFps}
                onChange={(e) => set({ showFps: e.target.checked })}
                style={{ accentColor: "var(--accent)", width: 18, height: 18 }}
              />
            </div>
          </div>
        </>
      )}
    </PanelShell>
  );
}

// ---------------------------------------------------------------- Playlist

function badgeFor(level: SyncLevel): { cls: string; label: string } {
  if (level === "word") return { cls: "word", label: "WORD" };
  if (level === "line") return { cls: "line", label: "LINE" };
  return { cls: "none", label: "NONE" };
}

export function PlaylistPanel() {
  const lyrics = useSyncedSession();
  const [tracks, setTracks] = useState<Track[]>(localPlayer.tracks);
  const [activeId, setActiveId] = useState<string | null>(localPlayer.current?.id ?? null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");

  useEffect(() => {
    const update = () => {
      setTracks([...localPlayer.tracks]);
      setActiveId(localPlayer.current?.id ?? null);
    };
    update();
    return localPlayer.on("change", update);
  }, []);

  return (
    <PanelShell title="Songs" side="left">
      <div className="btn-row" style={{ marginTop: 0 }}>
        <button className="pill primary" onClick={openFilePicker}>
          <Icon name="plus" size={14} /> Open songs
        </button>
        <button className="pill" onClick={() => void playDemo()}>
          <Icon name="music" size={14} /> Demo
        </button>
        <button className="pill" onClick={() => setPasteOpen((v) => !v)}>
          <Icon name="paste" size={14} /> Paste lyrics
        </button>
        <button className="pill" onClick={exportLrc} disabled={lyrics.synced === "none"}>
          <Icon name="download" size={14} /> .lrc
        </button>
      </div>

      {pasteOpen && (
        <div className="section">
          <textarea
            className="input"
            placeholder={"Paste lyrics — with [mm:ss.xx] timestamps for sync, or plain text to tap them in."}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <div className="btn-row">
            <button
              className="pill primary"
              onClick={() => {
                applyPastedLyrics(pasteText);
                setPasteOpen(false);
                setPasteText("");
              }}
            >
              Attach to current song
            </button>
          </div>
        </div>
      )}

      <div className="section">
        <h3>Queue · drop audio + .lrc anywhere</h3>
        {tracks.length === 0 && (
          <p className="hint">
            Nothing here yet. Open audio files from your device (they stay on your device), or play the built-in demo. A{" "}
            <span className="kbd">.lrc</span> file next to a song attaches its lyrics.
          </p>
        )}
        {tracks.map((t, i) => {
          const sheet = t.source === "demo" ? DEMO_LYRICS : lyricsFor(t.id);
          const badge = badgeFor(sheet?.synced ?? "none");
          return (
            <div key={t.id} className={`track-item ${activeId === t.id ? "active" : ""}`} onClick={() => void localPlayer.select(i, true)}>
              <div className="idx">{i + 1}</div>
              <div className="meta">
                <div className="t">{t.title}</div>
                <div className="a">
                  {t.artist}
                  {t.duration ? ` · ${Math.floor(t.duration / 60)}:${String(Math.floor(t.duration % 60)).padStart(2, "0")}` : ""}
                </div>
              </div>
              <span className={`badge ${badge.cls}`}>{badge.label}</span>
            </div>
          );
        })}
      </div>

      {lyrics.lines.length > 0 && (
        <div className="section">
          <h3>
            Lyrics · {lyrics.title ?? "untitled"}
            {lyrics.artist ? ` — ${lyrics.artist}` : ""}
          </h3>
          <p className="hint">
            {lyrics.lines.length} lines · {lyrics.synced === "word" ? "word-level sync" : lyrics.synced === "line" ? "line-level sync" : "not synced yet"}
            {lyrics === DEMO_LYRICS ? ` · ${DEMO_TITLE} by ${DEMO_ARTIST}` : ""}
          </p>
          <div style={{ maxHeight: 180, overflowY: "auto", fontSize: 13, lineHeight: 1.7, color: "var(--dim)" }}>
            {lyrics.lines.map((l, i) => (
              <div key={i}>{l.text}</div>
            ))}
          </div>
        </div>
      )}
    </PanelShell>
  );
}

/** Minimal lyrics cache accessor that re-renders when session emits. */
function useSyncedSession() {
  const [, force] = useState(0);
  useEffect(() => session.subscribe(() => force((n) => n + 1)), []);
  return session.lyrics;
}

function lyricsFor(trackId: string) {
  const track = localPlayer.tracks.find((t) => t.id === trackId);
  return session.lookup(track ?? null);
}

// ---------------------------------------------------------------- Status

export function StatusPanel() {
  const source = useStore((s) => s.source);
  const lyrics = useSyncedSession();
  const offset = useStore((s) => s.offset);
  const [localTrack, setLocalTrack] = useState<Track | null>(localPlayer.current);
  const [spState, setSpState] = useState(spotifyStateSnapshot());

  useEffect(() => {
    const u = () => {
      setLocalTrack(localPlayer.current);
      setSpState(spotifyStateSnapshot());
    };
    const offs = [localPlayer.on("change", u), session.subscribe(u)];
    const t = window.setInterval(u, 1000);
    return () => {
      offs.forEach((o) => o());
      window.clearInterval(t);
    };
  }, []);

  const checks: Array<{ t: string; d: string; mark: "ok" | "no" | "warn" }> = [];

  if (source === "local") {
    checks.push({
      t: "Song loaded",
      d: localTrack ? `${localTrack.title} — ${localTrack.artist}` : "Open songs or play the demo",
      mark: localTrack ? "ok" : "no",
    });
    checks.push({
      t: "Audio playing",
      d: localPlayer.playing ? `At ${fmtTime(localPlayer.audio.currentTime)}` : "Press play",
      mark: localPlayer.playing ? "ok" : "warn",
    });
    checks.push({
      t: "Lyrics found",
      d:
        lyrics.lines.length === 0
          ? "None attached — paste lyrics, drop an .lrc, or tap them in with T"
          : lyrics.synced === "word"
            ? `${lyrics.lines.length} lines with word-level timings`
            : lyrics.synced === "line"
              ? `${lyrics.lines.length} lines, timed line by line`
              : "Plain text — press T to stamp each line as it starts",
      mark: lyrics.synced === "word" ? "ok" : lyrics.synced === "line" ? "ok" : lyrics.lines.length ? "warn" : "no",
    });
  } else if (source === "spotify") {
    checks.push({ t: "Spotify is open", d: spState.signedIn ? "Connected in this browser" : "Not connected yet — add your Client ID", mark: spState.signedIn ? "ok" : "no" });
    checks.push({
      t: "Playback device",
      d: spState.device ? "Web player ready" : spState.error || "Waiting for the web player",
      mark: spState.device ? "ok" : spState.error ? "no" : "warn",
    });
    checks.push({ t: "What's playing", d: spState.track ?? "Nothing yet", mark: spState.track ? "ok" : "warn" });
    checks.push({
      t: "Lyrics found",
      d: lyrics.lines.length ? `${lyrics.lines.length} lines attached` : "Attach lyrics from Songs",
      mark: lyrics.lines.length ? "ok" : "no",
    });
  } else {
    checks.push({ t: "Player window", d: session.embed ? session.embed.label : "Paste a Spotify or Amazon Music link", mark: session.embed ? "ok" : "no" });
    checks.push({
      t: "Sync anchor",
      d: session.follow.isAnchored() ? `Anchored — offset ${offset >= 0 ? "+" : ""}${offset.toFixed(2)}s` : "Not set — pick the line you hear (S)",
      mark: session.follow.isAnchored() ? "ok" : "warn",
    });
    checks.push({
      t: "Lyrics found",
      d: lyrics.lines.length ? `${lyrics.lines.length} lines, ${lyrics.synced}-level` : "Attach lyrics from Songs",
      mark: lyrics.lines.length ? "ok" : "no",
    });
  }

  return (
    <PanelShell title="Player status" side="right" dataPanel="status">
      <p className="hint">Everything that has to be true before the words light up.</p>
      <div className="section">
        {checks.map((c, i) => (
          <div className="check" key={i}>
            <div className={`mark ${c.mark}`}>{c.mark === "ok" ? "✓" : c.mark === "warn" ? "!" : "✕"}</div>
            <div className="ctext">
              <div className="t">{c.t}</div>
              <div className="d">{c.d}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="section">
        <h3>Lyric nudge</h3>
        <div className="btn-row">
          <button className="pill" onClick={() => store.set({ offset: Math.round((store.get().offset - 0.1) * 100) / 100 })}>
            −0.10s
          </button>
          <button className="pill" onClick={() => store.set({ offset: 0 })}>
            Reset
          </button>
          <button className="pill" onClick={() => store.set({ offset: Math.round((store.get().offset + 0.1) * 100) / 100 })}>
            +0.10s
          </button>
        </div>
        <p className="hint">
          Shift is <b>{offset >= 0 ? "+" : ""}{offset.toFixed(2)}s</b>. <span className="kbd">[</span> <span className="kbd">]</span> on the keyboard.
        </p>
      </div>
    </PanelShell>
  );
}

function spotifyStateSnapshot() {
  return {
    signedIn: spotify.signedIn,
    device: spotify.deviceId,
    track: spotify.track ? `${spotify.track.name} — ${spotify.track.artist}` : null,
    error: spotify.error,
  };
}

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec)) return "0:00";
  return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
}
