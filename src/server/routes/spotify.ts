// Song search on Spotify, for titles, artists and artwork only. The keys stay on
// the Worker; the access token they buy is kept in memory until it runs out.
import { Hono } from "hono";
import type { AppEnv, Env } from "../env";
import { problem } from "../http";

export const spotify = new Hono<AppEnv>();

export interface SpotifyResult {
  title: string;
  artist: string;
  artworkUrl: string;
  spotifyUrl: string;
}

let cached: { id: string; token: string; until: number } | null = null;

export const forgetSpotifyToken = () => void (cached = null);

async function accessToken(env: Env): Promise<string | null> {
  const id = env.SPOTIFY_CLIENT_ID!;
  if (cached && cached.id === id && cached.until > Date.now()) return cached.token;
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { authorization: `Basic ${btoa(`${id}:${env.SPOTIFY_CLIENT_SECRET}`)}`, "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;
  // Renew a minute early, so a token never expires on the way.
  cached = { id, token: data.access_token, until: Date.now() + ((data.expires_in ?? 3600) - 60) * 1000 };
  return cached.token;
}

interface Track {
  name: string;
  artists?: { name: string }[];
  album?: { images?: { url: string; width?: number }[] };
  external_urls?: { spotify?: string };
}

spotify.get("/spotify/search", async (c) => {
  if (!c.env.SPOTIFY_CLIENT_ID || !c.env.SPOTIFY_CLIENT_SECRET) return c.json({ configured: false, results: [] });
  const q = (c.req.query("q") ?? "").trim().slice(0, 200);
  if (!q) return c.json({ configured: true, results: [] });
  try {
    const token = await accessToken(c.env);
    if (!token) return problem(c, "Spotify didn't accept the site's keys. Check them against the Spotify setup guide.", 503);
    const res = await fetch(`https://api.spotify.com/v1/search?type=track&limit=8&q=${encodeURIComponent(q)}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      if (res.status === 401) cached = null;
      return problem(c, "Spotify search didn't work. Try again, or type the title and artist.", 503);
    }
    const data = (await res.json()) as { tracks?: { items?: Track[] } };
    const results: SpotifyResult[] = (data.tracks?.items ?? []).slice(0, 8).map((t) => {
      // Images come largest first; the middle one is plenty for a thumbnail.
      const images = t.album?.images ?? [];
      return {
        title: t.name,
        artist: (t.artists ?? []).map((a) => a.name).join(", "),
        artworkUrl: (images[1] ?? images[0])?.url ?? "",
        spotifyUrl: t.external_urls?.spotify ?? "",
      };
    });
    return c.json({ configured: true, results });
  } catch {
    return problem(c, "Couldn't reach Spotify. Try again, or type the title and artist.", 503);
  }
});
