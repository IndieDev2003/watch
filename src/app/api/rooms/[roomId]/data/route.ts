import { getCollections, isMongoConfigured } from "@/lib/mongodb";

export async function GET(
  _request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await context.params;
  if (!isMongoConfigured()) {
    return Response.json(null);
  }
  const normalized = roomId.startsWith("/") ? roomId : `/${roomId}`;
  const { rooms } = await getCollections();
  const doc = await rooms.findOne(
    {
      roomId: normalized,
      $or: [{ password: null }, { password: "" }],
    },
    { projection: { data: 1 } }
  );
  if (!doc) return Response.json(null, { status: 404 });
  return Response.json(doc.data);
}
