"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  FileVideo,
  ListMusic,
  Lock,
  MonitorUp,
  Settings,
  Share2,
  Unlock,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";
import type Hls from "hls.js";
import type { MediaPlayerClass } from "dashjs";
import type {
  ChatMessage,
  ChatPayload,
  HostState,
  NumberDict,
  PlaylistVideo,
  RoomMeta,
  SearchResult,
  StringDict,
  User,
} from "@shared/types";
import { TopBar } from "@/components/layout/TopBar";
import { AnnounceBanner } from "@/components/layout/AnnounceBanner";
import { useMetadata } from "@/components/providers/MetadataProvider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ErrorModal } from "@/components/modals/ErrorModal";
import { FileShareModal } from "@/components/modals/FileShareModal";
import { InviteModal } from "@/components/modals/InviteModal";
import { MultiStreamModal, type StreamFileOption } from "@/components/modals/MultiStreamModal";
import { PasswordModal } from "@/components/modals/PasswordModal";
import { ScreenShareModal } from "@/components/modals/ScreenShareModal";
import { SettingsModal } from "@/components/modals/SettingsModal";
import { SubtitleModal } from "@/components/modals/SubtitleModal";
import {
  ClientTranscoder,
  isClientTranscodeSupported,
} from "@/utils/clientTranscode";
import { HlsPublisher } from "@/utils/hlsPublisher";
import type { AudioTrackInfo } from "@/utils/mediaTracks";
import {
  P2P_RANGE_CHANNEL,
  P2PRangeClient,
  P2PRangeServer,
} from "@/utils/p2pRangeShare";
import { WebRTCPeer, type SignalMessage } from "@/utils/webrtcPeer";
import {
  calculateMedian,
  formatSize,
  formatSpeed,
  getLocalSettings,
  getOrCreateClientId,
  getOrCreateSessionId,
  getRelayMasterUrl,
  getSavedPasswords,
  getSharerIdFromUrl,
  isDash,
  isDirectFileShareUrl,
  isDirectVideoUrl,
  isFileShare,
  isHls,
  isMagnet,
  isMobile,
  isScreenShare,
  isYouTube,
  openFileSelector,
  pickSingleLargeFile,
  setIceServersRoomId,
  getIceServers,
  testAutoplay,
} from "@/utils/mediaUtils";
import { Chat } from "./Chat";
import { ChatVideoCard } from "./ChatVideoCard";
import { ComboBox } from "./ComboBox";
import { Controls } from "./Controls";
import { HTML } from "./HTMLPlayer";
import type { Player } from "./Player";
import { SearchComponent } from "./SearchComponent";
import { VideoChat } from "./VideoChat";
import { RoomWsClient, type ConnectionState } from "./wsClient";
import { YouTube } from "./YouTubePlayer";

declare global {
  interface Window {
    YT?: typeof YT;
    onYouTubeIframeAPIReady?: () => void;
    chrome?: unknown;
  }
}

function mungeAnswerSdp(sdp: string): string {
  let out = sdp.replace(/a=extmap-allow-mixed\r?\n/g, "");
  out = out.replace(
    /a=fmtp:(\d+) (.*minptime=10.*)/g,
    (_m, pt: string, params: string) => {
      if (params.includes("stereo=")) return `a=fmtp:${pt} ${params}`;
      return `a=fmtp:${pt} ${params};stereo=1;maxaveragebitrate=510000`;
    }
  );
  return out;
}

function stripExtmap(sdp: string): string {
  return sdp.replace(/a=extmap-allow-mixed\r?\n/g, "");
}

