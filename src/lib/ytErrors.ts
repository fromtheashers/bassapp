// Turns yt-dlp's error output (from the helper on your home computer) into a
// sentence for the person waiting.

export function explain(stderr: string): string {
  // Judge by yt-dlp's final ERROR line; earlier WARNING lines are retries.
  const lines = stderr.split("\n").filter((l) => l.startsWith("ERROR"));
  const s = (lines.length ? lines.join(" ") : stderr).toLowerCase();
  if (s.includes("pass expired") || s.includes("bad pass"))
    return "The request expired before it reached your home computer. Try again.";
  if (s.includes("confirm your age") || s.includes("age-restricted") || s.includes("age restricted"))
    return "That video is age-restricted, so it can't be fetched. Upload a song file instead.";
  if (s.includes("not a bot") || s.includes("sign in to confirm") || s.includes("http error 429") || s.includes("too many requests"))
    return "YouTube refused your home computer for now. Wait a few minutes and try again, or upload a song file instead.";
  if (s.includes("private video")) return "That video is private.";
  if (s.includes("video unavailable") || s.includes("is not available")) return "That video is unavailable.";
  if (s.includes("downloader isn't installed")) return "The helper on your home computer can't find yt-dlp. Re-run the helper setup.";
  if (s.includes("does not pass filter")) return "That video is longer than 15 minutes. Pick a single-song video.";
  if (s.includes("unable to download webpage") || s.includes("unable to connect") || s.includes("timed out"))
    return "Your home computer couldn't reach YouTube. Check its internet connection.";
  return "Couldn't fetch the audio from YouTube. Try again, or upload a song file instead.";
}
