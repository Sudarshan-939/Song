import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import { localPlayer } from "./player/local";
import { session } from "./session";
import { spotify } from "./player/spotify";
import { store, type InstallPromptEvent } from "./store";

/** A small handle for automated tests and console tinkering. */
declare global {
  interface Window {
    __verci: {
      store: typeof store;
      session: typeof session;
      localPlayer: typeof localPlayer;
      spotify: typeof spotify;
      /** Render-stage controls so tests can pause animation (fast screenshots). */
      pauseRender?: () => void;
      resumeRender?: () => void;
    };
  }
}

/** Draw the apple-touch icon at runtime as a PNG data URL (keeps the repo text-only). */
function setupAppleTouchIcon(): void {
  try {
    const c = document.createElement("canvas");
    c.width = 180;
    c.height = 180;
    const g = c.getContext("2d");
    if (!g) return;
    const grad = g.createLinearGradient(0, 0, 180, 180);
    grad.addColorStop(0, "#1a2444");
    grad.addColorStop(1, "#0a0d16");
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(0, 0, 180, 180, 40);
    g.fill();
    // glow
    const glow = g.createRadialGradient(120, 60, 0, 120, 60, 120);
    glow.addColorStop(0, "rgba(51,150,255,0.5)");
    glow.addColorStop(1, "rgba(51,150,255,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, 180, 180);
    // music note
    g.fillStyle = "#ffffff";
    g.font = "700 96px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("♪", 90, 96);
    // three lighting dots
    const dots: Array<[number, number, number, string]> = [
      [40, 146, 7, "#3396ff"],
      [66, 146, 7, "#8ab4ff"],
      [92, 146, 7, "rgba(255,255,255,0.35)"],
    ];
    for (const [x, y, r, col] of dots) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
    }
    const link = document.getElementById("apple-touch-icon") as HTMLLinkElement | null;
    if (link) link.href = c.toDataURL("image/png");
  } catch {
    /* icon is cosmetic */
  }
}

/** PWA install prompt capture. */
function setupInstallCapture(): void {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    store.set({ deferredPrompt: e as unknown as InstallPromptEvent });
  });
  window.addEventListener("appinstalled", () => {
    store.set({ deferredPrompt: null });
    store.toast("Verci installed — look for it in your apps");
  });
}

/** Service worker: cache the app shell so it opens instantly (and offline). */
function setupServiceWorker(): void {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* non-fatal */
    });
  });
}

async function boot(): Promise<void> {
  window.__verci = { store, session, localPlayer, spotify };
  setupAppleTouchIcon();
  setupInstallCapture();
  setupServiceWorker();

  // Spotify OAuth return trip (?code=…)
  try {
    const handled = await spotify.handleCallback();
    if (handled) store.toast("Spotify connected");
  } catch {
    /* ignore */
  }
  // Resume a previous Spotify session (no-op when signed out).
  void spotify.restore().catch(() => {});

  createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

void boot();
