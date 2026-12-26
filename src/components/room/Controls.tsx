"use client";

import { useState } from "react";
import {
  AudioLines,
  Captions,
  Cpu,
  Gauge,
  Maximize,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { AudioTrackInfo } from "@/utils/mediaTracks";
import { formatTimestamp } from "@/utils/mediaUtils";

const SPEEDS = [
  { label: "Auto", value: 0 },
  { label: "0.25x", value: 0.25 },
  { label: "0.5x", value: 0.5 },
  { label: "0.75x", value: 0.75 },
  { label: "1x", value: 1 },
  { label: "1.25x", value: 1.25 },
  { label: "1.5x", value: 1.5 },
  { label: "2x", value: 2 },
  { label: "3x", value: 3 },
];

export function Controls({
  paused,
  currentTime,
  duration,
  timeRanges,
  isLive,
  behindTime,
  playbackRate,
  loop,
  muted,
  volume,
  hasPlaylist,
  isYouTube,
  isSubtitled,
  disabled,
  audioTracks,
  selectedAudioTrackId,
  showConvert,
  convertEnabled,
  onPlayPause,
  onSkipNext,
  onSync,
  onSeek,
  onPlaybackRate,
  onToggleLoop,
  onOpenSubtitles,
  onYouTubeCaption,
  onSelectAudioTrack,
  onToggleConvert,
  onTheaterMode,
  onFullScreen,
  onToggleMute,
  onVolumeChange,
}: {
  paused: boolean;
  currentTime: number;
  duration: number;
  timeRanges: { start: number; end: number }[];
  isLive: boolean;
  behindTime: number;
  playbackRate: number;
  loop: boolean;
  muted: boolean;
  volume: number;
  hasPlaylist: boolean;
  isYouTube: boolean;
  isSubtitled: boolean;
  disabled: boolean;
  audioTracks: AudioTrackInfo[];
  selectedAudioTrackId: number | null;
  showConvert: boolean;
  convertEnabled: boolean;
  onPlayPause: () => void;
  onSkipNext: () => void;
  onSync: () => void;
  onSeek: (time: number) => void;
  onPlaybackRate: (rate: number) => void;
  onToggleLoop: () => void;
  onOpenSubtitles: () => void;
  onYouTubeCaption: (lang?: string) => void;
  onSelectAudioTrack: (id: number) => void;
  onToggleConvert: () => void;
  onTheaterMode: () => void;
  onFullScreen: () => void;
  onToggleMute: () => void;
  onVolumeChange: (v: number) => void;
}) {
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState(0);

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const pct = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;

  return (
    <div className="space-y-1.5 rounded-md border bg-card px-3 py-2">
      {/* Seek / Progress bar */}
      <div
        className="group relative h-2.5 w-full cursor-pointer overflow-hidden rounded-full bg-secondary"
        onClick={(e) => {
          if (disabled || safeDuration <= 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          onSeek(ratio * safeDuration);
        }}
        onMouseMove={(e) => {
          if (safeDuration <= 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          setHoverPct(ratio * 100);
          setHoverTime(ratio * safeDuration);
        }}
        onMouseLeave={() => setHoverTime(null)}
      >
        {safeDuration > 0 &&
          timeRanges.map((r, i) => (
            <div
              key={i}
              className="absolute top-0 h-full bg-muted-foreground/30"
              style={{
                left: `${(r.start / safeDuration) * 100}%`,
                width: `${Math.max(0, ((r.end - r.start) / safeDuration) * 100)}%`,
              }}
            />
          ))}
        <div
          className="relative h-full bg-primary transition-[width] duration-150"
          style={{ width: `${isLive ? 100 : pct}%` }}
        />
        {hoverTime !== null && (
          <div
            className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded bg-popover px-1.5 py-0.5 text-[10px] shadow"
            style={{ left: `${hoverPct}%` }}
          >
            {formatTimestamp(hoverTime)}
          </div>
        )}
      </div>

      {/* Controls row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                disabled={disabled}
                onClick={onPlayPause}
              >
                {paused ? (
                  <Play className="h-4 w-4" />
                ) : (
                  <Pause className="h-4 w-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{paused ? "Play (Space)" : "Pause (Space)"}</TooltipContent>
          </Tooltip>

          {hasPlaylist && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  disabled={disabled}
                  onClick={onSkipNext}
                >
                  <SkipForward className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Next in playlist</TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={behindTime > 10 ? "default" : "ghost"}
                size="icon"
                className="h-8 w-8"
                disabled={disabled}
                onClick={onSync}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {isLive ? "Jump to live" : "Sync room to my time"}
            </TooltipContent>
          </Tooltip>

          <div className="ml-1 flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
            <span>{formatTimestamp(currentTime)}</span>
            <span>/</span>
            {isLive ? (
              <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">
                LIVE
              </Badge>
            ) : (
              <span>{formatTimestamp(safeDuration)}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {/* Speed menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2 text-xs"
                disabled={disabled}
              >
                <Gauge className="h-3.5 w-3.5" />
                {playbackRate === 0 ? "Auto" : `${playbackRate}x`}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Playback Speed</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {SPEEDS.map((s) => (
                <DropdownMenuItem
                  key={s.value}
                  onSelect={() => onPlaybackRate(s.value)}
                >
                  {s.label}
                  {playbackRate === s.value ? " ✓" : ""}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={loop ? "secondary" : "ghost"}
                size="icon"
                className="h-8 w-8"
                disabled={disabled}
                onClick={onToggleLoop}
              >
                <Repeat className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Toggle Loop</TooltipContent>
          </Tooltip>

          {audioTracks.length > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <AudioLines className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Audio Track</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {audioTracks.map((t) => (
                  <DropdownMenuItem
                    key={t.id}
                    onSelect={() => onSelectAudioTrack(t.id)}
                  >
                    {t.label}
                    {t.id === selectedAudioTrackId ? " ✓" : ""}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {showConvert && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant={convertEnabled ? "secondary" : "ghost"}
                  size="icon"
                  className="h-8 w-8"
                  onClick={onToggleConvert}
                >
                  <Cpu className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                Browser codec conversion: {convertEnabled ? "ON" : "OFF"}
              </TooltipContent>
            </Tooltip>
          )}

          {isYouTube ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <Captions className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>YouTube Captions</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onYouTubeCaption(undefined)}>
                  Off
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onYouTubeCaption("en")}>
                  English
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onYouTubeCaption("es")}>
                  Spanish
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant={isSubtitled ? "secondary" : "ghost"}
                  size="icon"
                  className="h-8 w-8"
                  onClick={onOpenSubtitles}
                >
                  <Captions className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Subtitles</TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={onTheaterMode}
              >
                <Monitor className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Theater Mode (t)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={onFullScreen}
              >
                <Maximize className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Fullscreen (f)</TooltipContent>
          </Tooltip>

          <div className="ml-1 flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onToggleMute}
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </Button>
            <Slider
              className="w-20"
              min={0}
              max={1}
              step={0.05}
              value={[muted ? 0 : volume]}
              onValueChange={([v]) => onVolumeChange(v)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
