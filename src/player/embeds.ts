/**
 * Streaming-source URL parsing: Spotify and Amazon Music links → embed URLs.
 * Embeds are the no-account path; playback position is unknown inside an
 * iframe, so lyric sync runs in follow mode (anchor + nudge).
 */

export type EmbedKind = "spotify-track" | "spotify-album" | "spotify-playlist" | "amazon-track" | "amazon-album" | "amazon-playlist";

export interface EmbedTarget {
  kind: EmbedKind;
  embedUrl: string;
  label: string;
  /** Height the provider asks for: songs ~250, lists ~420–550. */
  height: number;
}

const SPOTIFY_TYPES = ["track", "album", "playlist", "episode", "show"] as const;

export function parseStreamingUrl(input: string): EmbedTarget | null {
  const raw = input.trim();
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "");

  // Spotify: open.spotify.com/<type>/<id> (also acceptsspotify:track:<id>)
  if (host === "open.spotify.com" || host === "spotify.link") {
    const seg = u.pathname.split("/").filter(Boolean);
    // /intl-xx/track/<id> form
    const typeIdx = seg.findIndex((s) => (SPOTIFY_TYPES as readonly string[]).includes(s));
    if (typeIdx >= 0 && typeIdx + 1 < seg.length) {
      const type = seg[typeIdx] as (typeof SPOTIFY_TYPES)[number];
      const id = seg[typeIdx + 1].split("?")[0];
      if (type === "episode" || type === "show") {
        return { kind: "spotify-track", embedUrl: `https://open.spotify.com/embed/${type}/${id}`, label: `Spotify ${type}`, height: 152 };
      }
      const kind = type === "track" ? "spotify-track" : type === "album" ? "spotify-album" : "spotify-playlist";
      return { kind, embedUrl: `https://open.spotify.com/embed/${type}/${id}`, label: `Spotify ${type}`, height: type === "track" ? 152 : 420 };
    }
    return null;
  }

  // Amazon Music: music.amazon.<tld>/albums/<asin>, /tracks/<asin>, /playlists/<asin>
  if (/^music\.amazon\./.test(host)) {
    const seg = u.pathname.split("/").filter(Boolean);
    const i = seg.findIndex((s) => ["albums", "tracks", "playlists", "user-playlists", "artists"].includes(s));
    if (i >= 0 && i + 1 < seg.length) {
      const section = seg[i];
      const id = seg[i + 1].split("?")[0];
      if (section === "artists") return null; // artist pages have no embed
      const trackAsin = u.searchParams.get("trackAsin");
      const base = `https://${host}/embed/${id}/`;
      const url = trackAsin ? `${base}?trackAsin=${encodeURIComponent(trackAsin)}` : base;
      const isList = section === "playlists" || section === "user-playlists";
      const kind: EmbedKind = isList ? "amazon-playlist" : section === "albums" ? "amazon-album" : "amazon-track";
      return { kind, embedUrl: url, label: isList ? "Amazon Music playlist" : section === "albums" ? "Amazon Music album" : "Amazon Music track", height: isList ? 420 : 250 };
    }
    return null;
  }

  return null;
}
