import { DurableObject } from "cloudflare:workers";
import { encodeEvent, parseEnvelope } from "@shared/protocol";
import type {
  ChatMessage,
  HostState,
  NumberDict,
  PlaylistVideo,
  RoomMeta,
  RoomSnapshot,
  RoomTokenClaims,
  StringDict,
  User,
} from "@shared/types";
import type { Env } from "./env";
import { deleteHlsPrefix } from "./hlsRelay";
import { signJwt } from "./jwt";

interface SocketAttachment {
  clientId: string;
  userId: string | null;
  isSub: boolean;
  isOwner: boolean;
}

interface StoredRoomState extends RoomSnapshot {
  roomId: string;
  roomMeta: RoomMeta;
  hlsStreamId: string | null;
  lastUpdateTime: number;
  dirty: boolean;
}

const MAX_CHAT_MESSAGES = 100;
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const SYNC_DEBOUNCE_MS = 5000;
const TS_BROADCAST_MS = 1000;

function extractYouTubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("youtu.be")) {
      return parsed.pathname.slice(1).split("/")[0] || null;
    }
    if (parsed.hostname.includes("youtube.com")) {
      return parsed.searchParams.get("v");
    }
  } catch {
    // Not a URL
  }
  return null;
}

function defaultRoomState(roomId: string): StoredRoomState {
  return {
    roomId,
    video: "",
    videoTS: 0,
    paused: false,
    subtitle: "",
    loop: false,
    playbackRate: 0,
    lock: "",
    playlist: [],
    chat: [],
    nameMap: {},
    pictureMap: {},
    hlsStreamId: null,
    lastUpdateTime: Date.now(),
    dirty: false,
    roomMeta: {
      roomId,
      owner: null,
      vanity: null,
      isChatDisabled: false,
      isSubRoom: false,
      roomTitle: null,
      roomDescription: null,
      roomTitleColor: null,
      mediaPath: null,
      hasPassword: false,
    },
  };
}

