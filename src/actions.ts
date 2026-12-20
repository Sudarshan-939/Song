import { demoSongUrl } from "./audio/demoSynth";
import { parseAnyLyrics, toLrc } from "./lyrics/lrc";
import { localPlayer } from "./player/local";
import { spotify } from "./player/spotify";
import { session } from "./session";
import { store } from "./store";

/** Play/pause for whichever source is active. */
export async function togglePlay(): Promise<void> {
  const source = store.get().source;
  if (source === "local") {
    await localPlayer.toggle();
  } else if (source === "spotify") {
    if (spotify.clock.running()) await spotify.pause();
    else await spotify.resume();
  }
}

export function seekFraction(f: number): void {
  const source = store.get().source;
  if (source === "local") localPlayer.seekFraction(f);
  else if (source === "spotify") void spotify.seekFraction(f);
}

export async function nextTrack(): Promise<void> {
  if (store.get().source === "local") await localPlayer.next();
}

export async function prevTrack(): Promise<void> {
  if (store.get().source === "local") await localPlayer.prev();
}

/** Start the built-in demo with its matched lyrics. */
export async function playDemo(): Promise<void> {
  store.set({ source: "local", welcome: false });
  const url = demoSongUrl();
  const idx = localPlayer.addDemo(url);
  await localPlayer.select(idx, true);
  // lyrics attach via the change handler; ensure demo sheet regardless
  session.loadForTrack(localPlayer.current);
  store.toast("Playing the built-in demo");
}

/** Open the file picker for songs + .lrc files. */
export function openFilePicker(): void {
  const input = document.getElementById("song-input") as HTMLInputElement | null;
  input?.click();
}

/** Ingest dropped/picked files: audio becomes tracks, .lrc attaches lyrics. */
export async function handleFiles(files: FileList | File[]): Promise<void> {
  const list = Array.from(files);
  const lrcs = list.filter((f) => /\.lrc$/i.test(f.name));
  const audio = localPlayer.addFiles(list);
  if (audio.length > 0) {
    const firstIdx = localPlayer.tracks.length - audio.length;
    await localPlayer.select(firstIdx, true);
    store.toast(`Added ${audio.length} song${audio.length > 1 ? "s" : ""}`);
  }
  for (const f of lrcs) {
    const text = await f.text();
    const lyrics = parseAnyLyrics(text);
    const target = localPlayer.current;
    if (target) {
      session.attach(target.id, lyrics);
      if (session.lyricsTrackId === target.id) session.setLyrics(lyrics, target.id);
      store.toast(lyrics.synced !== "none" ? `Lyrics loaded (${lyrics.synced}-level sync)` : "Lyric file loaded — unsynced");
    } else {
      session.setLyrics(lyrics, null);
    }
  }
}

/** The big Download/Install action used by every install button. */
export function requestInstall(): void {
  const promptEvent = store.get().deferredPrompt;
  if (promptEvent) {
    void promptEvent.prompt();
    void promptEvent.userChoice.then((choice) => {
      if (choice.outcome === "accepted") store.toast("Installing Verci…");
      store.set({ deferredPrompt: null });
    });
  } else {
    store.set({ installModal: true });
  }
}

export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** Shift the lyric timing (used by [ ] keys and the settings slider). */
export function nudgeOffset(delta: number): void {
  const next = Math.round((store.get().offset + delta) * 100) / 100;
  store.set({ offset: Math.max(-5, Math.min(5, next)) });
  store.toast(`Lyrics offset ${next >= 0 ? "+" : ""}${next.toFixed(2)}s`);
}

/** Attach pasted lyrics text to the current track. */
export function applyPastedLyrics(text: string): void {
  const target = localPlayer.current;
  const lyrics = parseAnyLyrics(text);
  if (lyrics.lines.length === 0) {
    store.toast("No lines found in that text");
    return;
  }
  session.setLyrics(lyrics, target?.id ?? null);
  if (lyrics.synced === "none" && target) {
    session.beginAuthoring();
    store.toast("Plain lyrics added — press T to stamp each line");
  } else {
    store.toast(lyrics.synced === "word" ? "Word-synced lyrics loaded" : "Line-synced lyrics loaded");
  }
}

/** Download the current sheet as an .lrc file. */
export function exportLrc(): void {
  const lyrics = session.lyrics;
  if (lyrics.lines.length === 0 || lyrics.synced === "none") return;
  const track = localPlayer.current;
  const text = toLrc(lyrics, { title: track?.title, artist: track?.artist });
  const blob = new Blob([text], { type: "text/plain" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(track?.title ?? "lyrics").replace(/[^\w -]+/g, "_")}.lrc`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  store.toast("Downloaded .lrc");
}
