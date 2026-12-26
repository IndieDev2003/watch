import { serverConfig } from "@/lib/config";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = (searchParams.get("title") ?? "").slice(0, 200);
  if (!title || !serverConfig.OPENSUBTITLES_KEY) {
    return Response.json([]);
  }
  try {
    const res = await fetch(
      `https://api.opensubtitles.com/api/v1/subtitles?languages=en&query=${encodeURIComponent(title)}`,
      {
        headers: {
          "Api-Key": serverConfig.OPENSUBTITLES_KEY,
          "User-Agent": "WatchParty v1.0",
        },
      }
    );
    if (!res.ok) return Response.json([]);
    const data = (await res.json()) as { data?: unknown[] };
    return Response.json(data.data ?? []);
  } catch {
    return Response.json([]);
  }
}
