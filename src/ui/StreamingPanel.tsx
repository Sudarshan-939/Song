import { useEffect, useState } from "react";
import { store } from "../store";
import { parseStreamingUrl } from "../player/embeds";
import { session } from "../session";
import { spotify, type SpotifyTrackInfo } from "../player/spotify";
import { Icon } from "./Icon";
import { PanelShell } from "./Panels";

export function SpotifyPanel() {
  const [, force] = useState(0);
  const [clientId, setClientId] = useState(spotify.clientId);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SpotifyTrackInfo[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => spotify.onStatus(() => force((n) => n + 1)), []);

  const status = spotify.status;
  const redirect = `${location.origin}${location.pathname}`;

  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    try {
      setResults(await spotify.search(query.trim()));
    } catch (e) {
      store.toast(e instanceof Error ? e.message : "Search failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PanelShell title="Spotify" side="left">
      <p className="hint">
        Play songs from Spotify right here with the official web player — <b>Spotify Premium required</b>. Your login stays on this device (no
        server, no secret): you paste your own Client ID from the Spotify developer dashboard.
      </p>

      {status === "need-client" || status === "idle" || status === "authorizing" || status === "error" ? (
        <div className="section">
          <h3>Connect</h3>
          <input
            className="input"
            placeholder="Spotify Client ID"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            spellCheck={false}
          />
          <div className="btn-row">
            <button
              className="pill primary"
              disabled={!clientId.trim() || status === "authorizing"}
              onClick={() => {
                spotify.setClientId(clientId);
                void spotify.beginAuth();
              }}
            >
              {status === "authorizing" ? "Waiting for Spotify…" : "Connect Spotify"}
            </button>
            {spotify.signedIn && (
              <button
                className="pill"
                onClick={() => {
                  spotify.signOut();
                  force((n) => n + 1);
                }}
              >
                Sign out
              </button>
            )}
          </div>
          {status === "error" && <p className="hint" style={{ color: "#ff8078", marginTop: 8 }}>{spotify.error}</p>}
          <div className="section">
            <h3>How</h3>
            <ol className="install-steps">
              <li>
                <span className="n">1</span>
                Create an app at <b>developer.spotify.com/dashboard</b>.
              </li>
              <li>
                <span className="n">2</span>
                Add this Redirect URI exactly: <span className="kbd" style={{ userSelect: "all" }}>{redirect}</span>
              </li>
              <li>
                <span className="n">3</span>
                Paste the Client ID above and press Connect.
              </li>
            </ol>
          </div>
        </div>
      ) : (
        <div className="section">
          <div className="check">
            <div className={`mark ${spotify.deviceId ? "ok" : "warn"}`}>{spotify.deviceId ? "✓" : "!"}</div>
            <div className="ctext">
              <div className="t">{spotify.deviceId ? "Web player ready" : "Connecting the web player…"}</div>
              <div className="d">{spotify.error || (spotify.deviceId ? "Search below to play." : "One moment.")}</div>
            </div>
          </div>

          <h3 style={{ marginTop: 14 }}>Search & play</h3>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="input"
              placeholder="Song, artist…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void search()}
            />
            <button className="pill primary" disabled={busy} onClick={() => void search()}>
              {busy ? "…" : "Search"}
            </button>
          </div>
          <div className="section">
            {results?.map((t) => (
              <div
                key={t.uri}
                className="search-result"
                onClick={() => {
                  void spotify
                    .playUri(t.uri)
                    .then(() => {
                      store.set({ source: "spotify" });
                      store.toast(`Playing ${t.name}`);
                    })
                    .catch((e) => store.toast(e instanceof Error ? e.message : "Could not play"));
                }}
              >
                {t.albumArt ? <img src={t.albumArt} alt="" /> : <div style={{ width: 38, height: 38, borderRadius: 7, background: "#222" }} />}
                <div className="meta">
                  <div className="t">{t.name}</div>
                  <div className="a">{t.artist}</div>
                </div>
                <Icon name="play" size={16} />
              </div>
            ))}
            {results && results.length === 0 && <p className="hint">No results.</p>}
          </div>
          <div className="btn-row">
            <button
              className="pill"
              onClick={() => {
                spotify.signOut();
                force((n) => n + 1);
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      )}

      <div className="section">
        <h3>No Premium?</h3>
        <p className="hint">Paste any Spotify link below to open its player here and run the lyrics in follow mode instead.</p>
        <EmbedLinkInput kind="spotify" />
      </div>
    </PanelShell>
  );
}

export function AmazonPanel() {
  return (
    <PanelShell title="Amazon Music" side="left">
      <p className="hint">
        Play from Amazon Music through Amazon's own embedded player — no account needed for previews. The page can't read the player's position,
        so the lyrics run in <b>Follow mode</b>: when a line starts, press <span className="kbd">S</span> and pick the line you hear. The anchor
        holds for the rest of the song.
      </p>
      <div className="section">
        <h3>Open a link</h3>
        <EmbedLinkInput kind="amazon" />
      </div>
      <div className="section">
        <h3>Works with</h3>
        <p className="hint">
          • <span className="kbd">music.amazon.com/albums/…</span> (add <span className="kbd">?trackAsin=</span> for one song)
          <br />• <span className="kbd">music.amazon.com/tracks/…</span>
          <br />• <span className="kbd">music.amazon.com/playlists/…</span>
        </p>
      </div>
      <div className="section">
        <h3>Follow mode keys</h3>
        <p className="hint">
          <span className="kbd">S</span> pick the line you hear · <span className="kbd">[</span> <span className="kbd">]</span> nudge −/+ 0.25s ·
          lyrics keep running from the anchor at wall-clock speed.
        </p>
      </div>
    </PanelShell>
  );
}

function EmbedLinkInput({ kind }: { kind: "spotify" | "amazon" }) {
  const [url, setUrl] = useState("");
  return (
    <>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          className="input"
          placeholder={kind === "spotify" ? "https://open.spotify.com/track/…" : "https://music.amazon.com/albums/…"}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") open();
          }}
          spellCheck={false}
        />
        <button className="pill primary" onClick={open}>
          Open
        </button>
      </div>
      {kind === "spotify" && (
        <p className="hint" style={{ marginTop: 8 }}>
          Albums, playlists and tracks all work.
        </p>
      )}
    </>
  );

  function open() {
    const target = parseStreamingUrl(url);
    if (!target) {
      store.toast("That doesn't look like a valid link");
      return;
    }
    if (target.kind.startsWith("amazon") && kind === "spotify") {
      store.toast("That's an Amazon link — open it in the Amazon Music tab");
      return;
    }
    if (target.kind.startsWith("spotify") && kind === "amazon") {
      store.toast("That's a Spotify link — open it in the Spotify tab");
      return;
    }
    session.setEmbed(target, target.label);
    store.set({ source: target.kind.startsWith("amazon") ? "amazon" : "spotify-embed", panel: null });
    store.toast(`${target.label} opened — press S to sync`);
  }
}
