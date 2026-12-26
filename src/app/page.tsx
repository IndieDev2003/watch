"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FileVideo,
  MessageSquare,
  MonitorUp,
  PlayCircle,
  Plus,
  Users,
  Youtube,
} from "lucide-react";
import { toast } from "sonner";
import { TopBar } from "@/components/layout/TopBar";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { createNewRoom } from "@/utils/mediaUtils";

const FEATURES = [
  {
    icon: Youtube,
    title: "YouTube & Web Videos",
    description: "Paste any YouTube, HTTP, HLS (.m3u8), or DASH (.mpd) link.",
  },
  {
    icon: MonitorUp,
    title: "Screen Sharing",
    description: "Share tabs, windows, or your screen via P2P or R2 HLS relay.",
  },
  {
    icon: FileVideo,
    title: "Stream Local Files",
    description:
      "Stream MP4/MKV directly with optional browser WebCodecs conversion.",
  },
  {
    icon: Users,
    title: "Video & Voice Chat",
    description:
      "Full-mesh WebRTC video/audio chat with speaking rings and device pickers.",
  },
  {
    icon: MessageSquare,
    title: "Real-Time Chat & Reactions",
    description: "Replies, emoji reactions, inline images, and owner moderation.",
  },
  {
    icon: PlayCircle,
    title: "Synced Playlists & Subtitles",
    description: "Auto-advance playlists, .srt/.vtt uploads, and OpenSubtitles.",
  },
];

export default function HomePage() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  // Legacy hash redirect (/#room-name -> /watch/room-name)
  useEffect(() => {
    if (window.location.hash && window.location.pathname === "/") {
      const slug = window.location.hash.slice(1);
      if (slug) {
        router.replace(`/watch/${slug}`);
      }
    }
  }, [router]);

  const handleStart = async () => {
    setCreating(true);
    try {
      const slug = await createNewRoom();
      router.push(`/watch/${slug}`);
    } catch {
      toast.error("Failed to create room");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar hideNewRoom />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-16 px-4 py-16">
        <section className="space-y-6 text-center">
          <Badge variant="secondary">Next.js · Cloudflare Workers · WebRTC</Badge>
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
            Watch videos together, in sync.
          </h1>
          <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
            Create a room in one click and watch YouTube, HLS/DASH streams,
            torrents, local files, or screen shares together with real-time chat
            and video calling.
          </p>
          <div className="flex justify-center gap-3">
            <Button size="lg" onClick={handleStart} disabled={creating}>
              <Plus className="mr-2 h-5 w-5" />
              {creating ? "Creating..." : "Create a Room"}
            </Button>
          </div>
          <div className="mx-auto mt-8 overflow-hidden rounded-lg border shadow-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/screenshot4.png"
              alt="WatchParty room screenshot"
              className="w-full"
            />
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, description }) => (
            <Card key={title}>
              <CardHeader>
                <Icon className="mb-2 h-6 w-6 text-primary" />
                <CardTitle className="text-lg">{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </section>
      </main>

      <Footer />
    </div>
  );
}
