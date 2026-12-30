import type { Sounds } from "../shared/api";

/** From here on the songs page warns, long before anything stops. */
const WARN_AT = 0.8;

const percent = (part: number) => `${Math.floor(100 * part)}%`;
const requestsUsed = ({ used, limits }: Sounds) => Math.max(used.classA / limits.classA, used.classB / limits.classB);

/** A share in words: a little use never reads as none. */
export const share = (part: number) => (part > 0 && part < 0.01 ? "under 1%" : percent(part));

export const size = (bytes: number) => (bytes < 1e9 ? `${bytes > 0 ? Math.max(1, Math.round(bytes / 1e6)) : 0} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

/** What the saved files are, or null when nothing is saved or it isn't known. */
export function storageParts({ used: { bytes, bass } }: Sounds) {
  if (!bytes || bass === null) return null;
  const bassPart = Math.round((100 * bass) / bytes) / 100;
  return [
    { name: "bass", label: "Bass tracks", bytes: bass, part: bassPart },
    { name: "backing", label: "Music without bass", bytes: bytes - bass, part: 1 - bassPart },
  ];
}

/** How far each limit is used. Space is left out while it can't be counted. */
export function storageBars({ used, limits }: Sounds) {
  const count = (n: number, limit: number) => `${n.toLocaleString("en")} of ${limit.toLocaleString("en")}`;
  return [
    ...(used.bytes === null ? [] : [{ label: "Space", part: used.bytes / limits.bytes, text: `${size(used.bytes)} of ${size(limits.bytes)}` }]),
    { label: "Writes", part: used.classA / limits.classA, text: count(used.classA, limits.classA) },
    { label: "Reads", part: used.classB / limits.classB, text: count(used.classB, limits.classB) },
  ];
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
