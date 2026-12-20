import { OffsetClock, type Clock } from "./clock";

/**
 * Spotify via the Web Playback SDK (Premium required) with an in-browser
 * PKCE login: the user pastes their own Client ID from the developer
 * dashboard; no server, no secret, tokens stay on this device.
 */

const SCOPES = ["streaming", "user-read-playback-state", "user-read-currently-playing", "user-modify-playback-state"].join(" ");
const LS_REFRESH = "verci.spotify.refresh";
const LS_CLIENT = "verci.spotify.client";
const SS_VERIFIER = "verci.spotify.verifier";

export type SpotifyStatus =
  | "idle"
  | "need-client"
  | "authorizing"
  | "ready" // signed in, SDK not yet connected
  | "device" // SDK connected, playable
  | "no-premium"
  | "error";

export interface SpotifyTrackInfo {
  uri: string;
  name: string;
  artist: string;
  albumArt?: string;
}

export class SpotifyClock implements Clock {
  private position = 0;
  private measuredAt = 0;
  private isPlaying = false;
  private offset = new OffsetClock({ now: () => this.rawNow(), running: () => this.isPlaying });

  private rawNow(): number {
    if (!this.isPlaying) return this.position;
    return this.position + (performance.now() - this.measuredAt) / 1000;
  }

  /** Feed a fresh SDK state snapshot. */
  update(positionMs: number, playing: boolean): void {
    this.position = positionMs / 1000;
    this.measuredAt = performance.now();
    this.isPlaying = playing;
  }

  now(): number {
    return this.offset.now();
  }

  running(): boolean {
    return this.isPlaying;
  }

  setOffset(seconds: number): void {
    this.offset.setOffset(seconds);
  }
}

interface SpotifyPlayerInstance {
  connect(): Promise<boolean>;
  disconnect(): void;
  addListener(event: string, cb: (payload: unknown) => void): void;
  removeListener(event: string, cb?: (payload: unknown) => void): void;
  getCurrentState(): Promise<SpotifyState | null>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(ms: number): Promise<void>;
  setVolume(v: number): Promise<void>;
  play(opts?: { uris?: string[]; context_uri?: string }): Promise<void>;
}

interface SpotifyState {
  paused: boolean;
  position: number;
  track_window: { current_track: SpotifyWebTrack };
}

interface SpotifyWebTrack {
  uri: string;
  name: string;
  artists: Array<{ name: string }>;
  album: { images?: Array<{ url: string }> };
}

