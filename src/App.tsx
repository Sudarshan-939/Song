import { useEffect, useRef, useSyncExternalStore } from "react";
import { handleFiles, nudgeOffset, openFilePicker, togglePlay } from "./actions";
import { Stage } from "./engine/renderer";
import { localPlayer } from "./player/local";
import { spotify } from "./player/spotify";
import { session } from "./session";
import { store, useStore } from "./store";
import { STYLES } from "./engine/styles";
import { fpsState } from "./ui/fps";
import { TopBar } from "./ui/TopBar";
import { BottomActions, StageArrows, StyleInfo } from "./ui/StageChrome";
import { Transport } from "./ui/Transport";
import { PlaylistPanel, SettingsPanel, StatusPanel, StylePanel } from "./ui/Panels";
import { AmazonPanel, SpotifyPanel } from "./ui/StreamingPanel";
import { AuthoringBanner, FollowCard, InstallModal, LinePicker, StageHint, Toast, Welcome } from "./ui/Overlays";

export default function App() {
  const panel = useStore((s) => s.panel);
  const source = useStore((s) => s.source);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const embed = useSyncExternalStore(
    session.subscribe,
    () => session.embed,
    () => session.embed,
  );

  // ---- render stage ----------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stage = new Stage(
      canvas,
      {
        clockNow: () => {
          const s = store.get().source;
          if (s === "local") return localPlayer.clock.now();
          if (s === "spotify") return spotify.clock.now();
          return session.follow.now();
        },
        lyrics: () => session.lyrics,
        settings: () => store.get(),
        level: () => (store.get().source === "local" ? localPlayer.level() : 0),
      },
      {
        onFps: (f) => {
          fpsState.value = f;
        },
      },
    );
    stage.start();
    window.__verci.pauseRender = () => stage.stop();
    window.__verci.resumeRender = () => stage.start();
    return () => {
      stage.destroy();
      delete window.__verci.pauseRender;
      delete window.__verci.resumeRender;
    };
  }, []);

  // ---- track ↔ lyrics wiring ------------------------------------------
  useEffect(() => {
    session.loadForTrack(localPlayer.current);
    return localPlayer.on("change", () => session.loadForTrack(localPlayer.current));
  }, []);

  // ---- volume from settings -------------------------------------------
  useEffect(() => {
    localPlayer.setVolume(store.get().volume);
  }, []);

  // ---- drag & drop ------------------------------------------------------
  useEffect(() => {
    let depth = 0;
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      depth++;
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      depth = Math.max(0, depth - 1);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      const files = e.dataTransfer?.files;
      if (files && files.length) void handleFiles(files);
    };
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  // ---- keyboard ---------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;

      if (e.code === "Space") {
        e.preventDefault();
        void togglePlay();
        return;
      }
      if (e.key === "ArrowLeft" && source === "local") {
        localPlayer.audio.currentTime = Math.max(0, localPlayer.audio.currentTime - 5);
        return;
      }
      if (e.key === "ArrowRight" && source === "local") {
        localPlayer.audio.currentTime = Math.min(localPlayer.audio.duration || Infinity, localPlayer.audio.currentTime + 5);
        return;
      }
      if (e.key === "[") {
        nudgeOffset(-0.1);
        return;
      }
      if (e.key === "]") {
        nudgeOffset(0.1);
        return;
      }
      if (e.key === "s" || e.key === "S") {
        if (session.authoring) {
          session.stamp(localPlayer.clock.now());
          return;
        }
        if (store.get().source === "amazon" || store.get().source === "spotify-embed") {
          store.set({ linePicker: true });
        }
        return;
      }
      if (e.key === "t" || e.key === "T") {
        if (session.authoring) session.stamp(localPlayer.clock.now());
        else store.toast("Nothing to stamp — add plain lyrics first");
        return;
      }
      if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen();
        return;
      }
      if (e.key === "o" || e.key === "O") {
        openFilePicker();
        return;
      }
      if (e.key === "Escape") {
        if (store.get().linePicker) store.set({ linePicker: false });
        else if (store.get().installModal) store.set({ installModal: false });
        else if (store.get().panel) store.set({ panel: null });
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && n <= STYLES.length) {
        store.set({ styleId: STYLES[n - 1].id });
        store.toast(`Style: ${STYLES[n - 1].name}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [source]);

  // ---- authoring stamps finish → toast ---------------------------------
  useEffect(() => {
    let wasAuth = false;
    return session.subscribe(() => {
      const now = !!session.authoring;
      if (wasAuth && !now && session.lyrics.synced !== "none") {
        store.toast("Lyrics synced! Export the .lrc from Songs.");
      }
      wasAuth = now;
    });
  }, []);

  const showEmbed = embed && (source === "amazon" || source === "spotify-embed");

  return (
    <>
      <canvas id="stage" ref={canvasRef} />

      <TopBar />
      <StageArrows />
      <StyleInfo />
      <BottomActions />
      <Transport />

      {panel === "styles" && <StylePanel />}
      {(panel === "size" || panel === "font" || panel === "timing" || panel === "aesthetics") && (
        <SettingsPanel section={panel} />
      )}
      {panel === "playlist" && <PlaylistPanel />}
      {panel === "status" && <StatusPanel />}
      {panel === "spotify" && <SpotifyPanel />}
      {panel === "amazon" && <AmazonPanel />}

      {showEmbed && embed && (
        <div className="embed-wrap" style={{ height: embed.height + 14 }}>
          <button
            className="icon-btn close"
            onClick={() => {
              session.setEmbed(null);
              store.set({ source: "local", panel: "playlist" });
            }}
            title="Close player"
          >
            ✕
          </button>
          <iframe
            src={embed.embedUrl}
            height={embed.height}
            title={embed.label}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      )}

      <FollowCard />
      <LinePicker />
      <AuthoringBanner />
      <StageHint />
      <Welcome />
      <InstallModal />
      <Toast />

      <input
        id="song-input"
        className="hidden-input"
        type="file"
        multiple
        accept="audio/*,.lrc"
        onChange={(e) => {
          if (e.target.files) void handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );
}
