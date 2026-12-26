"use client";

import type { IceServer, PlaylistVideo, SearchResult, Settings } from "@shared/types";
import { cyrb53 } from "./hash";
import { MD5 } from "./md5";

export function formatTimestamp(input: number): string {
  if (!Number.isFinite(input) || input < 0) return "0:00";
  const totalSeconds = Math.floor(input);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!bytesPerSec) return "0 B/s";
  const units = ["B/s", "KB/s", "MB/s", "GB/s"];
  const idx = Math.min(
    Math.floor(Math.log(bytesPerSec) / Math.log(1024)),
    units.length - 1
  );
  return `${(bytesPerSec / 1024 ** idx).toFixed(1)} ${units[idx]}`;
}

export function formatSize(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  return `${(bytes / 1024 ** idx).toFixed(1)} ${units[idx]}`;
}

export function getColorForString(str: string): string {
  const hash = cyrb53(str);
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 65%, 62%)`;
}

export function isYouTube(url: string): boolean {
  return /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url);
}

export function isHttp(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

export function isMagnet(url: string): boolean {
  return /^magnet:\?/i.test(url);
}

export function isHls(url: string): boolean {
  return /\.m3u8(\?|$|#)/i.test(url) && !isScreenShare(url) && !isFileShare(url);
}

export function isDash(url: string): boolean {
  return /\.mpd(\?|$|#)/i.test(url);
}

export function isScreenShare(url: string): boolean {
  return url.startsWith("screenshare://");
}

export function isFileShare(url: string): boolean {
  return url.startsWith("fileshare://");
}

export function isDirectVideoUrl(url: string): boolean {
  return (
    isHttp(url) &&
    !isYouTube(url) &&
    !isHls(url) &&
    !isDash(url) &&
    !isScreenShare(url) &&
    !isFileShare(url) &&
    !url.includes("/stream?torrent=")
  );
}

export function getRelayMasterUrl(url: string): string | null {
  const atIndex = url.indexOf("@");
  if (atIndex === -1) return null;
  const candidate = url.slice(atIndex + 1);
  return candidate.startsWith("http") ? candidate : null;
}

export function isDirectFileShareUrl(url: string): boolean {
  return isFileShare(url) && url.endsWith("#direct");
}

export function getSharerIdFromUrl(url: string): string {
  const stripped = url.replace(/^(screenshare|fileshare):\/\//, "");
  return stripped.split(/[@#]/)[0];
}

export function pickSingleLargeFile<T extends { name: string; length?: number; size?: number }>(
  files: T[]
): T | null {
  const threshold = 10 * 1024 * 1024;
  const large = files.filter((f) => (f.length ?? f.size ?? 0) >= threshold);
  return large.length === 1 ? large[0] : null;
}

export function decodeEntities(html: string): string {
  if (typeof document === "undefined") return html;
  const el = document.createElement("textarea");
  el.innerHTML = html;
  return el.value;
}

export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  wait = 300
): (...args: Parameters<T>) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: Parameters<T>) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function isMobile(): boolean {
  return typeof window !== "undefined" && window.screen.width <= 600;
}

export function calculateMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function isEmojiString(str: string): boolean {
  const trimmed = str.trim();
  if (!trimmed || trimmed.length > 16) return false;
  return /^(\p{Extended_Pictographic}|\u200d|\ufe0f|\s)+$/u.test(trimmed);
}

export function createUuid(): string {
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getOrCreateClientId(): string {
  if (typeof window === "undefined") return createUuid();
  let id = localStorage.getItem("watchparty-clientid");
  if (!id) {
    id = createUuid();
    localStorage.setItem("watchparty-clientid", id);
  }
  return id;
}

export function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return createUuid();
  let id = localStorage.getItem("watchparty-sessionid");
  if (!id || id.length < 16) {
    id = createUuid() + createUuid();
    localStorage.setItem("watchparty-sessionid", id);
  }
  return id;
}

export function getSavedPasswords(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("watchparty-passwords") ?? "{}");
  } catch {
    return {};
  }
}

export function saveRoomPassword(roomId: string, password: string): void {
  if (typeof window === "undefined") return;
  const key = roomId.startsWith("/") ? roomId : `/${roomId}`;
  const all = getSavedPasswords();
  all[key] = password;
  localStorage.setItem("watchparty-passwords", JSON.stringify(all));
}

export function getLocalSettings(): Settings {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("watchparty-setting") ?? "{}");
  } catch {
    return {};
  }
}

export function saveLocalSettings(settings: Settings): void {
  if (typeof window === "undefined") return;
  localStorage.setItem("watchparty-setting", JSON.stringify(settings));
}

export async function testAutoplay(): Promise<boolean> {
  try {
    const canAutoplay = (await import("can-autoplay")).default;
    const res = await canAutoplay.video();
    return res.result;
  } catch {
    return true;
  }
}

export function openFileSelector(accept = "*/*"): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

let cachedIceRoomId = "";
let cachedIce: { servers: IceServer[]; expiresAt: number } | null = null;

export function setIceServersRoomId(roomId: string): void {
  if (cachedIceRoomId !== roomId) {
    cachedIceRoomId = roomId;
    cachedIce = null;
  }
}

export async function getIceServers(): Promise<RTCIceServer[]> {
  if (cachedIce && Date.now() < cachedIce.expiresAt) {
    return cachedIce.servers as RTCIceServer[];
  }
  try {
    const res = await fetch(
      `/api/ice-servers?roomId=${encodeURIComponent(cachedIceRoomId)}`
    );
    if (res.ok) {
      const data = (await res.json()) as { iceServers?: IceServer[] };
      if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
        cachedIce = {
          servers: data.iceServers,
          expiresAt: Date.now() + 55 * 60 * 1000,
        };
        return data.iceServers as RTCIceServer[];
      }
    }
  } catch {
    // Fallback to public STUN
  }
  return [
    {
      urls: [
        "stun:stun.cloudflare.com:3478",
        "stun:stun.l.google.com:19302",
      ],
    },
  ];
}

export async function getYouTubeResults(query: string): Promise<PlaylistVideo[]> {
  const res = await fetch(`/api/youtube?q=${encodeURIComponent(query)}`);
  if (!res.ok) return [];
  return (await res.json()) as PlaylistVideo[];
}

export async function getMediaPathResults(
  mediaPath: string
): Promise<PlaylistVideo[]> {
  try {
    if (mediaPath.includes("list=")) {
      const listId = new URL(mediaPath).searchParams.get("list");
      if (listId) {
        const res = await fetch(
          `/api/youtube/playlist/${encodeURIComponent(listId)}`
        );
        if (res.ok) return (await res.json()) as PlaylistVideo[];
      }
    }
    const res = await fetch(mediaPath);
    if (!res.ok) return [];
    const text = await res.text();
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => isHttp(line) || isMagnet(line))
      .map((url) => ({
        url,
        name: url.split("/").pop() || url,
        duration: 0,
        type: isMagnet(url) ? "magnet" : isYouTube(url) ? "youtube" : "file",
      }));
  } catch {
    return [];
  }
}

export async function getStreamPathResults(
  streamPath: string,
  query: string
): Promise<SearchResult[]> {
  if (!streamPath || !query.trim()) return [];
  const res = await fetch(
    `${streamPath}/data?torrent=${encodeURIComponent(query)}`
  );
  if (!res.ok) return [];
  return (await res.json()) as SearchResult[];
}

export function getGravatarUrl(emailOrId: string, fallback = "identicon"): string {
  const hash = MD5.hash(emailOrId.trim().toLowerCase());
  return `https://www.gravatar.com/avatar/${hash}?d=${fallback}&s=80`;
}

export async function createNewRoom(video?: string): Promise<string> {
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(video ? { video } : {}),
  });
  if (!res.ok) {
    throw new Error("Failed to create room");
  }
  const data = (await res.json()) as { name: string };
  return data.name.replace(/^\/+/, "");
}
