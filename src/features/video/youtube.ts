const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;

const youtubeHosts = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);
const embedHosts = new Set(["youtube-nocookie.com", "www.youtube-nocookie.com"]);

export function youtubeVideoId(input: string): string | null {
  const value = input.trim();
  if (videoIdPattern.test(value)) return value;

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }

  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port)
    return null;

  const parts = url.pathname.replace(/\/$/, "").split("/").slice(1);
  const [route, pathId] = parts;
  let id: string | null | undefined;
  if (url.hostname === "youtu.be" && parts.length === 1) {
    id = route;
  } else if (youtubeHosts.has(url.hostname)) {
    if (route === "watch" && parts.length === 1) {
      const ids = url.searchParams.getAll("v");
      if (ids.length === 1) id = ids[0];
    } else if (parts.length === 2 && ["embed", "shorts", "live", "v"].includes(route)) {
      id = pathId;
    }
  } else if (embedHosts.has(url.hostname) && route === "embed" && parts.length === 2) {
    id = pathId;
  }

  return id && videoIdPattern.test(id) ? id : null;
}

export type VideoSegment = { startMs: number; endMs: number };

export function validSegment({ startMs, endMs }: VideoSegment) {
  return Number.isSafeInteger(startMs) && Number.isSafeInteger(endMs) &&
    startMs >= 0 && endMs > startMs;
}

export function formatVideoTime(ms: number, precise = false) {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const clock = hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`
    : `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
  return precise ? `${clock}.${String(ms % 1000).padStart(3, "0")}` : clock;
}

export function previewPosition(clip: VideoSegment, reached: boolean, timeMs: number) {
  if (reached && timeMs >= clip.endMs) return "ended";
  if (timeMs >= clip.startMs && timeMs < clip.endMs) return "inside";
  return "outside";
}
