import { youtube } from "@googleapis/youtube";
import type { PlaylistVideo } from "@shared/types";
import { serverConfig } from "./config";

const YOUTUBE_VIDEO_ID_REGEX =
  /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
const PT_HOURS = /(\d+)H/;
const PT_MINUTES = /(\d+)M/;
const PT_SECONDS = /(\d+)S/;

function parseIsoDuration(iso: string | null | undefined): number {
  if (!iso) return 0;
  const h = Number(iso.match(PT_HOURS)?.[1] ?? 0);
  const m = Number(iso.match(PT_MINUTES)?.[1] ?? 0);
  const s = Number(iso.match(PT_SECONDS)?.[1] ?? 0);
  return h * 3600 + m * 60 + s;
}

export function getYoutubeVideoId(url: string): string | null {
  return url.match(YOUTUBE_VIDEO_ID_REGEX)?.[1] ?? null;
}

function getClient() {
  if (!serverConfig.YOUTUBE_API_KEY) return null;
  return youtube({
    version: "v3",
    auth: serverConfig.YOUTUBE_API_KEY,
  });
}

export async function searchYoutube(query: string): Promise<PlaylistVideo[]> {
  const yt = getClient();
  if (!yt || !query.trim()) return [];

  const directId = getYoutubeVideoId(query);
  if (directId) {
    const single = await yt.videos.list({
      part: ["snippet", "contentDetails"],
      id: [directId],
    });
    return (single.data.items ?? []).map((item) => ({
      url: `https://www.youtube.com/watch?v=${item.id}`,
      name: item.snippet?.title ?? query,
      img:
        item.snippet?.thumbnails?.medium?.url ??
        item.snippet?.thumbnails?.default?.url ??
        "",
      channel: item.snippet?.channelTitle ?? "",
      duration: parseIsoDuration(item.contentDetails?.duration),
      type: "youtube",
    }));
  }

  const search = await yt.search.list({
    part: ["snippet"],
    q: query,
    type: ["video"],
    maxResults: 15,
  });
  const ids = (search.data.items ?? [])
    .map((i) => i.id?.videoId)
    .filter((id): id is string => Boolean(id));
  if (ids.length === 0) return [];

  const details = await yt.videos.list({
    part: ["snippet", "contentDetails"],
    id: ids,
  });
  return (details.data.items ?? []).map((item) => ({
    url: `https://www.youtube.com/watch?v=${item.id}`,
    name: item.snippet?.title ?? "",
    img:
      item.snippet?.thumbnails?.medium?.url ??
      item.snippet?.thumbnails?.default?.url ??
      "",
    channel: item.snippet?.channelTitle ?? "",
    duration: parseIsoDuration(item.contentDetails?.duration),
    type: "youtube",
  }));
}

export async function getYoutubePlaylist(
  playlistId: string
): Promise<PlaylistVideo[]> {
  const yt = getClient();
  if (!yt || !playlistId) return [];

  const list = await yt.playlistItems.list({
    part: ["snippet", "contentDetails"],
    playlistId,
    maxResults: 50,
  });
  const ids = (list.data.items ?? [])
    .map((i) => i.contentDetails?.videoId)
    .filter((id): id is string => Boolean(id));
  if (ids.length === 0) return [];

  const details = await yt.videos.list({
    part: ["snippet", "contentDetails"],
    id: ids,
  });
  return (details.data.items ?? []).map((item) => ({
    url: `https://www.youtube.com/watch?v=${item.id}`,
    name: item.snippet?.title ?? "",
    img:
      item.snippet?.thumbnails?.medium?.url ??
      item.snippet?.thumbnails?.default?.url ??
      "",
    channel: item.snippet?.channelTitle ?? "",
    duration: parseIsoDuration(item.contentDetails?.duration),
    type: "youtube",
  }));
}
