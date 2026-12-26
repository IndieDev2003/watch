import { serverConfig } from "@/lib/config";
import { getCollections, isMongoConfigured } from "@/lib/mongodb";
import { timingSafeEqualStr } from "@/lib/room-token";
import type { RoomSnapshot } from "@shared/types";

function isAuthorized(request: Request): boolean {
  const auth = request.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  return timingSafeEqualStr(
    auth.slice(7).trim(),
    serverConfig.INTERNAL_SYNC_SECRET
  );
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const { searchParams } = new URL(request.url);
  const roomId = searchParams.get("roomId");
  if (!roomId || !isMongoConfigured()) {
    return Response.json({ error: "Missing roomId" }, { status: 400 });
  }
  const normalized = roomId.startsWith("/") ? roomId : `/${roomId}`;
  const { rooms } = await getCollections();
  const doc = await rooms.findOne({ roomId: normalized });
  if (!doc) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  return Response.json({
    roomMeta: {
      roomId: doc.roomId,
      owner: doc.owner,
      vanity: doc.vanity,
      isChatDisabled: doc.isChatDisabled,
      isSubRoom: doc.isSubRoom,
      roomTitle: doc.roomTitle,
      roomDescription: doc.roomDescription,
      roomTitleColor: doc.roomTitleColor,
      mediaPath: doc.mediaPath,
      password: doc.password ?? "",
      hasPassword: Boolean(doc.password),
    },
    data: doc.data,
  });
}

interface SyncBody {
  roomId: string;
  data: RoomSnapshot;
  action?: "setOwner" | "unsetOwner" | "updateMeta";
  actorUserId?: string;
  actorIsSub?: boolean;
  patch?: {
    password?: string;
    isChatDisabled?: boolean;
    mediaPath?: string;
    vanity?: string;
    roomTitle?: string;
    roomDescription?: string;
    roomTitleColor?: string;
  };
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!isMongoConfigured()) {
    return Response.json({ ok: true });
  }

  const body = (await request.json().catch(() => null)) as SyncBody | null;
  if (!body?.roomId || !body.data) {
    return Response.json({ error: "Invalid payload" }, { status: 400 });
  }

  const normalized = body.roomId.startsWith("/")
    ? body.roomId
    : `/${body.roomId}`;
  const { rooms } = await getCollections();
  const now = new Date();

  if (body.action === "setOwner" && body.actorUserId) {
    const existing = await rooms.findOne({ roomId: normalized });
    if (existing?.owner && existing.owner !== body.actorUserId) {
      return Response.json(
        { error: "Room is already owned" },
        { status: 403 }
      );
    }
    const count = await rooms.countDocuments({ owner: body.actorUserId });
    const limit = body.actorIsSub
      ? serverConfig.SUBSCRIBER_ROOM_LIMIT
      : serverConfig.FREE_ROOM_LIMIT;
    if (existing?.owner !== body.actorUserId && count >= limit) {
      return Response.json(
        {
          error: `Permanent room limit reached (${limit}). Upgrade to WatchParty Plus for more.`,
        },
        { status: 403 }
      );
    }
    await rooms.updateOne(
      { roomId: normalized },
      {
        $set: {
          owner: body.actorUserId,
          isSubRoom: Boolean(body.actorIsSub),
          lastUpdateTime: now,
          data: body.data,
        },
        $setOnInsert: {
          roomId: normalized,
          creationTime: now,
          password: null,
          vanity: null,
          vanityLower: null,
          isChatDisabled: false,
          roomTitle: null,
          roomDescription: null,
          roomTitleColor: null,
          mediaPath: null,
        },
      },
      { upsert: true }
    );
  } else if (body.action === "unsetOwner" && body.actorUserId) {
    await rooms.updateOne(
      { roomId: normalized, owner: body.actorUserId },
      {
        $set: {
          owner: null,
          password: null,
          vanity: null,
          vanityLower: null,
          isChatDisabled: false,
          isSubRoom: false,
          roomTitle: null,
          roomDescription: null,
          roomTitleColor: null,
          mediaPath: null,
          lastUpdateTime: now,
          data: body.data,
        },
      }
    );
  } else if (body.action === "updateMeta" && body.actorUserId && body.patch) {
    const patch = body.patch;
    const setFields: Record<string, unknown> = {
      lastUpdateTime: now,
      data: body.data,
    };
    if (patch.password !== undefined) {
      setFields.password = patch.password || null;
    }
    if (patch.isChatDisabled !== undefined) {
      setFields.isChatDisabled = patch.isChatDisabled;
    }
    if (patch.mediaPath !== undefined) {
      setFields.mediaPath = patch.mediaPath || null;
    }
    if (body.actorIsSub) {
      if (patch.vanity !== undefined) {
        setFields.vanity = patch.vanity || null;
        setFields.vanityLower = patch.vanity
          ? patch.vanity.toLowerCase()
          : null;
      }
      if (patch.roomTitle !== undefined) {
        setFields.roomTitle = patch.roomTitle || null;
      }
      if (patch.roomDescription !== undefined) {
        setFields.roomDescription = patch.roomDescription || null;
      }
      if (patch.roomTitleColor !== undefined) {
        setFields.roomTitleColor = patch.roomTitleColor || null;
      }
    }
    try {
      await rooms.updateOne(
        { roomId: normalized, owner: body.actorUserId },
        { $set: setFields }
      );
    } catch (err) {
      const code = (err as { code?: number }).code;
      if (code === 11000) {
        return Response.json(
          { error: "That vanity URL is already taken" },
          { status: 409 }
        );
      }
      throw err;
    }
  } else {
    await rooms.updateOne(
      { roomId: normalized },
      {
        $set: { lastUpdateTime: now, data: body.data },
        $setOnInsert: {
          roomId: normalized,
          creationTime: now,
          password: null,
          owner: null,
          vanity: null,
          vanityLower: null,
          isChatDisabled: false,
          isSubRoom: false,
          roomTitle: null,
          roomDescription: null,
          roomTitleColor: null,
          mediaPath: null,
        },
      },
      { upsert: true }
    );
  }

  const updated = await rooms.findOne({ roomId: normalized });
  return Response.json({
    ok: true,
    roomMeta: updated
      ? {
          roomId: updated.roomId,
          owner: updated.owner,
          vanity: updated.vanity,
          isChatDisabled: updated.isChatDisabled,
          isSubRoom: updated.isSubRoom,
          roomTitle: updated.roomTitle,
          roomDescription: updated.roomDescription,
          roomTitleColor: updated.roomTitleColor,
          mediaPath: updated.mediaPath,
          password: updated.password ?? "",
          hasPassword: Boolean(updated.password),
        }
      : undefined,
  });
}
