"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useMetadata } from "@/components/providers/MetadataProvider";
import { isHlsPublishSupported } from "@/utils/hlsPublisher";

export function ScreenShareModal({
  open,
  onOpenChange,
  onStart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStart: (options: { relay: boolean }) => void;
}) {
  const { isSubscriber } = useMetadata();
  const canRelay = typeof window !== "undefined" && isHlsPublishSupported();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Share Your Screen</DialogTitle>
          <DialogDescription>
            Share a browser tab, application window, or full screen with audio.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Free — P2P Screen Share</CardTitle>
                <Badge variant="secondary">Free</Badge>
              </div>
              <CardDescription>
                Low-latency WebRTC peer-to-peer stream (best for small groups).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                className="w-full"
                onClick={() => {
                  onStart({ relay: false });
                  onOpenChange(false);
                }}
              >
                Start Screen Share (P2P)
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">
                  Plus — Relay HLS (Cloudflare R2)
                </CardTitle>
                <Badge>Plus</Badge>
              </div>
              <CardDescription>
                Upload once and stream smoothly to large rooms.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                className="w-full"
                variant="secondary"
                disabled={!isSubscriber || !canRelay}
                onClick={() => {
                  onStart({ relay: true });
                  onOpenChange(false);
                }}
              >
                {!canRelay
                  ? "WebCodecs not supported"
                  : isSubscriber
                    ? "Start Screen Share (Relay)"
                    : "Requires WatchParty Plus"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </DialogContent>
    </Dialog>
  );
}
