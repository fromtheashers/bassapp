// Stands in for YouTube's web pages, for the helper's /video-info.
const real = globalThis.fetch;
const player = { videoDetails: { title: "Page title", author: "Page author", shortDescription: 'Key: G {"} }; done', lengthSeconds: "245" } };
const card = { a: [{ videoAttributeViewModel: { title: "Real Song", subtitle: { content: "Real Artist" } } }] };
const rows = { a: [{ infoRowRenderer: { title: { simpleText: "SONG" }, defaultMetadata: { runs: [{ text: "Old " }, { text: "Song" }] } } }, { infoRowRenderer: { title: { simpleText: "ARTIST" }, expandedMetadata: { simpleText: "Old Artist" } } }] };
globalThis.fetch = async (url, options) => {
  const u = String(url);
  if (!u.startsWith("https://www.youtube.com/")) return real(url, options);
  if (u.includes("nothinghere")) return new Response("", { status: 404 });
  if (u.includes("/oembed")) return u.includes("nooembed") ? new Response("", { status: 500 }) : Response.json({ title: "Artist - Song", author_name: "Some Channel" });
  const data = u.includes("oldlayout") ? rows : card;
  return new Response(`<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};</script><script>window["ytInitialData"] = ${JSON.stringify(data)};</script>`);
};
