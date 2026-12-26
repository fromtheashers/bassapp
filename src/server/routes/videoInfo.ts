// The title and channel of a YouTube video, for when the helper is off. Only the
// small oEmbed answer is read: parsing a watch page would take too long here.
import { Hono } from "hono";
import type { VideoFacts } from "../../lib/videoInfo";
import type { AppEnv } from "../env";
import { problem } from "../http";

export const videoInfo = new Hono<AppEnv>();

const NO_ANSWER = "YouTube didn't say what this video is. Type the title and artist instead.";

videoInfo.get("/video-info", async (c) => {
  const id = c.req.query("id") ?? "";
  if (!/^[\w-]{11}$/.test(id)) return problem(c, "That isn't a YouTube video.", 400);
  try {
    const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${watch}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return problem(c, NO_ANSWER, 404);
    const data = (await res.json()) as { title?: string; author_name?: string };
    const facts: VideoFacts = { title: data.title ?? "", channel: data.author_name ?? "" };
    return c.json(facts);
  } catch {
    return problem(c, NO_ANSWER, 404);
  }
});