declare global {
  interface Window {
    Spotify?: { Player: new (opts: Record<string, unknown>) => SpotifyPlayerInstance };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

export class SpotifyService {
  status: SpotifyStatus = "idle";
  error = "";
  deviceId: string | null = null;
  track: SpotifyTrackInfo | null = null;
  durationMs = 0;
  readonly clock = new SpotifyClock();

  private accessToken = "";
  private expiresAt = 0;
  private player: SpotifyPlayerInstance | null = null;
  private sdkPromise: Promise<void> | null = null;
  private stateTimer: number | null = null;
  private statusListeners = new Set<() => void>();

  onStatus(cb: () => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  private setStatus(s: SpotifyStatus, error = "") {
    this.status = s;
    this.error = error;
    for (const cb of this.statusListeners) cb();
  }

  get clientId(): string {
    return localStorage.getItem(LS_CLIENT) ?? "";
  }

  setClientId(id: string): void {
    localStorage.setItem(LS_CLIENT, id.trim());
  }

  get signedIn(): boolean {
    return !!localStorage.getItem(LS_REFRESH);
  }

  /** Step 1: send the browser to Spotify's authorize page (PKCE). */
  async beginAuth(): Promise<void> {
    const clientId = this.clientId;
    if (!clientId) {
      this.setStatus("need-client", "Enter your Spotify Client ID first.");
      return;
    }
    const verifier = randomString(64);
    sessionStorage.setItem(SS_VERIFIER, verifier);
    const challenge = base64Url(await sha256(verifier));
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: "code",
      redirect_uri: redirectUri(),
      code_challenge_method: "S256",
      code_challenge: challenge,
      scope: SCOPES,
    });
    this.setStatus("authorizing");
    location.href = `https://accounts.spotify.com/authorize?${params}`;
  }

  /** Step 2: called on load when ?code= is present. */
  async handleCallback(): Promise<boolean> {
    const params = new URLSearchParams(location.search);
    const code = params.get("code");
    if (!code) return false;
    const verifier = sessionStorage.getItem(SS_VERIFIER);
    if (!verifier) return false;
    try {
      const body = new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri(),
        client_id: this.clientId,
        code_verifier: verifier,
      });
      const res = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      if (!res.ok) throw new Error(`token exchange failed (${res.status})`);
      const data = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
      this.accessToken = data.access_token;
      this.expiresAt = Date.now() + data.expires_in * 1000;
      if (data.refresh_token) localStorage.setItem(LS_REFRESH, data.refresh_token);
      history.replaceState({}, "", location.pathname);
      sessionStorage.removeItem(SS_VERIFIER);
      await this.startPlayer();
      return true;
    } catch (e) {
      this.setStatus("error", e instanceof Error ? e.message : String(e));
      history.replaceState({}, "", location.pathname);
      return false;
    }
  }

  /** Resume from a stored refresh token (page load). */
  async restore(): Promise<void> {
    if (!this.signedIn || !this.clientId) {
      this.setStatus(this.clientId ? "idle" : "need-client");
      return;
    }
    try {
      await this.refresh();
      await this.startPlayer();
    } catch (e) {
      localStorage.removeItem(LS_REFRESH);
      this.setStatus("error", e instanceof Error ? e.message : String(e));
    }
  }

  private async refresh(): Promise<void> {
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: localStorage.getItem(LS_REFRESH)!,
      client_id: this.clientId,
    });
    const res = await fetch("https://accounts.spotify.com/api/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
    if (!res.ok) throw new Error(`refresh failed (${res.status})`);
    const data = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
    this.accessToken = data.access_token;
    this.expiresAt = Date.now() + data.expires_in * 1000;
    if (data.refresh_token) localStorage.setItem(LS_REFRESH, data.refresh_token);
  }

  private async token(): Promise<string> {
    if (!this.accessToken || Date.now() > this.expiresAt - 30_000) await this.refresh();
    return this.accessToken;
  }

  private loadSdk(): Promise<void> {
    if (this.sdkPromise) return this.sdkPromise;
    this.sdkPromise = new Promise((resolve, reject) => {
      if (window.Spotify) return resolve();
      const prev = window.onSpotifyWebPlaybackSDKReady;
      window.onSpotifyWebPlaybackSDKReady = () => {
        prev?.();
        resolve();
      };
      const s = document.createElement("script");
      s.src = "https://sdk.scdn.co/spotify-player.js";
      s.async = true;
      s.onerror = () => reject(new Error("Could not load the Spotify player script (ad-blocker?)."));
      document.head.appendChild(s);
      setTimeout(() => reject(new Error("Spotify player script timed out.")), 12_000);
    });
    return this.sdkPromise;
  }

  private async startPlayer(): Promise<void> {
    this.setStatus("ready");
    try {
      await this.loadSdk();
      const player = new window.Spotify!.Player({
        name: "Verci Web",
        getOAuthToken: (cb: (t: string) => void) => {
          void this.token().then(cb);
        },
        volume: 0.8,
      });
      this.player = player;
      player.addListener("ready", (p) => {
        this.deviceId = (p as { device_id: string }).device_id;
        this.setStatus("device");
        this.startStateLoop();
      });
      player.addListener("authentication_failed", (e) => {
        this.setStatus("error", `Auth failed: ${(e as { message: string }).message}`);
      });
      player.addListener("account_error", () => {
        this.setStatus("no-premium", "Spotify Premium is required for in-app playback.");
      });
      player.addListener("player_state_changed", (s) => {
        if (s) this.ingestState(s as SpotifyState);
      });
      const ok = await player.connect();
      if (!ok) this.setStatus("error", "The Spotify player did not connect.");
    } catch (e) {
      this.setStatus("error", e instanceof Error ? e.message : String(e));
    }
  }

  private startStateLoop(): void {
    if (this.stateTimer != null) return;
    this.stateTimer = window.setInterval(() => {
      void this.pollState();
    }, 1000);
  }

  private async pollState(): Promise<void> {
    if (!this.player) return;
    try {
      const s = await this.player.getCurrentState();
      if (s) this.ingestState(s);
    } catch {
      /* transient */
    }
  }

  private ingestState(s: SpotifyState): void {
    const t = s.track_window?.current_track;
    if (t) {
      this.durationMs = (t as unknown as { duration_ms?: number }).duration_ms ?? 0;
      this.track = {
        uri: t.uri,
        name: t.name,
        artist: t.artists?.map((a) => a.name).join(", ") ?? "",
        albumArt: t.album?.images?.[0]?.url,
      };
    }
    this.clock.update(s.position ?? 0, !s.paused);
    for (const cb of this.statusListeners) cb();
  }

  async search(query: string): Promise<SpotifyTrackInfo[]> {
    const token = await this.token();
    const res = await fetch(`https://api.spotify.com/v1/search?type=track&limit=8&q=${encodeURIComponent(query)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`search failed (${res.status})`);
    const data = (await res.json()) as { tracks: { items: Array<{ uri: string; name: string; artists: Array<{ name: string }>; album: { images: Array<{ url: string }> } }> } };
    return data.tracks.items.map((t) => ({ uri: t.uri, name: t.name, artist: t.artists.map((a) => a.name).join(", "), albumArt: t.album.images?.[0]?.url }));
  }

  async playUri(uri: string): Promise<void> {
    if (!this.player || !this.deviceId) throw new Error("Spotify player not connected.");
    await fetch("https://api.spotify.com/v1/me/player", {
      method: "PUT",
      headers: { Authorization: `Bearer ${await this.token()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ device_ids: [this.deviceId], play: true }),
    }).then(async (r) => {
      if (!r.ok && r.status !== 202) {
        // Fall through to direct play on the device.
      }
    });
    await this.player.play({ uris: [uri] });
  }

  async pause(): Promise<void> {
    await this.player?.pause();
  }

  async resume(): Promise<void> {
    await this.player?.resume();
  }

  async seekFraction(f: number): Promise<void> {
    if (!this.durationMs) return;
    await this.player?.seek(Math.max(0, Math.round(f * this.durationMs)));
  }

  signOut(): void {
    localStorage.removeItem(LS_REFRESH);
    this.player?.disconnect();
    this.player = null;
    this.deviceId = null;
    this.track = null;
    this.accessToken = "";
    if (this.stateTimer != null) window.clearInterval(this.stateTimer);
    this.stateTimer = null;
    this.setStatus("idle");
  }
}

function redirectUri(): string {
  return `${location.origin}${location.pathname}`;
}

function randomString(len: number): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const buf = new Uint8Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => chars[b % chars.length]).join("");
}

async function sha256(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
}

function base64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const spotify = new SpotifyService();
