"use client";

import { Film, ListPlus, Magnet, Play, PlaySquare, Trash2, Youtube } from "lucide-react";
import type { PlaylistVideo } from "@shared/types";
import { Button } from "@/components/ui/button";
import { decodeEntities, formatTimestamp } from "@/utils/mediaUtils";

export function ChatVideoCard({
  video,
  onSelect,
  onAddPlaylist,
  onPlayNext,
  onRemove,
  compact,
}: {
  video: PlaylistVideo;
  onSelect?: () => void;
  onAddPlaylist?: () => void;
  onPlayNext?: () => void;
  onRemove?: () => void;
  compact?: boolean;
}) {
  const Icon =
    video.type === "youtube"
      ? Youtube
      : video.type === "magnet"
        ? Magnet
        : Film;

  return (
    <div
      className="flex w-full cursor-pointer items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-accent"
      onClick={onSelect}
    >
      <div className="relative flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
        {video.img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={video.img}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <Icon className="h-5 w-5 text-muted-foreground" />
        )}
        {video.duration > 0 && (
          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 text-[10px] text-white">
            {formatTimestamp(video.duration)}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div
          className={`truncate font-medium ${compact ? "text-xs" : "text-sm"}`}
        >
          {decodeEntities(video.name)}
        </div>
        <div className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          <Icon className="h-3 w-3 shrink-0" />
          <span className="truncate">{video.channel || video.url}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {onAddPlaylist && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Add to playlist"
            onClick={(e) => {
              e.stopPropagation();
              onAddPlaylist();
            }}
          >
            <ListPlus className="h-4 w-4" />
          </Button>
        )}
        {onPlayNext && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Move to next"
            onClick={(e) => {
              e.stopPropagation();
              onPlayNext();
            }}
          >
            <PlaySquare className="h-4 w-4" />
          </Button>
        )}
        {onRemove && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            title="Remove"
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            <Trash2 className="h-3.5 w-3.5 text-destructive" />
          </Button>
        )}
        {!onAddPlaylist && !onPlayNext && !onRemove && onSelect && (
          <Play className="h-3.5 w-3.5 text-muted-foreground" />
        )}
      </div>
    </div>
  );
}
