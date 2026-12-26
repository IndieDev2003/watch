import { RoomApp } from "@/components/room/RoomApp";

export default async function WatchRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  return <RoomApp roomId={decodeURIComponent(roomId)} />;
}