export class RoomDO extends DurableObject<Env> {
  private state: StoredRoomState | null = null;
  private roster: Map<string, User> = new Map();
  private tsMap: NumberDict = {};
  private lastTsMapAt = 0;
  private preventTSUpdateUntil = 0;
  private initialized = false;
  private flushAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair("ping", "pong")
    );
  }

  private async ensureLoaded(roomId: string): Promise<StoredRoomState> {
    if (this.initialized && this.state) {
      return this.state;
    }
    const stored = await this.ctx.storage.get<StoredRoomState>("state");
    if (stored) {
      this.state = stored;
    } else {
      const fresh = defaultRoomState(roomId);
      try {
        const res = await fetch(
          `${this.env.APP_ORIGIN}/api/internal/rooms/sync?roomId=${encodeURIComponent(roomId)}`,
          {
            headers: {
              Authorization: `Bearer ${this.env.INTERNAL_SYNC_SECRET}`,
            },
          }
        );
        if (res.ok) {
          const payload = (await res.json()) as {
            roomMeta?: RoomMeta;
            data?: Partial<RoomSnapshot>;
          };
          if (payload.roomMeta) {
            fresh.roomMeta = payload.roomMeta;
          }
          if (payload.data) {
            fresh.video = payload.data.video ?? "";
            fresh.videoTS =
              typeof payload.data.videoTS === "number"
                ? payload.data.videoTS
                : 0;
            fresh.paused = Boolean(payload.data.paused);
            fresh.subtitle = payload.data.subtitle ?? "";
            fresh.loop = Boolean(payload.data.loop);
            fresh.playbackRate =
              typeof payload.data.playbackRate === "number"
                ? payload.data.playbackRate
                : 0;
            fresh.lock = payload.data.lock ?? "";
            fresh.playlist = Array.isArray(payload.data.playlist)
              ? payload.data.playlist
              : [];
            fresh.chat = Array.isArray(payload.data.chat)
              ? payload.data.chat.slice(-MAX_CHAT_MESSAGES)
              : [];
            fresh.nameMap = payload.data.nameMap ?? {};
            fresh.pictureMap = payload.data.pictureMap ?? {};
          }
        }
      } catch (err) {
        console.error("[RoomDO] Failed to hydrate from Next.js:", err);
      }
      this.state = fresh;
      await this.ctx.storage.put("state", fresh);
    }

    // Rebuild active roster from live hibernatable WebSockets
    this.roster.clear();
    const existingRoster =
      (await this.ctx.storage.get<Record<string, User>>("roster")) ?? {};
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.getAttachment(ws);
      if (att) {
        this.roster.set(
          att.clientId,
          existingRoster[att.clientId] ?? { id: att.clientId }
        );
      }
    }
    this.initialized = true;
    return this.state;
  }

  private getAttachment(ws: WebSocket): SocketAttachment | null {
    try {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      return att && typeof att.clientId === "string" ? att : null;
    } catch {
      return null;
    }
  }

  private async saveLocal(markDirty = true): Promise<void> {
    if (!this.state) return;
    if (markDirty) {
      this.state.dirty = true;
      this.state.lastUpdateTime = Date.now();
      this.flushAt = Math.min(
        this.flushAt || Infinity,
        Date.now() + SYNC_DEBOUNCE_MS
      );
    }
    await this.ctx.storage.put("state", this.state);
    await this.ctx.storage.put("roster", Object.fromEntries(this.roster));
    await this.scheduleNextAlarm();
  }

  private async scheduleNextAlarm(): Promise<void> {
    const now = Date.now();
    const hasSockets = this.ctx.getWebSockets().length > 0;
    const candidates: number[] = [];
    if (this.state?.dirty && this.flushAt > 0) {
      candidates.push(Math.max(now + 250, this.flushAt));
    }
    if (hasSockets && this.state?.video) {
      candidates.push(now + TS_BROADCAST_MS);
    }
    if (candidates.length > 0) {
      await this.ctx.storage.setAlarm(Math.min(...candidates));
    }
  }

  private send(ws: WebSocket, type: string, data?: unknown): void {
    try {
      ws.send(encodeEvent(type, data));
    } catch {
      // Socket closed
    }
  }

  private broadcast(type: string, data?: unknown, excludeClientId?: string): void {
    const msg = encodeEvent(type, data);
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.getAttachment(ws);
      if (excludeClientId && att?.clientId === excludeClientId) continue;
      try {
        ws.send(msg);
      } catch {
        // Ignore dead sockets
      }
    }
  }

  private sendToClient(clientId: string, type: string, data?: unknown): void {
    const msg = encodeEvent(type, data);
    for (const ws of this.ctx.getWebSockets(clientId)) {
      try {
        ws.send(msg);
      } catch {
        // Ignore
      }
    }
  }

  private getRosterArray(): User[] {
    return Array.from(this.roster.values());
  }

  private getHostState(state: StoredRoomState): HostState {
    const sharer = this.getRosterArray().find((u) => u.isScreenShare);
    return {
      video: state.video,
      videoTS: state.videoTS,
      subtitle: state.subtitle,
      paused: state.paused,
      playbackRate: state.playbackRate,
      loop: state.loop,
      controller: sharer?.id,
    };
  }

  private roomMetaFor(state: StoredRoomState, att: SocketAttachment): RoomMeta {
    const meta: RoomMeta = {
      roomId: state.roomMeta.roomId,
      owner: state.roomMeta.owner,
      vanity: state.roomMeta.vanity,
      isChatDisabled: state.roomMeta.isChatDisabled,
      isSubRoom: state.roomMeta.isSubRoom,
      roomTitle: state.roomMeta.roomTitle,
      roomDescription: state.roomMeta.roomDescription,
      roomTitleColor: state.roomMeta.roomTitleColor,
      mediaPath: state.roomMeta.mediaPath,
      hasPassword: Boolean(state.roomMeta.hasPassword || state.roomMeta.password),
    };
    // Only send password to the authenticated room owner
    if (att.isOwner && state.roomMeta.password) {
      meta.password = state.roomMeta.password;
    }
    return meta;
  }

  private validateLock(state: StoredRoomState, att: SocketAttachment): boolean {
    if (!state.lock) return true;
    return Boolean(att.userId && att.userId === state.lock);
  }

  private validateOwner(state: StoredRoomState, att: SocketAttachment): boolean {
    return Boolean(att.userId && state.roomMeta.owner === att.userId);
  }

  private addSystemChat(
    state: StoredRoomState,
    att: SocketAttachment,
    cmd: string,
    msg?: string
  ): void {
    const chatMsg: ChatMessage = {
      id: att.clientId,
      cmd,
      msg,
      system: true,
      isSub: att.isSub,
      timestamp: new Date().toISOString(),
      videoTS: state.videoTS,
    };
    state.chat = [...state.chat.slice(-(MAX_CHAT_MESSAGES - 1)), chatMsg];
    this.broadcast("REC:chat", chatMsg);
  }

  private async cleanupHls(state: StoredRoomState): Promise<void> {
    if (state.hlsStreamId) {
      const oldId = state.hlsStreamId;
      state.hlsStreamId = null;
      this.ctx.waitUntil(
        deleteHlsPrefix(this.env.HLS_BUCKET, oldId).catch((e) =>
          console.error("[RoomDO] HLS cleanup failed:", e)
        )
      );
    }
  }

  private async cmdHost(
    state: StoredRoomState,
    att: SocketAttachment,
    rawUrl: string
  ): Promise<void> {
    const url = rawUrl.slice(0, 50_000);
    state.video = url;
    state.videoTS = 0;
    state.paused = false;
    state.subtitle = "";
    state.loop = false;
    state.playbackRate = 0;
    this.tsMap = {};
    this.preventTSUpdateUntil = Date.now() + 1000;

    if (
      state.hlsStreamId &&
      !url.includes(`/hls/${state.hlsStreamId}/`)
    ) {
      await this.cleanupHls(state);
    }

    if (!url.startsWith("screenshare://") && !url.startsWith("fileshare://")) {
      for (const user of this.roster.values()) {
        if (user.isScreenShare) {
          user.isScreenShare = false;
        }
      }
      this.broadcast("roster", this.getRosterArray());
    }

    this.broadcast("REC:host", this.getHostState(state));
    if (url) {
      this.addSystemChat(state, att, "host", url);
    } else if (state.playlist.length > 0) {
      await this.playlistNext(state, att, undefined);
    }
  }

  private async playlistNext(
    state: StoredRoomState,
    att: SocketAttachment,
    expectedUrl?: string
  ): Promise<void> {
    if (expectedUrl && state.video) {
      const curYt = extractYouTubeId(state.video);
      const expYt = extractYouTubeId(expectedUrl);
      if (expectedUrl !== state.video && !(curYt && expYt && curYt === expYt)) {
        return;
      }
    }
    const next = state.playlist.shift();
    if (!next) return;
    this.broadcast("playlist", state.playlist);
    await this.cmdHost(state, att, next.url);
  }

  private async syncToBackend(
    state: StoredRoomState,
    extra?: Record<string, unknown>
  ): Promise<{ ok: boolean; error?: string; roomMeta?: RoomMeta }> {
    // Prune nameMap/pictureMap to active roster + chat authors
    const keepIds = new Set<string>(this.roster.keys());
    for (const msg of state.chat) {
      keepIds.add(msg.id);
    }
    const prunedNames: StringDict = {};
    const prunedPics: StringDict = {};
    for (const id of keepIds) {
      if (state.nameMap[id]) prunedNames[id] = state.nameMap[id];
      if (state.pictureMap[id]) prunedPics[id] = state.pictureMap[id];
    }

    const res = await fetch(`${this.env.APP_ORIGIN}/api/internal/rooms/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.env.INTERNAL_SYNC_SECRET}`,
      },
      body: JSON.stringify({
        roomId: state.roomId,
        data: {
          video: state.video,
          videoTS: state.videoTS,
          paused: state.paused,
          subtitle: state.subtitle,
          loop: state.loop,
          playbackRate: state.playbackRate,
          lock: state.lock,
          playlist: state.playlist,
          chat: state.chat,
          nameMap: prunedNames,
          pictureMap: prunedPics,
        } satisfies RoomSnapshot,
        ...extra,
      }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      return { ok: false, error: errBody.error ?? "Sync failed" };
    }
    const json = (await res.json().catch(() => ({}))) as {
      roomMeta?: RoomMeta;
    };
    return { ok: true, roomMeta: json.roomMeta };
  }

  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get("Upgrade");
    if (upgradeHeader !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const claimsHeader = request.headers.get("X-Room-Claims");
    if (!claimsHeader) {
      return new Response("Missing claims", { status: 401 });
    }
    const claims = JSON.parse(claimsHeader) as RoomTokenClaims;
    const state = await this.ensureLoaded(claims.roomId);

    // Enforce capacity (reconnect-exempt)
    const maxCap = Number(
      state.roomMeta.isSubRoom
        ? this.env.ROOM_CAPACITY_SUB ?? "0"
        : this.env.ROOM_CAPACITY ?? "0"
    );
    if (
      maxCap > 0 &&
      !this.roster.has(claims.clientId) &&
      this.roster.size >= maxCap
    ) {
      return new Response("This room is full", { status: 403 });
    }

    // Kick any existing socket with the same clientId
    for (const oldWs of this.ctx.getWebSockets(claims.clientId)) {
      try {
        oldWs.close(4000, "Replaced by newer connection");
      } catch {
        // Ignore
      }
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    const attachment: SocketAttachment = {
      clientId: claims.clientId,
      userId: claims.userId,
      isSub: claims.isSub,
      isOwner:
        claims.isOwner ||
        Boolean(claims.userId && state.roomMeta.owner === claims.userId),
    };

    this.ctx.acceptWebSocket(server, [claims.clientId]);
    server.serializeAttachment(attachment);

    if (!this.roster.has(claims.clientId)) {
      this.roster.set(claims.clientId, { id: claims.clientId });
    }

    // Send initial state snapshot to newly joined socket
    this.send(server, "REC:host", this.getHostState(state));
    this.send(server, "REC:nameMap", state.nameMap);
    this.send(server, "REC:pictureMap", state.pictureMap);
    this.send(server, "REC:tsMap", this.tsMap);
    this.send(server, "REC:lock", state.lock);
    this.send(server, "chatinit", state.chat);
    this.send(server, "playlist", state.playlist);
    this.send(server, "REC:getRoomState", this.roomMetaFor(state, attachment));

    this.broadcast("roster", this.getRosterArray());
    await this.saveLocal(false);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    if (typeof message !== "string") return;
    const env = parseEnvelope(message);
    if (!env) return;
    const att = this.getAttachment(ws);
    if (!att) return;

    const roomId =
      this.state?.roomId ??
      (await this.ctx.storage.get<StoredRoomState>("state"))?.roomId;
    if (!roomId) return;
    const state = await this.ensureLoaded(roomId);

    const data = env.data;

    try {
      switch (env.type) {
        case "CMD:name": {
          if (typeof data !== "string") return;
          const trimmed = data.trim().slice(0, 50);
          if (!trimmed) return;
          state.nameMap[att.clientId] = trimmed;
          this.broadcast("REC:nameMap", state.nameMap);
          await this.saveLocal(true);
          break;
        }
        case "CMD:picture": {
          if (typeof data !== "string" || data.length > 10_000) return;
          state.pictureMap[att.clientId] = data;
          this.broadcast("REC:pictureMap", state.pictureMap);
          await this.saveLocal(true);
          break;
        }
        case "CMD:host": {
          if (!this.validateLock(state, att)) {
            this.send(ws, "errorMessage", "Room is locked");
            return;
          }
          if (typeof data !== "string") return;
          await this.cmdHost(state, att, data);
          await this.saveLocal(true);
          break;
        }
        case "CMD:play": {
          if (!this.validateLock(state, att)) return;
          state.paused = false;
          this.broadcast("REC:play", state.video, att.clientId);
          this.addSystemChat(state, att, "play");
          await this.saveLocal(true);
          break;
        }
        case "CMD:pause": {
          if (!this.validateLock(state, att)) return;
          state.paused = true;
          this.broadcast("REC:pause", undefined, att.clientId);
          this.addSystemChat(state, att, "pause");
          await this.saveLocal(true);
          break;
        }
        case "CMD:seek": {
          if (!this.validateLock(state, att)) return;
          if (typeof data !== "number" || !Number.isFinite(data)) return;
          const sharer = this.getRosterArray().find((u) => u.isScreenShare);
          if (sharer && sharer.id !== att.clientId) return;
          state.videoTS = data;
          this.broadcast("REC:seek", data, att.clientId);
          this.addSystemChat(state, att, "seek", String(data));
          await this.saveLocal(true);
          break;
        }
        case "CMD:playbackRate": {
          if (!this.validateLock(state, att)) return;
          if (
            typeof data !== "number" ||
            !Number.isFinite(data) ||
            data < 0 ||
            data > 16
          ) {
            return;
          }
          state.playbackRate = data;
          this.broadcast("REC:playbackRate", data);
          this.addSystemChat(state, att, "playbackRate", String(data));
          await this.saveLocal(true);
          break;
        }
        case "CMD:loop": {
          if (!this.validateLock(state, att)) return;
          if (typeof data !== "boolean") return;
          state.loop = data;
          this.broadcast("REC:loop", data);
          await this.saveLocal(true);
          break;
        }
        case "CMD:ts": {
          if (typeof data !== "number" || !Number.isFinite(data)) return;
          if (Date.now() < this.preventTSUpdateUntil) return;
          if (data < 0 || data > state.videoTS) {
            state.videoTS = data;
          }
          const now = Date.now();
          const drift = this.lastTsMapAt ? (now - this.lastTsMapAt) / 1000 : 0;
          this.tsMap[att.clientId] = data - drift + 1;
          await this.scheduleNextAlarm();
          break;
        }
        case "CMD:chat":
        case "CMD:chatV2": {
          if (state.roomMeta.isChatDisabled) return;
          let msgText = "";
          let replyToId: string | undefined;
          let replyToTimestamp: string | undefined;
          if (env.type === "CMD:chat") {
            if (typeof data !== "string") return;
            msgText = data;
          } else {
            const payload = data as {
              msg?: unknown;
              replyToId?: unknown;
              replyToTimestamp?: unknown;
            };
            if (!payload || typeof payload.msg !== "string") return;
            msgText = payload.msg;
            if (
              typeof payload.replyToId === "string" &&
              typeof payload.replyToTimestamp === "string"
            ) {
              replyToId = payload.replyToId;
              replyToTimestamp = payload.replyToTimestamp;
            }
          }
          msgText = msgText.trim().slice(0, 10_000);
          if (!msgText) return;

          const chatMsg: ChatMessage = {
            id: att.clientId,
            msg: msgText,
            isSub: att.isSub,
            timestamp: new Date().toISOString(),
            videoTS: state.videoTS,
          };
          if (replyToId && replyToTimestamp) {
            const target = state.chat.find(
              (m) => m.id === replyToId && m.timestamp === replyToTimestamp
            );
            if (target) {
              chatMsg.replyToId = target.id;
              chatMsg.replyToTimestamp = target.timestamp;
              chatMsg.replyToUserId = target.id;
              chatMsg.replyToMsg = (target.msg ?? "").slice(0, 200);
            }
          }
          state.chat = [...state.chat.slice(-(MAX_CHAT_MESSAGES - 1)), chatMsg];
          this.broadcast("REC:chat", chatMsg);
          await this.saveLocal(true);
          break;
        }
        case "CMD:addReaction":
        case "CMD:removeReaction": {
          const payload = data as {
            value?: unknown;
            msgId?: unknown;
            msgTimestamp?: unknown;
          };
          if (
            !payload ||
            typeof payload.value !== "string" ||
            payload.value.length === 0 ||
            payload.value.length > 8 ||
            typeof payload.msgId !== "string" ||
            typeof payload.msgTimestamp !== "string"
          ) {
            return;
          }
          const target = state.chat.find(
            (m) =>
              m.id === payload.msgId && m.timestamp === payload.msgTimestamp
          );
          if (!target) return;
          const reactions = { ...(target.reactions ?? {}) };
          const list = new Set(reactions[payload.value] ?? []);
          if (env.type === "CMD:addReaction") {
            list.add(att.clientId);
          } else {
            list.delete(att.clientId);
          }
          if (list.size > 0) {
            reactions[payload.value] = Array.from(list);
          } else {
            delete reactions[payload.value];
          }
          target.reactions = reactions;
          this.broadcast(
            env.type === "CMD:addReaction"
              ? "REC:addReaction"
              : "REC:removeReaction",
            {
              user: att.clientId,
              value: payload.value,
              msgId: payload.msgId,
              msgTimestamp: payload.msgTimestamp,
            }
          );
          await this.saveLocal(true);
          break;
        }
        case "CMD:joinVideo": {
          const user = this.roster.get(att.clientId);
          if (user) {
            user.isVideoChat = true;
            this.broadcast("roster", this.getRosterArray());
            await this.saveLocal(false);
          }
          break;
        }
        case "CMD:leaveVideo": {
          const user = this.roster.get(att.clientId);
          if (user) {
            user.isVideoChat = false;
            user.isMuted = false;
            user.isVideoMuted = false;
            this.broadcast("roster", this.getRosterArray());
            await this.saveLocal(false);
          }
          break;
        }
        case "CMD:userMute": {
          const user = this.roster.get(att.clientId);
          const payload = data as { isMuted?: unknown; isVideoMuted?: unknown };
          if (user && payload && typeof payload === "object") {
            if (typeof payload.isMuted === "boolean") {
              user.isMuted = payload.isMuted;
            }
            if (typeof payload.isVideoMuted === "boolean") {
              user.isVideoMuted = payload.isVideoMuted;
            }
            this.broadcast("roster", this.getRosterArray());
            await this.saveLocal(false);
          }
          break;
        }
        case "CMD:joinScreenShare": {
          if (!this.validateLock(state, att)) {
            this.send(ws, "errorMessage", "Room is locked");
            return;
          }
          const payload = data as {
            file?: boolean;
            relay?: boolean;
            direct?: boolean;
          };
          const existingSharer = this.getRosterArray().find(
            (u) => u.isScreenShare
          );
          if (existingSharer && existingSharer.id !== att.clientId) {
            this.send(ws, "errorMessage", "Someone is already sharing");
            return;
          }
          if ((payload?.relay || payload?.direct) && !att.isSub) {
            this.send(
              ws,
              "errorMessage",
              "WatchParty Plus is required for relay or direct sharing"
            );
            return;
          }
          const user = this.roster.get(att.clientId);
          if (user) user.isScreenShare = true;

          const scheme = payload?.file ? "fileshare" : "screenshare";
          let url = `${scheme}://${att.clientId}`;

          if (payload?.relay) {
            await this.cleanupHls(state);
            const streamId = crypto.randomUUID().replace(/-/g, "");
            state.hlsStreamId = streamId;
            const publishToken = await signJwt(
              { streamId, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12 },
              this.env.ROOM_TOKEN_SECRET
            );
            const masterUrl = `${this.env.WORKER_ORIGIN}/hls/${streamId}/master.m3u8`;
            url = `${scheme}://${att.clientId}@${masterUrl}`;
            this.send(ws, "REC:hlsPublishToken", {
              streamId,
              publishToken,
              masterUrl,
            });
          } else if (payload?.file && payload?.direct) {
            url = `${scheme}://${att.clientId}#direct`;
          }

          this.broadcast("roster", this.getRosterArray());
          await this.cmdHost(state, att, url);
          await this.saveLocal(true);
          break;
        }
        case "CMD:leaveScreenShare": {
          const sharer = this.getRosterArray().find((u) => u.isScreenShare);
          if (!sharer || sharer.id !== att.clientId) return;
          sharer.isScreenShare = false;
          await this.cleanupHls(state);
          this.broadcast("roster", this.getRosterArray());
          await this.cmdHost(state, att, "");
          await this.saveLocal(true);
          break;
        }
        case "CMD:subtitle": {
          if (!this.validateLock(state, att)) return;
          if (typeof data !== "string" || data.length > 10_000) return;
          state.subtitle = data;
          this.broadcast("REC:subtitle", data);
          await this.saveLocal(true);
          break;
        }
        case "CMD:lock": {
          if (!this.validateLock(state, att) && !this.validateOwner(state, att)) {
            this.send(ws, "errorMessage", "Only the room owner can unlock");
            return;
          }
          const payload = data as { locked?: boolean };
          if (!payload || typeof payload.locked !== "boolean") return;
          if (payload.locked && !att.userId) {
            this.send(ws, "errorMessage", "Sign in to lock the room");
            return;
          }
          state.lock = payload.locked ? att.userId! : "";
          this.broadcast("REC:lock", state.lock);
          this.addSystemChat(state, att, payload.locked ? "lock" : "unlock");
          await this.saveLocal(true);
          break;
        }
        case "CMD:askHost": {
          this.send(ws, "REC:host", this.getHostState(state));
          break;
        }
        case "CMD:getRoomState": {
          this.send(ws, "REC:getRoomState", this.roomMetaFor(state, att));
          break;
        }
        case "CMD:setRoomOwner": {
          if (!att.userId) {
            this.send(ws, "errorMessage", "Sign in to manage permanent rooms");
            return;
          }
          if (state.roomMeta.owner && state.roomMeta.owner !== att.userId) {
            this.send(ws, "errorMessage", "Only the room owner can do this");
            return;
          }
          const payload = data as { undo?: boolean };
          const result = await this.syncToBackend(state, {
            action: payload?.undo ? "unsetOwner" : "setOwner",
            actorUserId: att.userId,
            actorIsSub: att.isSub,
          });
          if (!result.ok) {
            this.send(ws, "errorMessage", result.error ?? "Failed to update room");
            return;
          }
          if (result.roomMeta) {
            state.roomMeta = result.roomMeta;
            att.isOwner = Boolean(
              att.userId && state.roomMeta.owner === att.userId
            );
            ws.serializeAttachment(att);
          }
          for (const sock of this.ctx.getWebSockets()) {
            const sAtt = this.getAttachment(sock);
            if (sAtt) {
              sAtt.isOwner = Boolean(
                sAtt.userId && state.roomMeta.owner === sAtt.userId
              );
              sock.serializeAttachment(sAtt);
              this.send(sock, "REC:getRoomState", this.roomMetaFor(state, sAtt));
            }
          }
          this.send(
            ws,
            "successMessage",
            payload?.undo
              ? "Room is no longer permanent"
              : "Room is now permanent!"
          );
          await this.saveLocal(false);
          break;
        }
        case "CMD:setRoomState": {
          if (!this.validateOwner(state, att)) {
            this.send(ws, "errorMessage", "Only the room owner can edit settings");
            return;
          }
          const payload = (data ?? {}) as Record<string, unknown>;
          const patch: Record<string, unknown> = {};
          if (typeof payload.password === "string") {
            patch.password = payload.password.slice(0, 100);
          }
          if (typeof payload.isChatDisabled === "boolean") {
            patch.isChatDisabled = payload.isChatDisabled;
          }
          if (typeof payload.mediaPath === "string") {
            patch.mediaPath = payload.mediaPath.slice(0, 1000);
          }
          if (att.isSub) {
            if (typeof payload.vanity === "string") {
              patch.vanity = payload.vanity.trim().slice(0, 100);
            }
            if (typeof payload.roomTitle === "string") {
              patch.roomTitle = payload.roomTitle.slice(0, 50);
            }
            if (typeof payload.roomDescription === "string") {
              patch.roomDescription = payload.roomDescription.slice(0, 120);
            }
            if (
              typeof payload.roomTitleColor === "string" &&
              (payload.roomTitleColor === "" ||
                HEX_COLOR_RE.test(payload.roomTitleColor))
            ) {
              patch.roomTitleColor = payload.roomTitleColor;
            }
          }
          const result = await this.syncToBackend(state, {
            action: "updateMeta",
            actorUserId: att.userId,
            actorIsSub: att.isSub,
            patch,
          });
          if (!result.ok) {
            this.send(ws, "errorMessage", result.error ?? "Failed to save settings");
            return;
          }
          if (result.roomMeta) {
            state.roomMeta = result.roomMeta;
          }
          for (const sock of this.ctx.getWebSockets()) {
            const sAtt = this.getAttachment(sock);
            if (sAtt) {
              this.send(sock, "REC:getRoomState", this.roomMetaFor(state, sAtt));
            }
          }
          this.send(ws, "successMessage", "Room settings saved");
          await this.saveLocal(false);
          break;
        }
        case "CMD:playlistNext": {
          if (!this.validateLock(state, att)) return;
          await this.playlistNext(
            state,
            att,
            typeof data === "string" ? data : undefined
          );
          await this.saveLocal(true);
          break;
        }
        case "CMD:playlistAdd": {
          if (!this.validateLock(state, att)) return;
          if (typeof data !== "string" || !data.trim()) return;
          const url = data.trim().slice(0, 5000);
          let item: PlaylistVideo = {
            url,
            name: url,
            duration: 0,
            type: extractYouTubeId(url) ? "youtube" : "file",
          };
          if (item.type === "youtube") {
            try {
              const res = await fetch(
                `${this.env.APP_ORIGIN}/api/youtube?q=${encodeURIComponent(url)}`
              );
              if (res.ok) {
                const items = (await res.json()) as PlaylistVideo[];
                if (items[0]) {
                  item = { ...items[0], url };
                }
              }
            } catch {
              // Fall back to raw URL
            }
          }
          state.playlist.push(item);
          this.broadcast("playlist", state.playlist);
          this.addSystemChat(state, att, "playlistAdd", item.name);
          if (!state.video) {
            await this.playlistNext(state, att, undefined);
          }
          await this.saveLocal(true);
          break;
        }
        case "CMD:playlistMove": {
          if (!this.validateLock(state, att)) return;
          const payload = data as { index?: unknown; toIndex?: unknown };
          if (
            !payload ||
            !Number.isInteger(payload.index) ||
            !Number.isInteger(payload.toIndex)
          ) {
            return;
          }
          const from = payload.index as number;
          const to = payload.toIndex as number;
          if (
            from < 0 ||
            from >= state.playlist.length ||
            to < 0 ||
            to >= state.playlist.length
          ) {
            return;
          }
          const [moved] = state.playlist.splice(from, 1);
          state.playlist.splice(to, 0, moved);
          this.broadcast("playlist", state.playlist);
          await this.saveLocal(true);
          break;
        }
        case "CMD:playlistDelete": {
          if (!this.validateLock(state, att)) return;
          if (
            !Number.isInteger(data) ||
            (data as number) < 0 ||
            (data as number) >= state.playlist.length
          ) {
            return;
          }
          state.playlist.splice(data as number, 1);
          this.broadcast("playlist", state.playlist);
          await this.saveLocal(true);
          break;
        }
        case "CMD:kickUser": {
          if (!this.validateOwner(state, att)) return;
          const payload = data as { userToBeKicked?: unknown };
          if (!payload || typeof payload.userToBeKicked !== "string") return;
          const targetId = payload.userToBeKicked;
          for (const targetWs of this.ctx.getWebSockets(targetId)) {
            this.send(targetWs, "kicked");
            try {
              targetWs.close(4001, "Kicked by room owner");
            } catch {
              // Ignore
            }
          }
          this.roster.delete(targetId);
          delete this.tsMap[targetId];
          this.broadcast("roster", this.getRosterArray());
          await this.saveLocal(false);
          break;
        }
        case "CMD:deleteChatMessages": {
          if (!this.validateOwner(state, att)) return;
          const payload = (data ?? {}) as {
            author?: string;
            timestamp?: string;
          };
          if (!payload.author && !payload.timestamp) {
            state.chat = [];
          } else if (payload.author && !payload.timestamp) {
            state.chat = state.chat.filter((m) => m.id !== payload.author);
          } else {
            state.chat = state.chat.filter(
              (m) =>
                !(
                  m.id === payload.author && m.timestamp === payload.timestamp
                )
            );
          }
          this.broadcast("chatinit", state.chat);
          await this.saveLocal(true);
          break;
        }
        case "signal":
        case "signalSS": {
          const payload = data as {
            to?: unknown;
            msg?: unknown;
            sharer?: boolean;
          };
          if (!payload || typeof payload.to !== "string") return;
          this.sendToClient(payload.to, env.type, {
            from: att.clientId,
            msg: payload.msg,
            sharer: payload.sharer,
          });
          break;
        }
        default:
          break;
      }
    } catch (err) {
      console.error("[RoomDO] Error handling message:", env.type, err);
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = this.getAttachment(ws);
    if (!att) return;
    // Only remove if no newer socket replaced this clientId
    const remaining = this.ctx
      .getWebSockets(att.clientId)
      .filter((s) => s !== ws);
    if (remaining.length === 0) {
      this.roster.delete(att.clientId);
      delete this.tsMap[att.clientId];
      this.broadcast("roster", this.getRosterArray());
    }
    if (this.ctx.getWebSockets().filter((s) => s !== ws).length === 0 && this.state) {
      this.flushAt = Date.now() + 250;
    }
    await this.saveLocal(false);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    const state =
      this.state ?? (await this.ctx.storage.get<StoredRoomState>("state"));
    if (!state) return;
    this.state = state;

    const now = Date.now();
    const sockets = this.ctx.getWebSockets();

    if (sockets.length > 0 && state.video && now - this.lastTsMapAt >= 900) {
      this.lastTsMapAt = now;
      this.broadcast("REC:tsMap", this.tsMap);
    }

    if (state.dirty && now >= this.flushAt) {
      try {
        const res = await this.syncToBackend(state);
        if (res.ok) {
          state.dirty = false;
          this.flushAt = 0;
          await this.ctx.storage.put("state", state);
        } else {
          this.flushAt = now + 15_000;
        }
      } catch (err) {
        console.error("[RoomDO] Alarm sync failed:", err);
        this.flushAt = now + 15_000;
      }
    }

    await this.scheduleNextAlarm();
  }
}
