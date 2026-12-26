import { helperStatus } from "@/lib/audio-source";
import type { VideoFacts } from "@/lib/videoInfo";
import type { api as Api } from "../shared/api";

/** What YouTube says about a video: in full through the helper, or just title and channel through the site. */
export async function videoFacts(id: string, api: typeof Api, signal: AbortSignal): Promise<VideoFacts | null> {
  try {
    if ((await helperStatus()).online) {
      const { url, ticket } = await api<{ url: string; ticket: string }>("/api/passes", { method: "POST", body: { kind: "youtube", id }, signal });
      const res = await fetch(`${url}/video-info`, {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ ticket }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });
      if (res.ok) return (await res.json()) as VideoFacts;
    }
  } catch {
    // The site can still say the title and channel.
  }
  return api<VideoFacts>(`/api/video-info?id=${id}`, { signal }).catch(() => null);
}
