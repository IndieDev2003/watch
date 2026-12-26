import { searchYoutube } from "@/lib/youtube";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q");
  if (!q) return Response.json([]);
  try {
    const items = await searchYoutube(q);
    return Response.json(items);
  } catch (err) {
    console.error("[GET /api/youtube] failed:", err);
    return Response.json([], { status: 500 });
  }
}
