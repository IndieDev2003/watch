import { RoomApp } from "@/components/room/RoomApp";

export default async function VanityRoomPage({
  params,
}: {
  params: Promise<{ vanity: string }>;
}) {
  const { vanity } = await params;
  return <RoomApp vanity={decodeURIComponent(vanity)} />;
}
