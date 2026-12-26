import { serverConfig } from "@/lib/config";
import { getCollections, isMongoConfigured } from "@/lib/mongodb";
import { timingSafeEqualStr } from "@/lib/room-token";
import { getAllActiveSubscriptions } from "@/lib/stripe";

function checkCronAuth(request: Request): boolean {
  if (!serverConfig.CRON_SECRET) return true;
  const auth = request.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  return timingSafeEqualStr(auth.slice(7).trim(), serverConfig.CRON_SECRET);
}

async function grantDiscordRoles(userIds: string[]) {
  if (
    !serverConfig.DISCORD_ADMIN_BOT_TOKEN ||
    !serverConfig.DISCORD_ADMIN_BOT_SERVER_ID ||
    !serverConfig.DISCORD_ADMIN_BOT_SUB_ROLE_ID ||
    userIds.length === 0
  ) {
    return;
  }
  const { db } = await getCollections();
  const accounts = await db
    .collection<{ userId: string; providerId: string; accountId: string }>(
      "account"
    )
    .find({
      providerId: "discord",
      userId: { $in: userIds },
    })
    .toArray();

  for (const acc of accounts) {
    await fetch(
      `https://discord.com/api/v10/guilds/${serverConfig.DISCORD_ADMIN_BOT_SERVER_ID}/members/${acc.accountId}/roles/${serverConfig.DISCORD_ADMIN_BOT_SUB_ROLE_ID}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bot ${serverConfig.DISCORD_ADMIN_BOT_TOKEN}`,
        },
      }
    ).catch((err) => console.error("[sync-subs] Discord role error:", err));
  }
}

export async function GET(request: Request) {
  if (!checkCronAuth(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!serverConfig.STRIPE_SECRET_KEY || !isMongoConfigured()) {
    return Response.json({ synced: 0 });
  }

  const activeSubs = await getAllActiveSubscriptions();
  const { client, subscribers, rooms } = await getCollections();
  const existing = await subscribers.find({}).toArray();

  const nextIds = activeSubs.map((s) => s.userId).sort().join(",");
  const prevIds = existing.map((s) => s.userId).sort().join(",");
  if (nextIds === prevIds) {
    return Response.json({ synced: activeSubs.length, changed: false });
  }

  const now = new Date();
  const activeIdSet = activeSubs.map((s) => s.userId);
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      await subscribers.deleteMany({}, { session });
      if (activeSubs.length > 0) {
        await subscribers.insertMany(
          activeSubs.map((s) => ({ ...s, updatedAt: now })),
          { session }
        );
      }
      await rooms.updateMany({}, { $set: { isSubRoom: false } }, { session });
      if (activeIdSet.length > 0) {
        await rooms.updateMany(
          { owner: { $in: activeIdSet } },
          { $set: { isSubRoom: true } },
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }

  await grantDiscordRoles(activeIdSet);
  return Response.json({ synced: activeSubs.length, changed: true });
}
