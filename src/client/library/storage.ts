import type { Sounds } from "../shared/api";

/** From here on the songs page warns, long before anything stops. */
const WARN_AT = 0.8;

const percent = (part: number) => `${Math.floor(100 * part)}%`;
const gigabytes = (n: number) => (n > 0 && n < 5e7 ? "under 0.1" : (n / 1e9).toFixed(1));

const requestsUsed = ({ used, limits }: Sounds) => Math.max(used.classA / limits.classA, used.classB / limits.classB);

/** How much is used, in one line. */
export function storageLine(s: Sounds): string {
  const requests = requestsUsed(s);
  return `${s.used.bytes === null ? "" : `Saved sound: ${gigabytes(s.used.bytes)} GB of ${gigabytes(s.limits.bytes)} GB. `}Storage requests in the last 31 days: ${requests < 0.01 ? "under 1%" : percent(requests)} used. The app stops at 100%, before storage costs anything.`;
}

/** A warning when the free storage is running low, or null. Everything here is well inside what Cloudflare gives for free. */
export function storageWarning(s: Sounds): string | null {
  const { used, limits } = s;
  const requests = requestsUsed(s);
  // The count is only unknown when listing was refused.
  if (used.bytes === null || requests >= 1)
    return "Saved sound is paused so your storage stays free. It starts again by itself as older days drop out of the 31-day count. Songs still play with your home computer on.";
  const space = used.bytes / limits.bytes;
  if (space >= WARN_AT) return `Your sound storage is ${percent(space)} full. Delete songs you no longer need. When it is full, new songs aren't saved, so it stays free.`;
  if (requests >= WARN_AT) return `The app has used ${percent(requests)} of its storage requests for the last 31 days. At 100% saved sound pauses for a while, so it stays free.`;
  return null;
}
