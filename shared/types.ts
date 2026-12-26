export type StringDict = Record<string, string>;
export type NumberDict = Record<string, number>;
export type BooleanDict = Record<string, boolean>;

export interface User {
  id: string;
  isVideoChat?: boolean;
  isMuted?: boolean;
  isVideoMuted?: boolean;
  isScreenShare?: boolean;
}

export interface Reaction {
  user: string;
  value: string;
  msgId: string;
  msgTimestamp: string;
}

export interface ChatPayload {
  msg: string;
  replyToId?: string;
  replyToTimestamp?: string;
}

export interface ChatMessageBase {
  id: string;
  cmd?: string;
  msg?: string;
  system?: boolean;
  isSub?: boolean;
  replyToId?: string;
  replyToTimestamp?: string;
  replyToUserId?: string;
  replyToMsg?: string;
}

export interface ChatMessage extends ChatMessageBase {
  timestamp: string;
  videoTS?: number;
  reactions?: Record<string, string[]>;
}

export interface Settings {
  disableChatSound?: boolean;
}

export interface PlaylistVideo {
  url: string;
  name: string;
  img?: string;
  channel?: string;
  duration: number;
  type: string;
}

export interface SearchResult extends PlaylistVideo {
  size?: string | number;
  seeders?: string;
  magnet?: string;
  type: "youtube" | "file" | "magnet";
  url: string;
  name: string;
  duration: number;
}

export interface HostState {
  video: string;
  videoTS: number;
  subtitle: string;
  paused: boolean;
  controller?: string;
  playbackRate: number;
  loop: boolean;
}

export interface RoomMeta {
  roomId: string;
  owner: string | null;
  vanity: string | null;
  isChatDisabled: boolean;
  isSubRoom: boolean;
  roomTitle: string | null;
  roomDescription: string | null;
  roomTitleColor: string | null;
  mediaPath: string | null;
  password?: string | null;
  hasPassword?: boolean;
}

export interface RoomSnapshot {
  video: string;
  videoTS: number;
  paused: boolean;
  subtitle: string;
  loop: boolean;
  playbackRate: number;
  lock: string;
  playlist: PlaylistVideo[];
  chat: ChatMessage[];
  nameMap: StringDict;
  pictureMap: StringDict;
}

export interface RoomTokenClaims {
  roomId: string;
  clientId: string;
  userId: string | null;
  isSub: boolean;
  isOwner: boolean;
  exp: number;
}

export interface HlsTokenClaims {
  streamId: string;
  exp: number;
}

export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceServersResponse {
  iceServers: IceServer[];
}

export interface OwnedRoomSummary {
  roomId: string;
  vanity: string | null;
  password: string | null;
  roomTitle: string | null;
}

export interface StatsResponse {
  timestamp: string;
  dbSizeBytes?: number;
  redisMemoryBytes?: number;
  counts: Record<string, number>;
  rooms: Array<{
    roomId: string;
    owner: string | null;
    vanity: string | null;
    isSubRoom: boolean;
    video: string;
    lastUpdateTime: string;
  }>;
  totalRooms: number;
  permanentRooms: number;
  activeSubscribers: number;
  activeUsers24h: number;
}

export interface TimeSeriesEntry {
  timestamp: string;
  totalRooms: number;
  permanentRooms: number;
  activeSubscribers: number;
  activeUsers24h: number;
  counts: Record<string, number>;
}
