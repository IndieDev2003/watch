"use client";

import { encodeEvent, parseEnvelope, type ClientEventMap, type ServerEventMap } from "@shared/protocol";
import type { RoomMeta, RoomSnapshot } from "@shared/types";

export type ConnectionState = "connecting" | "connected" | "reconnecting" | "error";

export interface RoomClientOptions {
  roomId: string;
  clientId: string;
  sessionId: string;
  password?: string;
  onStatusChange?: (status: ConnectionState, error?: string) => void;
  onTokenMeta?: (meta: RoomMeta | null, snapshot: RoomSnapshot | null) => void;
}

type EventHandler = (data: unknown) => void;

export class RoomWsClient {
  private ws: WebSocket | null = null;
  private listeners: Map<string, Set<EventHandler>> = new Map();
  private closedManually = false;
  private reconnectDelay = 1000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private opts: RoomClientOptions;

  constructor(opts: RoomClientOptions) {
    this.opts = opts;
  }

  public on<K extends keyof ServerEventMap>(
    event: K,
    handler: (data: ServerEventMap[K]) => void
  ): () => void {
    const set = this.listeners.get(event) ?? new Set();
    set.add(handler as EventHandler);
    this.listeners.set(event, set);
    return () => {
      set.delete(handler as EventHandler);
    };
  }

  private dispatch(type: string, data: unknown): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const handler of set) {
      handler(data);
    }
  }

  public emit<K extends keyof ClientEventMap>(
    event: K,
    ...args: ClientEventMap[K] extends undefined ? [] : [ClientEventMap[K]]
  ): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(encodeEvent(event, args[0]));
  }

  public async connect(): Promise<void> {
    this.closedManually = false;
    this.opts.onStatusChange?.(
      this.reconnectDelay > 1000 ? "reconnecting" : "connecting"
    );

    try {
      const res = await fetch("/api/rooms/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: this.opts.roomId,
          clientId: this.opts.clientId,
          sessionId: this.opts.sessionId,
          password: this.opts.password,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        this.opts.onStatusChange?.("error", body.error ?? "Failed to join room");
        return;
      }
      const tokenResp = (await res.json()) as {
        token: string;
        wsUrl: string;
        roomMeta: RoomMeta | null;
        initialSnapshot: RoomSnapshot | null;
      };
      this.opts.onTokenMeta?.(tokenResp.roomMeta, tokenResp.initialSnapshot);

      const url = `${tokenResp.wsUrl}?token=${encodeURIComponent(tokenResp.token)}`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener("open", () => {
        this.reconnectDelay = 1000;
        this.opts.onStatusChange?.("connected");
        this.startPing();
      });

      ws.addEventListener("message", (evt) => {
        if (typeof evt.data !== "string") return;
        if (evt.data === "pong") return;
        const env = parseEnvelope(evt.data);
        if (!env) return;
        this.dispatch(env.type, env.data);
      });

      ws.addEventListener("close", (evt) => {
        this.stopPing();
        this.ws = null;
        if (this.closedManually) return;
        if (evt.code === 4001) {
          this.opts.onStatusChange?.("error", "kicked");
          return;
        }
        if (evt.code === 4000) {
          this.opts.onStatusChange?.(
            "error",
            "Opened in another tab or window"
          );
          return;
        }
        this.opts.onStatusChange?.("reconnecting");
        this.scheduleReconnect();
      });

      ws.addEventListener("error", () => {
        // close event follows and handles reconnect
      });
    } catch {
      if (!this.closedManually) {
        this.opts.onStatusChange?.("reconnecting");
        this.scheduleReconnect();
      }
    }
  }

  public setPassword(password: string): void {
    this.opts.password = password;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, 10_000);
    this.reconnectTimer = setTimeout(() => {
      void this.connect();
    }, delay);
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send("ping");
      }
    }, 30_000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public disconnect(): void {
    this.closedManually = true;
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
