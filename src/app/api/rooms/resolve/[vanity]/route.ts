import { getCollections, isMongoConfigured } from "@/lib/mongodb";

export async function GET(
  _request: Request,
  context: { params: Promise<{ vanity: string }> }
) {
  const { vanity } = await context.params;
  if (!isMongoConfigured()) {
    return Response.json(null);
  }
  const { rooms } = await getCollections();
  const doc = await rooms.findOne(
    { vanityLower: vanity.toLowerCase() },
    { projection: { roomId: 1, vanity: 1 } }
  );
  if (!doc) return Response.json(null);
  return Response.json({ roomId: doc.roomId, vanity: doc.vanity });
}