export function RoomApp({
  roomId,
  vanity,
}: {
  roomId?: string;
  vanity?: string;
}) {
  const { user, streamPath } = useMetadata();
  const [resolvedRoomId, setResolvedRoomId] = useState(roomId ?? "");
  const [clientId] = useState(() => getOrCreateClientId());
  const [sessionId] = useState(() => getOrCreateSessionId());

  const [connStatus, setConnStatus] = useState<ConnectionState>("connecting");
  const [errorMsg, setErrorMsg] = useState("");
  const [passwordOpen, setPasswordOpen] = useState(false);

  const [roomMeta, setRoomMeta] = useState<RoomMeta | null>(null);
  const [roomMedia, setRoomMedia] = useState("");
  const [roomLock, setRoomLock] = useState("");
  const [roomPlaybackRate, setRoomPlaybackRate] = useState(0);
  const [loop, setLoop] = useState(false);
  const [paused, setPaused] = useState(false);
  const [subtitle, setSubtitle] = useState("");
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [playlist, setPlaylist] = useState<PlaylistVideo[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [nameMap, setNameMap] = useState<StringDict>({});
  const [pictureMap, setPictureMap] = useState<StringDict>({});
  const [roster, setRoster] = useState<User[]>([]);
  const [tsMap, setTsMap] = useState<NumberDict>({});

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [timeRanges, setTimeRanges] = useState<{ start: number; end: number }[]>([]);
  const [isLive, setIsLive] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isAutoPlayable, setIsAutoPlayable] = useState(true);
  const [convertEnabled, setConvertEnabled] = useState(false);
  const [audioTracks, setAudioTracks] = useState<AudioTrackInfo[]>([]);
  const [selectedAudioTrackId, setSelectedAudioTrackId] = useState<number | null>(null);
  const [torrentStats, setTorrentStats] = useState<string>("");

  const [inviteOpen, setInviteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [subtitleOpen, setSubtitleOpen] = useState(false);
  const [screenShareOpen, setScreenShareOpen] = useState(false);
  const [fileShareOpen, setFileShareOpen] = useState(false);
  const [multiFiles, setMultiFiles] = useState<StreamFileOption[]>([]);
  const [multiOpen, setMultiOpen] = useState(false);
  const pendingTorrentRef = useRef<{
    select?: (file: StreamFileOption) => void;
  }>({});

  const wsRef = useRef<RoomWsClient | null>(null);
  const playerRef = useRef<Player>(new HTML("leftVideo"));
  const ytPlayerRef = useRef<YT.Player | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const dashRef = useRef<MediaPlayerClass | null>(null);
  const transcoderRef = useRef<ClientTranscoder | null>(null);
  const hlsPublisherRef = useRef<HlsPublisher | null>(null);
  const localShareStreamRef = useRef<MediaStream | null>(null);
  const localFileRef = useRef<File | null>(null);
  const sharePeersRef = useRef<Map<string, WebRTCPeer>>(new Map());
  const consumerPeerRef = useRef<WebRTCPeer | null>(null);
  const rangeServerRef = useRef<P2PRangeServer | null>(null);
  const rangeClientRef = useRef<P2PRangeClient | null>(null);
  const webtorrentRef = useRef<{ destroy: () => void } | null>(null);
  const playDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomMediaRef = useRef("");
  roomMediaRef.current = roomMedia;
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const roomLockRef = useRef("");
  roomLockRef.current = roomLock;
  const rosterRef = useRef<User[]>([]);
  rosterRef.current = roster;
  const userRef = useRef(user);
  userRef.current = user;
  const convertRef = useRef(convertEnabled);
  convertRef.current = convertEnabled;
  const isLiveRef = useRef(isLive);
  isLiveRef.current = isLive;

  const haveLock = useCallback(() => {
    return !roomLockRef.current || roomLockRef.current === userRef.current?.id;
  }, []);

  const isOwner = Boolean(user && roomMeta?.owner === user.id);

  // Resolve vanity URL if needed
  useEffect(() => {
    if (roomId || !vanity) return;
    fetch(`/api/rooms/resolve/${encodeURIComponent(vanity)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { roomId?: string } | null) => {
        if (data?.roomId) {
          setResolvedRoomId(data.roomId.replace(/^\/+/, ""));
        } else {
          setErrorMsg("Vanity room not found");
        }
      })
      .catch(() => setErrorMsg("Failed to resolve vanity room"));
  }, [roomId, vanity]);

  // Load convert flag & autoplay support
  useEffect(() => {
    setConvertEnabled(localStorage.getItem("watchparty-convert") === "1");
    void testAutoplay().then(setIsAutoPlayable);
  }, []);

  const cleanupActiveMedia = useCallback(() => {
    hlsRef.current?.destroy();
    hlsRef.current = null;
    dashRef.current?.reset();
    dashRef.current = null;
    transcoderRef.current?.stop();
    transcoderRef.current = null;
    rangeClientRef.current?.destroy();
    rangeClientRef.current = null;
    consumerPeerRef.current?.close();
    consumerPeerRef.current = null;
    if (webtorrentRef.current) {
      try {
        webtorrentRef.current.destroy();
      } catch {
        // Ignore
      }
      webtorrentRef.current = null;
    }
    setTorrentStats("");
    setAudioTracks([]);
    setSelectedAudioTrackId(null);
    setIsLive(false);
  }, []);

  const cleanupSharerResources = useCallback(() => {
    if (hlsPublisherRef.current) {
      void hlsPublisherRef.current.stop();
      hlsPublisherRef.current = null;
    }
    localShareStreamRef.current?.getTracks().forEach((t) => t.stop());
    localShareStreamRef.current = null;
    rangeServerRef.current?.stop();
    rangeServerRef.current = null;
    for (const p of sharePeersRef.current.values()) {
      p.close();
    }
    sharePeersRef.current.clear();
    localFileRef.current = null;
  }, []);

  const safePlay = useCallback(async () => {
    try {
      await playerRef.current.playVideo();
    } catch {
      playerRef.current.setMute(true);
      setMuted(true);
      setIsAutoPlayable(false);
      try {
        await playerRef.current.playVideo();
      } catch {
        // User interaction still required
      }
    }
  }, []);

  const playYouTube = useCallback(
    async (src: string, time: number, shouldPause: boolean) => {
      cleanupActiveMedia();
      if (!window.YT) {
        await new Promise<void>((resolve) => {
          const prev = window.onYouTubeIframeAPIReady;
          window.onYouTubeIframeAPIReady = () => {
            prev?.();
            resolve();
          };
          const tag = document.createElement("script");
          tag.src = "https://www.youtube.com/iframe_api";
          document.head.appendChild(tag);
        });
      }

      if (!ytPlayerRef.current) {
        await new Promise<void>((resolve) => {
          const el = document.getElementById("leftYt");
          if (!el || !window.YT) return resolve();
          ytPlayerRef.current = new window.YT.Player(el, {
            playerVars: { autoplay: 0, controls: 0, playsinline: 1, rel: 0 },
            events: {
              onReady: () => {
                playerRef.current = new YouTube(ytPlayerRef.current);
                resolve();
              },
              onStateChange: (event) => {
                if (!window.YT) return;
                if (event.data === window.YT.PlayerState.ENDED) {
                  wsRef.current?.emit("CMD:playlistNext", roomMediaRef.current);
                  return;
                }
                if (!haveLock()) return;
                if (playDebounceRef.current) clearTimeout(playDebounceRef.current);
                playDebounceRef.current = setTimeout(() => {
                  if (event.data === window.YT!.PlayerState.PLAYING) {
                    setPaused(false);
                    wsRef.current?.emit("CMD:play");
                  } else if (event.data === window.YT!.PlayerState.PAUSED) {
                    setPaused(true);
                    wsRef.current?.emit("CMD:pause");
                  }
                }, 500);
              },
            },
          });
        });
      }

      playerRef.current = new YouTube(ytPlayerRef.current);
      await playerRef.current.setSrcAndTime(src, time);
      if (!shouldPause) {
        await safePlay();
      }
    },
    [cleanupActiveMedia, haveLock, safePlay]
  );

  const playHls = useCallback(
    async (src: string, time: number, shouldPause: boolean) => {
      cleanupActiveMedia();
      const htmlPlayer = new HTML("leftVideo");
      playerRef.current = htmlPlayer;
      const video = htmlPlayer.getVideoEl() as HTMLVideoElement | null;
      if (!video) return;

      if (!window.MediaSource) {
        await htmlPlayer.setSrcAndTime(src, time);
        if (!shouldPause) await safePlay();
        return;
      }

      const HlsModule = (await import("hls.js")).default;
      if (!HlsModule.isSupported()) {
        await htmlPlayer.setSrcAndTime(src, time);
        if (!shouldPause) await safePlay();
        return;
      }

      const hls = new HlsModule({ liveSyncDurationCount: 1 });
      hlsRef.current = hls;
      let retries = 0;
      hls.on(HlsModule.Events.LEVEL_LOADED, (_evt, data) => {
        setIsLive(Boolean(data.details.live));
      });
      hls.on(HlsModule.Events.ERROR, (_evt, data) => {
        if (!data.fatal) return;
        if (data.type === HlsModule.ErrorTypes.NETWORK_ERROR && retries < 5) {
          retries++;
          hls.startLoad();
        } else if (data.type === HlsModule.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        }
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      video.currentTime = time;
      if (!shouldPause) await safePlay();
    },
    [cleanupActiveMedia, safePlay]
  );

  const playDash = useCallback(
    async (src: string, time: number, shouldPause: boolean) => {
      cleanupActiveMedia();
      const htmlPlayer = new HTML("leftVideo");
      playerRef.current = htmlPlayer;
      const video = htmlPlayer.getVideoEl() as HTMLVideoElement | null;
      if (!video) return;

      const dashjs = await import("dashjs");
      const dash = dashjs.MediaPlayer().create();
      dashRef.current = dash;
      dash.initialize(video, src, !shouldPause);
      dash.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
        setIsLive(dash.isDynamic());
        if (time > 0 && !dash.isDynamic()) {
          dash.seek(time);
        }
      });
    },
    [cleanupActiveMedia]
  );

  const playMagnet = useCallback(
    async (magnet: string) => {
      cleanupActiveMedia();
      const htmlPlayer = new HTML("leftVideo");
      playerRef.current = htmlPlayer;
      const video = htmlPlayer.getVideoEl() as HTMLVideoElement | null;
      if (!video) return;

      const WebTorrent = (await import("webtorrent")).default;
      const client = new WebTorrent();
      webtorrentRef.current = client;

      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.register("/sw.min.js");
          await navigator.serviceWorker.ready;
          (client as unknown as { createServer: (opts: { controller: ServiceWorkerRegistration }) => void }).createServer({
            controller: reg,
          });
        }
      } catch (e) {
        console.warn("[WebTorrent] SW register failed:", e);
      }

      const trackers = [
        "wss://tracker.btorrent.xyz",
        "wss://tracker.openwebtorrent.com",
      ];
      client.add(magnet, { announce: trackers }, (torrent) => {
        const single = pickSingleLargeFile(torrent.files);
        const startFile = (file: (typeof torrent.files)[number]) => {
          file.streamTo(video);
          void safePlay();
        };
        if (single) {
          startFile(single);
        } else {
          pendingTorrentRef.current.select = (opt) => {
            const found = torrent.files[opt.index];
            if (found) startFile(found);
          };
          setMultiFiles(
            torrent.files.map((f, index) => ({
              name: f.name,
              size: f.length,
              index,
            }))
          );
          setMultiOpen(true);
        }
        const statTimer = setInterval(() => {
          if (!webtorrentRef.current) {
            clearInterval(statTimer);
            return;
          }
          setTorrentStats(
            `${(torrent.progress * 100).toFixed(1)}% · ${formatSpeed(torrent.downloadSpeed)} · ${torrent.numPeers} peers · ${formatSize(torrent.downloaded)}`
          );
        }, 1000);
      });
    },
    [cleanupActiveMedia, safePlay]
  );

  const loadHostMedia = useCallback(
    async (hostState: HostState) => {
      const { video, videoTS, paused: shouldPause, subtitle: sub, loop: lp, playbackRate: rate } = hostState;
      setRoomMedia(video);
      setPaused(shouldPause);
      setSubtitle(sub);
      setLoop(lp);
      setRoomPlaybackRate(rate);

      if (!video) {
        cleanupActiveMedia();
        playerRef.current.clearState();
        return;
      }

      if (isYouTube(video)) {
        await playYouTube(video, videoTS, shouldPause);
        return;
      }

      if (isScreenShare(video) || isFileShare(video)) {
        const sharerId = getSharerIdFromUrl(video);
        const relayUrl = getRelayMasterUrl(video);
        if (sharerId === clientId) {
          // Sharer already has local preview wired
          return;
        }
        if (relayUrl) {
          // Wait briefly for first HLS segment on R2
          for (let i = 0; i < 30; i++) {
            try {
              const check = await fetch(relayUrl, { method: "HEAD" });
              if (check.ok) break;
            } catch {
              // Retry
            }
            await new Promise((r) => setTimeout(r, 1000));
          }
          await playHls(relayUrl, videoTS, false);
          return;
        }
        cleanupActiveMedia();
        playerRef.current = new HTML("leftVideo");
        return;
      }

      if (isMagnet(video)) {
        await playMagnet(video);
        return;
      }

      if (isHls(video)) {
        await playHls(video, videoTS, shouldPause);
        return;
      }

      if (isDash(video)) {
        await playDash(video, videoTS, shouldPause);
        return;
      }

      cleanupActiveMedia();
      const htmlPlayer = new HTML("leftVideo");
      playerRef.current = htmlPlayer;
      const el = htmlPlayer.getVideoEl() as HTMLVideoElement | null;
      if (!el) return;

      if (
        convertRef.current &&
        isClientTranscodeSupported() &&
        isDirectVideoUrl(video)
      ) {
        try {
          const transcoder = new ClientTranscoder({
            source: video,
            video: el,
            startTime: videoTS,
            onAudioTracks: (tracks, activeId) => {
              setAudioTracks(tracks);
              setSelectedAudioTrackId(activeId ?? null);
            },
          });
          transcoderRef.current = transcoder;
          await transcoder.start();
          if (!shouldPause) await safePlay();
          return;
        } catch (err) {
          console.warn("[ClientTranscoder] fallback to native:", err);
          transcoderRef.current?.stop();
          transcoderRef.current = null;
        }
      }

      await htmlPlayer.setSrcAndTime(video, videoTS);
      el.loop = lp;
      if (rate > 0) el.playbackRate = rate;
      if (sub) void htmlPlayer.loadSubtitles(sub);
      if (!shouldPause) await safePlay();
    },
    [clientId, cleanupActiveMedia, playDash, playHls, playMagnet, playYouTube, safePlay]
  );

  // Connect RoomWsClient
  useEffect(() => {
    if (!resolvedRoomId) return;
    setIceServersRoomId(resolvedRoomId);
    const saved = getSavedPasswords();
    const key = resolvedRoomId.startsWith("/")
      ? resolvedRoomId
      : `/${resolvedRoomId}`;

    const ws = new RoomWsClient({
      roomId: resolvedRoomId,
      clientId,
      sessionId,
      password: saved[key],
      onStatusChange: (status, err) => {
        setConnStatus(status);
        if (status === "error") {
          if (err === "password") {
            setPasswordOpen(true);
          } else if (err === "kicked") {
            toast.error("You were kicked from this room");
            window.location.href = "/";
          } else if (err) {
            setErrorMsg(err);
          }
        } else if (status === "connected") {
          setPasswordOpen(false);
          const storedName = localStorage.getItem("watchparty-username");
          if (storedName) {
            ws.emit("CMD:name", storedName);
          } else if (userRef.current?.name) {
            ws.emit("CMD:name", userRef.current.name);
          } else {
            fetch("/api/generate-name")
              .then((r) => (r.ok ? r.text() : ""))
              .then((n) => {
                if (n) {
                  localStorage.setItem("watchparty-username", n);
                  ws.emit("CMD:name", n);
                }
              })
              .catch(() => {});
          }
          if (userRef.current?.image) {
            ws.emit("CMD:picture", userRef.current.image);
          }
        }
      },
      onTokenMeta: (meta) => {
        if (meta) setRoomMeta(meta);
      },
    });
    wsRef.current = ws;

    const unsubs = [
      ws.on("REC:host", (host) => {
        void loadHostMedia(host);
      }),
      ws.on("REC:play", () => {
        setPaused(false);
        void safePlay();
      }),
      ws.on("REC:pause", () => {
        setPaused(true);
        playerRef.current.pauseVideo();
      }),
      ws.on("REC:seek", (time) => {
        playerRef.current.seekVideo(time);
      }),
      ws.on("REC:playbackRate", (rate) => {
        setRoomPlaybackRate(rate);
        if (rate > 0) playerRef.current.setPlaybackRate(rate);
      }),
      ws.on("REC:loop", (lp) => {
        setLoop(lp);
        playerRef.current.setLoop(lp);
      }),
      ws.on("REC:nameMap", setNameMap),
      ws.on("REC:pictureMap", setPictureMap),
      ws.on("REC:lock", setRoomLock),
      ws.on("REC:subtitle", (sub) => {
        setSubtitle(sub);
        void playerRef.current.loadSubtitles(sub);
      }),
      ws.on("REC:getRoomState", setRoomMeta),
      ws.on("chatinit", setChat),
      ws.on("REC:chat", (msg) => {
        setChat((prev) => [...prev.slice(-99), msg]);
        if (!msg.system && msg.id !== clientId && !getLocalSettings().disableChatSound) {
          new Audio("/clearly.mp3").play().catch(() => {});
        }
      }),
      ws.on("REC:addReaction", (r) => {
        setChat((prev) =>
          prev.map((m) => {
            if (m.id !== r.msgId || m.timestamp !== r.msgTimestamp) return m;
            const reactions = { ...(m.reactions ?? {}) };
            const set = new Set(reactions[r.value] ?? []);
            set.add(r.user);
            reactions[r.value] = Array.from(set);
            return { ...m, reactions };
          })
        );
      }),
      ws.on("REC:removeReaction", (r) => {
        setChat((prev) =>
          prev.map((m) => {
            if (m.id !== r.msgId || m.timestamp !== r.msgTimestamp) return m;
            const reactions = { ...(m.reactions ?? {}) };
            const set = new Set(reactions[r.value] ?? []);
            set.delete(r.user);
            if (set.size > 0) reactions[r.value] = Array.from(set);
            else delete reactions[r.value];
            return { ...m, reactions };
          })
        );
      }),
      ws.on("playlist", setPlaylist),
      ws.on("roster", setRoster),
      ws.on("REC:tsMap", (map) => {
        setTsMap(map);
        const vals = Object.values(map).filter((n) => n >= 0);
        if (vals.length === 0 || pausedRef.current || isLiveRef.current) return;
        const leader =
          vals.length > 2 ? calculateMedian(vals) : Math.max(...vals);
        const selfTime = playerRef.current.getCurrentTime();
        const delta = leader - selfTime;
        if (roomPlaybackRate === 0 && delta > 0.5) {
          playerRef.current.setPlaybackRate(Math.min(1 + delta / 10, 1.1));
        } else if (roomPlaybackRate === 0) {
          playerRef.current.setPlaybackRate(1);
        }
      }),
      ws.on("REC:hlsPublishToken", async ({ masterUrl, publishToken }) => {
        const stream = localShareStreamRef.current;
        if (!stream) return;
        const pub = new HlsPublisher({
          stream,
          masterUrl,
          publishToken,
          eventPlaylist: isFileShare(roomMediaRef.current),
        });
        hlsPublisherRef.current = pub;
        try {
          await pub.start();
        } catch (err) {
          console.error("[HlsPublisher] failed:", err);
          toast.error("HLS relay publishing failed");
        }
      }),
      ws.on("signalSS", async ({ from, msg, sharer }) => {
        if (sharer) {
          // Message from sharer -> viewer consumerPeer
          if (!consumerPeerRef.current) {
            const iceServers = await getIceServers();
            const peer = new WebRTCPeer({
              iceServers,
              isOfferer: false,
              isPolite: true,
              sendSignal: (m) =>
                ws.emit("signalSS", {
                  to: from,
                  msg: m as Record<string, unknown>,
                  sharer: false,
                }),
              transformRemoteOffer: stripExtmap,
              transformLocalAnswer: mungeAnswerSdp,
              onTrack: (evt) => {
                const video = document.getElementById(
                  "leftVideo"
                ) as HTMLVideoElement | null;
                if (video && evt.streams[0]) {
                  video.srcObject = evt.streams[0];
                  void safePlay();
                }
              },
              onDataChannel: (evt) => {
                if (evt.channel.label === P2P_RANGE_CHANNEL) {
                  const video = document.getElementById(
                    "leftVideo"
                  ) as HTMLVideoElement | null;
                  if (!video) return;
                  const rangeClient = new P2PRangeClient(evt.channel);
                  rangeClientRef.current = rangeClient;
                  const transcoder = new ClientTranscoder({
                    source: rangeClient.createCustomSourceOptions(),
                    video,
                    onAudioTracks: (tracks, activeId) => {
                      setAudioTracks(tracks);
                      setSelectedAudioTrackId(activeId ?? null);
                    },
                  });
                  transcoderRef.current = transcoder;
                  void transcoder.start().then(() => safePlay());
                }
              },
            });
            consumerPeerRef.current = peer;
          }
          await consumerPeerRef.current.handleSignal(msg as SignalMessage);
        } else {
          // Message from viewer -> sharer peer
          const peer = sharePeersRef.current.get(from);
          if (peer) {
            await peer.handleSignal(msg as SignalMessage);
          }
        }
      }),
      ws.on("errorMessage", (m) => toast.error(m)),
      ws.on("successMessage", (m) => toast.success(m)),
    ];

    void ws.connect();

    return () => {
      for (const unsub of unsubs) unsub();
      ws.disconnect();
      cleanupActiveMedia();
      cleanupSharerResources();
    };
  }, [
    resolvedRoomId,
    clientId,
    sessionId,
    loadHostMedia,
    safePlay,
    cleanupActiveMedia,
    cleanupSharerResources,
    roomPlaybackRate,
  ]);

  // Create outbound WebRTC peers when we are actively sharing P2P / Direct
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws || (!isScreenShare(roomMedia) && !isFileShare(roomMedia))) return;
    if (getSharerIdFromUrl(roomMedia) !== clientId) return;
    if (getRelayMasterUrl(roomMedia)) return;

    const direct = isDirectFileShareUrl(roomMedia);
    const viewers = roster.filter((u) => u.id !== clientId);

    for (const v of viewers) {
      if (sharePeersRef.current.has(v.id)) continue;
      const createOutbound = async () => {
        const iceServers = await getIceServers();
        if (sharePeersRef.current.has(v.id)) return;
        const peer = new WebRTCPeer({
          iceServers,
          isOfferer: true,
          isPolite: false,
          sendSignal: (m) =>
            ws.emit("signalSS", {
              to: v.id,
              msg: m as Record<string, unknown>,
              sharer: true,
            }),
        });
        if (direct && localFileRef.current) {
          if (!rangeServerRef.current) {
            rangeServerRef.current = new P2PRangeServer(localFileRef.current);
          }
          const dc = peer.pc.createDataChannel(P2P_RANGE_CHANNEL);
          rangeServerRef.current.addPeer(v.id, dc);
        } else if (localShareStreamRef.current) {
          for (const track of localShareStreamRef.current.getTracks()) {
            peer.pc.addTrack(track, localShareStreamRef.current);
          }
        }
        sharePeersRef.current.set(v.id, peer);
      };
      void createOutbound();
    }
  }, [roomMedia, roster, clientId]);

  // Periodic time UI update & CMD:ts emission
  useEffect(() => {
    const timer = setInterval(() => {
      if (!roomMediaRef.current) return;
      const t = playerRef.current.getCurrentTime();
      const d = playerRef.current.getDuration();
      setCurrentTime(t);
      setDuration(d);
      setTimeRanges(playerRef.current.getTimeRanges());
      const tsValue = isLiveRef.current && Number.isFinite(d) && d > 0 ? t - d : t;
      wsRef.current?.emit("CMD:ts", tsValue);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const togglePlayPause = useCallback(() => {
    if (!haveLock()) return;
    if (pausedRef.current) {
      setPaused(false);
      void safePlay();
      wsRef.current?.emit("CMD:play");
    } else {
      setPaused(true);
      playerRef.current.pauseVideo();
      wsRef.current?.emit("CMD:pause");
    }
  }, [haveLock, safePlay]);

  const toggleFullScreen = useCallback((theater = false) => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    const target =
      !theater || isMobile()
        ? document.getElementById("playerContainer")
        : document.documentElement;
    if (target?.requestFullscreen) {
      void target.requestFullscreen();
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement !== document.body) return;
      if (e.key === " ") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === "ArrowLeft" && haveLock()) {
        const next = Math.max(0, playerRef.current.getCurrentTime() - 10);
        playerRef.current.seekVideo(next);
        wsRef.current?.emit("CMD:seek", next);
      } else if (e.key === "ArrowRight" && haveLock()) {
        const next = playerRef.current.getCurrentTime() + 10;
        playerRef.current.seekVideo(next);
        wsRef.current?.emit("CMD:seek", next);
      } else if (e.key === "f") {
        toggleFullScreen(false);
      } else if (e.key === "t") {
        toggleFullScreen(true);
      } else if (e.key === "m") {
        setMuted((prev) => {
          playerRef.current.setMute(!prev);
          return !prev;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [haveLock, togglePlayPause, toggleFullScreen]);

  const startScreenShare = async ({ relay }: { relay: boolean }) => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { height: 720 },
        audio: {
          sampleRate: 48000,
          channelCount: 2,
          echoCancellation: false,
          autoGainControl: false,
          noiseSuppression: false,
        },
      });
      cleanupSharerResources();
      localShareStreamRef.current = stream;
      const video = document.getElementById("leftVideo") as HTMLVideoElement | null;
      if (video) {
        video.srcObject = stream;
        video.muted = true;
        setMuted(true);
        void safePlay();
      }
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        cleanupSharerResources();
        wsRef.current?.emit("CMD:leaveScreenShare");
      });
      wsRef.current?.emit("CMD:joinScreenShare", { file: false, relay });
    } catch (err) {
      console.error("[ScreenShare] failed:", err);
    }
  };

  const startFileShare = async ({
    relay,
    direct,
    convert,
  }: {
    relay: boolean;
    direct: boolean;
    convert: boolean;
  }) => {
    const file = await openFileSelector("video/*,.mkv,.avi,.mov,.webm,.mp4");
    if (!file) return;
    cleanupSharerResources();
    localFileRef.current = file;
    const video = document.getElementById("leftVideo") as HTMLVideoElement | null;
    if (!video) return;

    if (convert && isClientTranscodeSupported()) {
      const transcoder = new ClientTranscoder({
        source: file,
        video,
        onAudioTracks: (tracks, activeId) => {
          setAudioTracks(tracks);
          setSelectedAudioTrackId(activeId ?? null);
        },
      });
      transcoderRef.current = transcoder;
      await transcoder.start();
    } else {
      video.src = URL.createObjectURL(file);
    }
    await safePlay();

    if (!direct) {
      const captureEl = video as HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      };
      const stream =
        captureEl.captureStream?.() ?? captureEl.mozCaptureStream?.();
      if (stream) {
        localShareStreamRef.current = stream;
      }
    }

    wsRef.current?.emit("CMD:joinScreenShare", { file: true, relay, direct });
  };

  const isLockedByOther = Boolean(roomLock && roomLock !== user?.id);
  const behindTime = (() => {
    const vals = Object.values(tsMap).filter((n) => n >= 0);
    if (vals.length === 0) return 0;
    const leader = vals.length > 2 ? calculateMedian(vals) : Math.max(...vals);
    return Math.max(0, leader - currentTime);
  })();

  const isActiveSharer =
    (isScreenShare(roomMedia) || isFileShare(roomMedia)) &&
    getSharerIdFromUrl(roomMedia) === clientId;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <TopBar
        roomTitle={roomMeta?.roomTitle}
        roomDescription={roomMeta?.roomDescription}
        roomTitleColor={roomMeta?.roomTitleColor}
      />
      <AnnounceBanner />

      <main className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col gap-3 p-3 lg:flex-row">
        {/* Left: Player + Controls + Media Bar */}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ComboBox
              value={isScreenShare(roomMedia) || isFileShare(roomMedia) ? "" : roomMedia}
              disabled={isLockedByOther}
              mediaPath={roomMeta?.mediaPath}
              onSubmit={(url) => wsRef.current?.emit("CMD:host", url)}
              onAddPlaylist={(url) => wsRef.current?.emit("CMD:playlistAdd", url)}
            />

            {playlist.length > 0 && (
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm">
                    <ListMusic className="mr-1 h-4 w-4" />
                    {playlist.length}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-80 p-2">
                  <ScrollArea className="max-h-72">
                    {playlist.map((item, index) => (
                      <ChatVideoCard
                        key={`${item.url}-${index}`}
                        video={item}
                        compact
                        onSelect={() => {
                          wsRef.current?.emit("CMD:host", item.url);
                          wsRef.current?.emit("CMD:playlistDelete", index);
                        }}
                        onPlayNext={
                          index > 0
                            ? () =>
                                wsRef.current?.emit("CMD:playlistMove", {
                                  index,
                                  toIndex: 0,
                                })
                            : undefined
                        }
                        onRemove={() =>
                          wsRef.current?.emit("CMD:playlistDelete", index)
                        }
                      />
                    ))}
                  </ScrollArea>
                </PopoverContent>
              </Popover>
            )}

            {isActiveSharer ? (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  cleanupSharerResources();
                  wsRef.current?.emit("CMD:leaveScreenShare");
                }}
              >
                Stop Sharing
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isLockedByOther}
                  onClick={() => setScreenShareOpen(true)}
                >
                  <MonitorUp className="mr-1 h-4 w-4" />
                  <span className="hidden sm:inline">Screen</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isLockedByOther}
                  onClick={() => setFileShareOpen(true)}
                >
                  <FileVideo className="mr-1 h-4 w-4" />
                  <span className="hidden sm:inline">File</span>
                </Button>
              </>
            )}

            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9"
              onClick={() => setInviteOpen(true)}
              title="Invite friends"
            >
              <Share2 className="h-4 w-4" />
            </Button>
            <Button
              variant={roomLock ? "secondary" : "outline"}
              size="icon"
              className="h-9 w-9"
              onClick={() => setSettingsOpen(true)}
              title="Room settings"
            >
              {roomLock ? (
                <Lock className="h-4 w-4" />
              ) : (
                <Settings className="h-4 w-4" />
              )}
            </Button>
          </div>

          {streamPath && (
            <SearchComponent
              streamPath={streamPath}
              onSelectResult={(r: SearchResult) => {
                wsRef.current?.emit("CMD:host", r.url);
              }}
            />
          )}

          {/* Player Container */}
          <div
            id="playerContainer"
            className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-md border bg-black"
          >
            <video
              id="leftVideo"
              className={`h-full w-full ${isYouTube(roomMedia) ? "hidden" : "block"}`}
              playsInline
              onClick={togglePlayPause}
              onEnded={() => {
                if (haveLock() && playlist.length > 0) {
                  wsRef.current?.emit("CMD:playlistNext", roomMedia);
                }
              }}
            />
            <div
              id="leftYt"
              className={`h-full w-full ${isYouTube(roomMedia) ? "block" : "hidden"}`}
            />

            {!isAutoPlayable && roomMedia && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                <Button
                  size="lg"
                  onClick={() => {
                    playerRef.current.setMute(false);
                    setMuted(false);
                    setIsAutoPlayable(true);
                    void safePlay();
                  }}
                >
                  <VolumeX className="mr-2 h-5 w-5" />
                  Click to Unmute
                </Button>
              </div>
            )}

            {connStatus === "reconnecting" && (
              <Badge
                variant="secondary"
                className="absolute left-3 top-3"
              >
                Reconnecting...
              </Badge>
            )}

            {torrentStats && (
              <Badge
                variant="secondary"
                className="absolute bottom-3 left-3 text-[10px]"
              >
                {torrentStats}
              </Badge>
            )}

            {roomLock && (
              <Badge variant="outline" className="absolute right-3 top-3 gap-1 bg-background/80">
                {isLockedByOther ? (
                  <Lock className="h-3 w-3" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
                {isLockedByOther ? "Locked" : "You have lock"}
              </Badge>
            )}
          </div>

          <Controls
            paused={paused}
            currentTime={currentTime}
            duration={duration}
            timeRanges={timeRanges}
            isLive={isLive}
            behindTime={behindTime}
            playbackRate={roomPlaybackRate}
            loop={loop}
            muted={muted}
            volume={volume}
            hasPlaylist={playlist.length > 0}
            isYouTube={isYouTube(roomMedia)}
            isSubtitled={Boolean(subtitle) && showSubtitles}
            disabled={isLockedByOther}
            audioTracks={audioTracks}
            selectedAudioTrackId={selectedAudioTrackId}
            showConvert={isDirectVideoUrl(roomMedia)}
            convertEnabled={convertEnabled}
            onPlayPause={togglePlayPause}
            onSkipNext={() => wsRef.current?.emit("CMD:playlistNext", roomMedia)}
            onSync={() => {
              const target = isLive ? duration : playerRef.current.getCurrentTime();
              wsRef.current?.emit("CMD:seek", target);
            }}
            onSeek={(t) => {
              playerRef.current.seekVideo(t);
              wsRef.current?.emit("CMD:seek", t);
            }}
            onPlaybackRate={(rate) => {
              setRoomPlaybackRate(rate);
              if (rate > 0) playerRef.current.setPlaybackRate(rate);
              wsRef.current?.emit("CMD:playbackRate", rate);
            }}
            onToggleLoop={() => {
              const next = !loop;
              setLoop(next);
              playerRef.current.setLoop(next);
              wsRef.current?.emit("CMD:loop", next);
            }}
            onOpenSubtitles={() => setSubtitleOpen(true)}
            onYouTubeCaption={(lang) => {
              const yt = playerRef.current as YouTube;
              yt.setSubtitleMode?.(lang ? "showing" : "hidden", lang);
            }}
            onSelectAudioTrack={(id) => {
              setSelectedAudioTrackId(id);
              void transcoderRef.current?.selectAudioTrack(id);
            }}
            onToggleConvert={() => {
              const next = !convertEnabled;
              setConvertEnabled(next);
              localStorage.setItem("watchparty-convert", next ? "1" : "0");
              if (roomMedia) {
                void loadHostMedia({
                  video: roomMedia,
                  videoTS: currentTime,
                  paused,
                  subtitle,
                  playbackRate: roomPlaybackRate,
                  loop,
                });
              }
            }}
            onTheaterMode={() => toggleFullScreen(true)}
            onFullScreen={() => toggleFullScreen(false)}
            onToggleMute={() => {
              const next = !muted;
              setMuted(next);
              playerRef.current.setMute(next);
            }}
            onVolumeChange={(v) => {
              setVolume(v);
              setMuted(v === 0);
              playerRef.current.setVolume(v);
              playerRef.current.setMute(v === 0);
            }}
          />
        </div>

        {/* Right: VideoChat + Chat */}
        <aside className="flex h-[520px] w-full flex-col gap-2 lg:h-[calc(100vh-5.5rem)] lg:w-96 lg:shrink-0">
          <VideoChat
            wsClient={wsRef.current}
            roster={roster}
            nameMap={nameMap}
            pictureMap={pictureMap}
            selfId={clientId}
          />
          <div className="min-h-0 flex-1">
            <Chat
              chat={chat}
              nameMap={nameMap}
              pictureMap={pictureMap}
              clientId={clientId}
              isOwner={isOwner}
              isChatDisabled={Boolean(roomMeta?.isChatDisabled)}
              onSendChat={(payload: ChatPayload) =>
                wsRef.current?.emit("CMD:chatV2", payload)
              }
              onAddReaction={(value, msg) =>
                wsRef.current?.emit("CMD:addReaction", {
                  value,
                  msgId: msg.id,
                  msgTimestamp: msg.timestamp,
                })
              }
              onRemoveReaction={(value, msg) =>
                wsRef.current?.emit("CMD:removeReaction", {
                  value,
                  msgId: msg.id,
                  msgTimestamp: msg.timestamp,
                })
              }
              onDeleteMessage={(msg) =>
                wsRef.current?.emit("CMD:deleteChatMessages", {
                  author: msg.id,
                  timestamp: msg.timestamp,
                })
              }
              onDeleteAllByUser={(userId) =>
                wsRef.current?.emit("CMD:deleteChatMessages", {
                  author: userId,
                })
              }
              onKickUser={(userToBeKicked) =>
                wsRef.current?.emit("CMD:kickUser", { userToBeKicked })
              }
            />
          </div>
        </aside>
      </main>

      <ErrorModal open={Boolean(errorMsg)} message={errorMsg} />
      <PasswordModal
        open={passwordOpen}
        roomId={resolvedRoomId}
        onSubmit={(pw) => {
          setPasswordOpen(false);
          wsRef.current?.setPassword(pw);
          void wsRef.current?.connect();
        }}
      />
      <InviteModal open={inviteOpen} onOpenChange={setInviteOpen} />
      <SettingsModal
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        roomMeta={roomMeta}
        locked={Boolean(roomLock)}
        onLockChange={(locked) => wsRef.current?.emit("CMD:lock", { locked })}
        onSetRoomOwner={(undo) => wsRef.current?.emit("CMD:setRoomOwner", { undo })}
        onSaveRoomState={(payload) => wsRef.current?.emit("CMD:setRoomState", payload)}
        onClearChat={() => wsRef.current?.emit("CMD:deleteChatMessages", {})}
      />
      <SubtitleModal
        open={subtitleOpen}
        onOpenChange={setSubtitleOpen}
        subtitleUrl={subtitle}
        showSubtitles={showSubtitles}
        onToggleLocal={(show) => {
          setShowSubtitles(show);
          playerRef.current.setSubtitleMode(show ? "showing" : "hidden");
        }}
        onSetRoomSubtitle={(url) => wsRef.current?.emit("CMD:subtitle", url)}
      />
      <ScreenShareModal
        open={screenShareOpen}
        onOpenChange={setScreenShareOpen}
        onStart={(opts) => void startScreenShare(opts)}
      />
      <FileShareModal
        open={fileShareOpen}
        onOpenChange={setFileShareOpen}
        onStart={(opts) => void startFileShare(opts)}
      />
      <MultiStreamModal
        open={multiOpen}
        onOpenChange={setMultiOpen}
        files={multiFiles}
        onSelect={(file) => pendingTorrentRef.current.select?.(file)}
      />
    </div>
  );
}
