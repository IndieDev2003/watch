import type {
  ChatMessage,
  ChatPayload,
  HostState,
  NumberDict,
  PlaylistVideo,
  Reaction,
  RoomMeta,
  StringDict,
  User,
} from "./types";

export interface SignalPayload {
  to: string;
  msg: Record<string, unknown>;
  sharer?: boolean;
}

export interface IncomingSignalPayload {
  from: string;
  msg: Record<string, unknown>;
  sharer?: boolean;
}

export interface JoinScreenSharePayload {
  file: boolean;
  relay?: boolean;
  direct?: boolean;
}

export interface SetRoomStatePayload {
  password?: string;
  isChatDisabled?: boolean;
  mediaPath?: string;
  vanity?: string;
  roomTitle?: string;
  roomDescription?: string;
  roomTitleColor?: string;
}

export interface ClientEventMap {
  "CMD:name": string;
  "CMD:picture": string;
  "CMD:host": string;
  "CMD:play": undefined;
  "CMD:pause": undefined;
  "CMD:seek": number;
  "CMD:playbackRate": number;
  "CMD:loop": boolean;
  "CMD:ts": number;
  "CMD:chat": string;
  "CMD:chatV2": ChatPayload;
  "CMD:addReaction": Omit<Reaction, "user">;
  "CMD:removeReaction": Omit<Reaction, "user">;
  "CMD:joinVideo": undefined;
  "CMD:leaveVideo": undefined;
  "CMD:userMute": { isMuted?: boolean; isVideoMuted?: boolean };
  "CMD:joinScreenShare": JoinScreenSharePayload;
  "CMD:leaveScreenShare": undefined;
  "CMD:subtitle": string;
  "CMD:lock": { locked: boolean };
  "CMD:askHost": undefined;
  "CMD:getRoomState": undefined;
  "CMD:setRoomOwner": { undo?: boolean };
  "CMD:setRoomState": SetRoomStatePayload;
  "CMD:playlistNext": string | undefined;
  "CMD:playlistAdd": string;
  "CMD:playlistMove": { index: number; toIndex: number };
  "CMD:playlistDelete": number;
  "CMD:kickUser": { userToBeKicked: string };
  "CMD:deleteChatMessages": { author?: string; timestamp?: string };
  signal: SignalPayload;
  signalSS: SignalPayload;
}

export interface ServerEventMap {
  "REC:host": HostState;
  "REC:play": string;
  "REC:pause": undefined;
  "REC:seek": number;
  "REC:playbackRate": number;
  "REC:loop": boolean;
  "REC:tsMap": NumberDict;
  "REC:nameMap": StringDict;
  "REC:pictureMap": StringDict;
  "REC:lock": string;
  "REC:chat": ChatMessage;
  "REC:addReaction": Reaction;
  "REC:removeReaction": Reaction;
  "REC:subtitle": string;
  "REC:hlsPublishToken": { streamId: string; publishToken: string; masterUrl: string };
  "REC:getRoomState": RoomMeta;
  chatinit: ChatMessage[];
  playlist: PlaylistVideo[];
  roster: User[];
  signal: IncomingSignalPayload;
  signalSS: IncomingSignalPayload;
  kicked: undefined;
  errorMessage: string;
  successMessage: string;
}

export type WireEnvelope<
  T extends string = string,
  D = unknown,
> = D extends undefined ? { type: T } : { type: T; data: D };

export type ClientEvent = {
  [K in keyof ClientEventMap]: ClientEventMap[K] extends undefined
    ? { type: K; data?: undefined }
    : { type: K; data: ClientEventMap[K] };
}[keyof ClientEventMap];

export type ServerEvent = {
  [K in keyof ServerEventMap]: ServerEventMap[K] extends undefined
    ? { type: K; data?: undefined }
    : { type: K; data: ServerEventMap[K] };
}[keyof ServerEventMap];

export function encodeEvent(type: string, data?: unknown): string {
  if (data === undefined) {
    return JSON.stringify({ type });
  }
  return JSON.stringify({ type, data });
}

export function parseEnvelope(
  raw: string
): { type: string; data?: unknown } | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === "object" &&
      "type" in parsed &&
      typeof (parsed as { type: unknown }).type === "string"
    ) {
      return parsed as { type: string; data?: unknown };
    }
    return null;
  } catch {
    return null;
  }
}
