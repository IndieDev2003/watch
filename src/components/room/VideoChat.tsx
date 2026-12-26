"use client";

import { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  PhoneOff,
  Settings2,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { StringDict, User } from "@shared/types";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { getIceServers } from "@/utils/mediaUtils";
import { WebRTCPeer, type SignalMessage } from "@/utils/webrtcPeer";
import type { RoomWsClient } from "./wsClient";

const MAX_VIDEO_BITRATE = 450_000;
const SPEAKING_THRESHOLD = 0.025;

export function VideoChat({
  wsClient,
  roster,
  nameMap,
  pictureMap,
  selfId,
}: {
  wsClient: RoomWsClient | null;
  roster: User[];
  nameMap: StringDict;
  pictureMap: StringDict;
  selfId: string;
}) {
  const [joined, setJoined] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);
  const [speaking, setSpeaking] = useState<Record<string, boolean>>({});
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});
  const [peerMuted, setPeerMuted] = useState<Record<string, boolean>>({});
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioIn, setAudioIn] = useState("");
  const [videoIn, setVideoIn] = useState("");
  const [audioOut, setAudioOut] = useState("");

  const ourStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, WebRTCPeer>>(new Map());
  const remoteStreamsRef = useRef<
    Map<string, { audio: MediaStream; video: MediaStream }>
  >(new Map());
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRefs = useRef<Map<string, HTMLVideoElement>>(new Map());
  const remoteAudioRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const [streamTick, setStreamTick] = useState(0);

  const loadDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    setDevices(await navigator.mediaDevices.enumerateDevices());
  };

  const joinVideoChat = async (withVideo: boolean) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioIn ? { deviceId: { exact: audioIn } } : true,
        video: withVideo
          ? {
              ...(videoIn ? { deviceId: { exact: videoIn } } : {}),
              width: { ideal: 480, max: 640 },
              height: { ideal: 360, max: 480 },
              frameRate: { ideal: 24, max: 30 },
            }
          : false,
      });
      ourStreamRef.current = stream;
      setJoined(true);
      setAudioMuted(false);
      setVideoMuted(!withVideo);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      wsClient?.emit("CMD:joinVideo");
      await loadDevices();
    } catch (err) {
      console.error("[VideoChat] getUserMedia failed:", err);
    }
  };

  const leaveVideoChat = () => {
    ourStreamRef.current?.getTracks().forEach((t) => t.stop());
    ourStreamRef.current = null;
    for (const peer of peersRef.current.values()) {
      peer.close();
    }
    peersRef.current.clear();
    remoteStreamsRef.current.clear();
    setJoined(false);
    setVideoMuted(true);
    wsClient?.emit("CMD:leaveVideo");
  };

  const toggleMic = () => {
    const stream = ourStreamRef.current;
    if (!stream) return;
    const next = !audioMuted;
    stream.getAudioTracks().forEach((t) => (t.enabled = !next));
    setAudioMuted(next);
    wsClient?.emit("CMD:userMute", { isMuted: next });
  };

  const toggleCam = async () => {
    const stream = ourStreamRef.current;
    if (!stream) return;
    if (!videoMuted) {
      // Turn off hardware LED by stopping track
      stream.getVideoTracks().forEach((t) => {
        t.stop();
        stream.removeTrack(t);
      });
      for (const peer of peersRef.current.values()) {
        const sender = peer.pc
          .getSenders()
          .find((s) => s.track?.kind === "video");
        await sender?.replaceTrack(null);
      }
      setVideoMuted(true);
      wsClient?.emit("CMD:userMute", { isVideoMuted: true });
    } else {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          ...(videoIn ? { deviceId: { exact: videoIn } } : {}),
          width: { ideal: 480, max: 640 },
          height: { ideal: 360, max: 480 },
          frameRate: { ideal: 24, max: 30 },
        },
      });
      const track = camStream.getVideoTracks()[0];
      if (!track) return;
      stream.addTrack(track);
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      for (const peer of peersRef.current.values()) {
        const sender = peer.pc
          .getSenders()
          .find((s) => s.track?.kind === "video" || !s.track);
        if (sender) {
          await sender.replaceTrack(track);
        } else {
          peer.pc.addTrack(track, stream);
        }
      }
      setVideoMuted(false);
      wsClient?.emit("CMD:userMute", { isVideoMuted: false });
    }
  };

  // Manage full-mesh peer connections for video-chatting roster members
  useEffect(() => {
    if (!joined || !wsClient) return;
    const videoUsers = roster.filter((u) => u.isVideoChat && u.id !== selfId);
    const activeIds = new Set(videoUsers.map((u) => u.id));

    for (const [peerId, peer] of peersRef.current) {
      if (!activeIds.has(peerId)) {
        peer.close();
        peersRef.current.delete(peerId);
        remoteStreamsRef.current.delete(peerId);
      }
    }

    for (const u of videoUsers) {
      if (peersRef.current.has(u.id)) continue;
      const isOfferer = selfId < u.id;
      const createPeer = async () => {
        const iceServers = await getIceServers();
        if (peersRef.current.has(u.id)) return;
        const peer = new WebRTCPeer({
          iceServers,
          isOfferer,
          isPolite: !isOfferer,
          sendSignal: (msg) =>
            wsClient.emit("signal", { to: u.id, msg: msg as Record<string, unknown> }),
          onTrack: (evt) => {
            const existing = remoteStreamsRef.current.get(u.id) ?? {
              audio: new MediaStream(),
              video: new MediaStream(),
            };
            if (evt.track.kind === "audio") {
              existing.audio.addTrack(evt.track);
            } else if (evt.track.kind === "video") {
              existing.video.addTrack(evt.track);
            }
            remoteStreamsRef.current.set(u.id, existing);
            const vEl = remoteVideoRefs.current.get(u.id);
            const aEl = remoteAudioRefs.current.get(u.id);
            if (vEl) vEl.srcObject = existing.video;
            if (aEl) aEl.srcObject = existing.audio;
            setStreamTick((t) => t + 1);
          },
        });
        const stream = ourStreamRef.current;
        const audioTrack = stream?.getAudioTracks()[0] ?? null;
        const videoTrack = stream?.getVideoTracks()[0] ?? null;
        peer.pc.addTransceiver(audioTrack || "audio", {
          direction: "sendrecv",
          streams: stream ? [stream] : [],
        });
        const videoTransceiver = peer.pc.addTransceiver(videoTrack || "video", {
          direction: "sendrecv",
          streams: stream ? [stream] : [],
        });
        try {
          const params = videoTransceiver.sender.getParameters();
          params.encodings = [{ maxBitrate: MAX_VIDEO_BITRATE }];
          await videoTransceiver.sender.setParameters(params);
        } catch {
          // Ignore browsers that reject setParameters before negotiation
        }
        peersRef.current.set(u.id, peer);
      };
      void createPeer();
    }
  }, [joined, roster, selfId, wsClient]);

  // Handle incoming signaling messages
  useEffect(() => {
    if (!wsClient) return;
    return wsClient.on("signal", ({ from, msg }) => {
      const peer = peersRef.current.get(from);
      if (peer) {
        void peer.handleSignal(msg as SignalMessage);
      }
    });
  }, [wsClient]);

  // Speaking detection (local AnalyserNode RMS + remote getSynchronizationSources)
  useEffect(() => {
    if (!joined) return;
    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    const stream = ourStreamRef.current;
    if (stream && stream.getAudioTracks().length > 0) {
      try {
        audioCtx = new AudioContext();
        const src = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
      } catch {
        // Ignore AudioContext restriction
      }
    }
    const buf = new Float32Array(analyser?.fftSize ?? 256);
    const timer = setInterval(() => {
      const next: Record<string, boolean> = {};
      if (analyser && !audioMuted) {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        next[selfId] = Math.sqrt(sum / buf.length) > SPEAKING_THRESHOLD;
      }
      for (const [peerId, peer] of peersRef.current) {
        const audioReceiver = peer.pc
          .getReceivers()
          .find((r) => r.track?.kind === "audio");
        const level =
          audioReceiver?.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
        next[peerId] = level > SPEAKING_THRESHOLD;
      }
      setSpeaking(next);
    }, 150);

    return () => {
      clearInterval(timer);
      void audioCtx?.close();
    };
  }, [joined, audioMuted, selfId]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      ourStreamRef.current?.getTracks().forEach((t) => t.stop());
      for (const peer of peersRef.current.values()) peer.close();
      peersRef.current.clear();
    };
  }, []);

  // Apply speaker sinkId
  useEffect(() => {
    if (!audioOut) return;
    for (const el of remoteAudioRefs.current.values()) {
      const sinkEl = el as HTMLAudioElement & {
        setSinkId?: (id: string) => Promise<void>;
      };
      sinkEl.setSinkId?.(audioOut).catch(() => {});
    }
  }, [audioOut, streamTick]);

  const audioInputs = devices.filter((d) => d.kind === "audioinput");
  const videoInputs = devices.filter((d) => d.kind === "videoinput");
  const audioOutputs = devices.filter((d) => d.kind === "audiooutput");

  return (
    <div className="space-y-2 rounded-md border bg-card p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium">
          People ({roster.length})
        </span>
        <div className="flex items-center gap-1">
          {!joined ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                className="h-7 px-2 text-xs"
                onClick={() => void joinVideoChat(false)}
              >
                <Mic className="mr-1 h-3 w-3" />
                Voice
              </Button>
              <Button
                size="sm"
                variant="default"
                className="h-7 px-2 text-xs"
                onClick={() => void joinVideoChat(true)}
              >
                <Video className="mr-1 h-3 w-3" />
                Video
              </Button>
            </>
          ) : (
            <>
              <Button
                size="icon"
                variant={audioMuted ? "destructive" : "secondary"}
                className="h-7 w-7"
                onClick={toggleMic}
              >
                {audioMuted ? (
                  <MicOff className="h-3.5 w-3.5" />
                ) : (
                  <Mic className="h-3.5 w-3.5" />
                )}
              </Button>
              <Button
                size="icon"
                variant={videoMuted ? "secondary" : "default"}
                className="h-7 w-7"
                onClick={() => void toggleCam()}
              >
                {videoMuted ? (
                  <VideoOff className="h-3.5 w-3.5" />
                ) : (
                  <Video className="h-3.5 w-3.5" />
                )}
              </Button>
              <Popover onOpenChange={(o) => o && void loadDevices()}>
                <PopoverTrigger asChild>
                  <Button size="icon" variant="ghost" className="h-7 w-7">
                    <Settings2 className="h-3.5 w-3.5" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64 space-y-2">
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground">Mic</span>
                    <Select value={audioIn} onValueChange={setAudioIn}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Default" />
                      </SelectTrigger>
                      <SelectContent>
                        {audioInputs.map((d) => (
                          <SelectItem key={d.deviceId} value={d.deviceId}>
                            {d.label || "Microphone"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs text-muted-foreground">Camera</span>
                    <Select value={videoIn} onValueChange={setVideoIn}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Default" />
                      </SelectTrigger>
                      <SelectContent>
                        {videoInputs.map((d) => (
                          <SelectItem key={d.deviceId} value={d.deviceId}>
                            {d.label || "Camera"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {audioOutputs.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-xs text-muted-foreground">
                        Speaker
                      </span>
                      <Select value={audioOut} onValueChange={setAudioOut}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Default" />
                        </SelectTrigger>
                        <SelectContent>
                          {audioOutputs.map((d) => (
                            <SelectItem key={d.deviceId} value={d.deviceId}>
                              {d.label || "Speaker"}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </PopoverContent>
              </Popover>
              <Button
                size="icon"
                variant="destructive"
                className="h-7 w-7"
                onClick={leaveVideoChat}
              >
                <PhoneOff className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {roster.map((u) => {
          const isSelf = u.id === selfId;
          const displayName = nameMap[u.id] || u.id.slice(0, 6);
          const isSpeaking = Boolean(speaking[u.id]);
          const vol = peerVolumes[u.id] ?? 1;
          const isLocallyMuted = Boolean(peerMuted[u.id]);

          return (
            <div
              key={u.id}
              className={`relative flex w-24 flex-col items-center rounded-md border bg-muted/40 p-1.5 ${
                isSpeaking ? "ring-2 ring-primary" : ""
              }`}
            >
              {u.isVideoChat && !u.isVideoMuted ? (
                <video
                  ref={(el) => {
                    if (isSelf) localVideoRef.current = el;
                    else if (el) {
                      remoteVideoRefs.current.set(u.id, el);
                      const streams = remoteStreamsRef.current.get(u.id);
                      if (streams && el.srcObject !== streams.video) {
                        el.srcObject = streams.video;
                      }
                    }
                  }}
                  autoPlay
                  playsInline
                  muted
                  className="h-14 w-full rounded object-cover"
                />
              ) : (
                <Avatar className="h-10 w-10">
                  <AvatarImage src={pictureMap[u.id]} alt={displayName} />
                  <AvatarFallback className="text-xs">
                    {displayName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              )}

              {!isSelf && u.isVideoChat && (
                <audio
                  ref={(el) => {
                    if (el) {
                      remoteAudioRefs.current.set(u.id, el);
                      el.volume = isLocallyMuted ? 0 : vol;
                      const streams = remoteStreamsRef.current.get(u.id);
                      if (streams && el.srcObject !== streams.audio) {
                        el.srcObject = streams.audio;
                      }
                    }
                  }}
                  autoPlay
                />
              )}

              <span className="mt-1 w-full truncate text-center text-[10px]">
                {displayName}
              </span>

              {!isSelf && u.isVideoChat && (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="absolute right-1 top-1 rounded bg-background/80 p-0.5"
                    >
                      {isLocallyMuted ? (
                        <VolumeX className="h-3 w-3" />
                      ) : (
                        <Volume2 className="h-3 w-3" />
                      )}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-40 space-y-2 p-2">
                    <div className="flex items-center justify-between text-xs">
                      <span>Volume</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPeerMuted((p) => ({ ...p, [u.id]: !p[u.id] }))
                        }
                      >
                        {isLocallyMuted ? "Unmute" : "Mute"}
                      </button>
                    </div>
                    <Slider
                      min={0}
                      max={1}
                      step={0.05}
                      value={[isLocallyMuted ? 0 : vol]}
                      onValueChange={([v]) =>
                        setPeerVolumes((p) => ({ ...p, [u.id]: v }))
                      }
                    />
                  </PopoverContent>
                </Popover>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
