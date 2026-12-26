"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import type { PlaylistVideo } from "@shared/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { examples } from "@/utils/examples";
import {
  getMediaPathResults,
  getYouTubeResults,
  isHttp,
  isMagnet,
  isYouTube,
} from "@/utils/mediaUtils";
import { ChatVideoCard } from "./ChatVideoCard";

export function ComboBox({
  value,
  disabled,
  mediaPath,
  onSubmit,
  onAddPlaylist,
}: {
  value: string;
  disabled?: boolean;
  mediaPath?: string | null;
  onSubmit: (url: string) => void;
  onAddPlaylist: (url: string) => void;
}) {
  const [input, setInput] = useState(value);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<PlaylistVideo[]>(examples);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setInput(value);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const trimmed = input.trim();
    if (!trimmed) {
      if (mediaPath) {
        setLoading(true);
        getMediaPathResults(mediaPath)
          .then((items) => setResults(items.length > 0 ? items : examples))
          .finally(() => setLoading(false));
      } else {
        setResults(examples);
      }
      return;
    }

    if (isHttp(trimmed) || isMagnet(trimmed)) {
      setResults([
        {
          url: trimmed,
          name: trimmed,
          duration: 0,
          type: isMagnet(trimmed)
            ? "magnet"
            : isYouTube(trimmed)
              ? "youtube"
              : "file",
        },
      ]);
      return;
    }

    const timer = setTimeout(() => {
      setLoading(true);
      getYouTubeResults(trimmed)
        .then(setResults)
        .finally(() => setLoading(false));
    }, 350);
    return () => clearTimeout(timer);
  }, [input, open, mediaPath]);

  const handleSelect = (url: string) => {
    setInput(url);
    setOpen(false);
    onSubmit(url);
  };

  return (
    <div className="relative flex-1">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || disabled) return;
          handleSelect(input.trim());
        }}
        className="relative flex items-center"
      >
        <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          value={input}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          onChange={(e) => {
            setInput(e.target.value);
            setOpen(true);
          }}
          placeholder="Paste video URL, magnet link, or search YouTube..."
          className="pl-9 pr-9"
        />
        {input && !disabled && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute right-1 h-7 w-7"
            onClick={() => setInput("")}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </form>

      {open && !disabled && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 rounded-md border bg-popover p-1 shadow-lg">
          <ScrollArea className="max-h-80">
            {loading ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                Searching...
              </div>
            ) : results.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                No results found
              </div>
            ) : (
              results.map((item, idx) => (
                <ChatVideoCard
                  key={`${item.url}-${idx}`}
                  video={item}
                  onSelect={() => handleSelect(item.url)}
                  onAddPlaylist={() => {
                    onAddPlaylist(item.url);
                    setOpen(false);
                  }}
                />
              ))
            )}
          </ScrollArea>
        </div>
      )}
    </div>
  );
}
