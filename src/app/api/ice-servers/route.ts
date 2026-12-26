import { getIceServers } from "@/lib/iceServers";
import { getCollections, isMongoConfigured } from "@/lib/mongodb";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawRoomId = searchParams.get("roomId");
  let isSubRoom = false;

  if (rawRoomId && isMongoConfigured()) {
    const normalized = rawRoomId.startsWith("/") ? rawRoomId : `/${rawRoomId}`;
    const { rooms } = await getCollections();
    const room = await rooms.findOne(
      { roomId: normalized },
      { projection: { isSubRoom: 1 } }
    );
    isSubRoom = Boolean(room?.isSubRoom);
  }

  const body = await getIceServers(isSubRoom);
  return Response.json(body, {
    headers: { "Cache-Control": "no-store" },
  });
}
