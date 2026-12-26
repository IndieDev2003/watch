import { getYoutubePlaylist } from "@/lib/youtube";

export async function GET(
  _request: Request,
  context: { params: Promise<{ playlistId: string }> }
) {
  const { playlistId } = await context.params;
  try {
    const items = await getYoutubePlaylist(playlistId);
    return Response.json(items);
  } catch (err) {
    console.error("[GET /api/youtube/playlist] failed:", err);
    return Response.json([], { status: 500 });
  }
}
