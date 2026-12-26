"use client";

import { useState } from "react";
import { Search, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";

interface OpenSubtitleResult {
  id: string;
  attributes: {
    release?: string;
    files?: Array<{ file_id: number; file_name?: string }>;
  };
}

export function SubtitleModal({
  open,
  onOpenChange,
  subtitleUrl,
  showSubtitles,
  onToggleLocal,
  onSetRoomSubtitle,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subtitleUrl: string;
  showSubtitles: boolean;
  onToggleLocal: (show: boolean) => void;
  onSetRoomSubtitle: (url: string) => void;
}) {
  const [urlInput, setUrlInput] = useState(subtitleUrl);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<OpenSubtitleResult[]>([]);
  const [searching, setSearching] = useState(false);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      toast.error("Subtitle file must be <= 1 MB");
      return;
    }
    const text = await file.text();
    const res = await fetch("/api/subtitle", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: text,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(err.error ?? "Subtitle upload failed");
      return;
    }
    const data = (await res.json()) as { hash: string };
    const link = `/api/subtitle/${data.hash}`;
    onSetRoomSubtitle(link);
    setUrlInput(link);
    toast.success("Subtitles uploaded");
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(
        `/api/subtitles/search?title=${encodeURIComponent(query.trim())}`
      );
      if (res.ok) {
        setResults((await res.json()) as OpenSubtitleResult[]);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleDownload = async (fileId: number) => {
    const res = await fetch(`/api/subtitles/download?file_id=${fileId}`);
    if (!res.ok) {
      toast.error("Failed to download subtitles");
      return;
    }
    const data = (await res.json()) as { link: string };
    onSetRoomSubtitle(data.link);
    setUrlInput(data.link);
    toast.success("Subtitles loaded");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Subtitles</DialogTitle>
          <DialogDescription>
            Toggle captions, upload an .srt/.vtt file, or search OpenSubtitles.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Label>Show Subtitles (local)</Label>
            <Switch checked={showSubtitles} onCheckedChange={onToggleLocal} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="subtitle-url">Room Subtitle URL</Label>
            <div className="flex gap-2">
              <Input
                id="subtitle-url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://... or /api/subtitle/..."
              />
              <Button
                variant="secondary"
                onClick={() => onSetRoomSubtitle(urlInput)}
              >
                Set
              </Button>
            </div>
          </div>

          <div>
            <Label className="mb-1.5 block">Upload .srt / .vtt</Label>
            <Button variant="outline" className="w-full" asChild>
              <label className="cursor-pointer">
                <Upload className="mr-2 h-4 w-4" />
                Choose subtitle file
                <input
                  type="file"
                  accept=".srt,.vtt"
                  className="hidden"
                  onChange={handleUpload}
                />
              </label>
            </Button>
          </div>

          <Separator />

          <form onSubmit={handleSearch} className="flex gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search OpenSubtitles..."
            />
            <Button type="submit" variant="secondary" disabled={searching}>
              <Search className="h-4 w-4" />
            </Button>
          </form>

          {results.length > 0 && (
            <ScrollArea className="max-h-48 pr-3">
              <div className="space-y-1">
                {results.map((item) => {
                  const file = item.attributes.files?.[0];
                  if (!file) return null;
                  return (
                    <Button
                      key={item.id}
                      variant="ghost"
                      className="h-auto w-full justify-start py-1.5 text-left text-xs"
                      onClick={() => void handleDownload(file.file_id)}
                    >
                      {file.file_name || item.attributes.release || "Subtitle"}
                    </Button>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
