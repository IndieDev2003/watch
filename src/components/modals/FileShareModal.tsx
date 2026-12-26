"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { useMetadata } from "@/components/providers/MetadataProvider";
import { isClientTranscodeSupported } from "@/utils/clientTranscode";
import { isHlsPublishSupported } from "@/utils/hlsPublisher";

export function FileShareModal({
  open,
  onOpenChange,
  onStart,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStart: (options: {
    relay: boolean;
    direct: boolean;
    convert: boolean;
  }) => void;
}) {
  const { isSubscriber } = useMetadata();
  const [convert, setConvert] = useState(false);
  const canTranscode =
    typeof window !== "undefined" && isClientTranscodeSupported();
  const canRelay = typeof window !== "undefined" && isHlsPublishSupported();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Share a Local File</DialogTitle>
          <DialogDescription>
            Stream a video file directly from your device with no server upload.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Free — P2P Stream</CardTitle>
                <Badge variant="secondary">Free</Badge>
              </div>
              <CardDescription>
                Streams via WebRTC directly to each viewer in your room.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                className="w-full"
                onClick={() => {
                  onStart({ relay: false, direct: false, convert });
                  onOpenChange(false);
                }}
              >
                Choose File (P2P)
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
                Encodes once in your browser and fans out to unlimited viewers.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                className="w-full"
                variant="secondary"
                disabled={!isSubscriber || !canRelay}
                onClick={() => {
                  onStart({ relay: true, direct: false, convert });
                  onOpenChange(false);
                }}
              >
                {!canRelay
                  ? "WebCodecs not supported in this browser"
                  : isSubscriber
                    ? "Choose File (Relay)"
                    : "Requires WatchParty Plus"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">
                  Plus — Direct Byte-Range P2P
                </CardTitle>
                <Badge>Plus</Badge>
              </div>
              <CardDescription>
                Sends original bytes over WebRTC DataChannel with independent
                audio track selection and full quality.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                className="w-full"
                variant="secondary"
                disabled={!isSubscriber}
                onClick={() => {
                  onStart({ relay: false, direct: true, convert });
                  onOpenChange(false);
                }}
              >
                {isSubscriber
                  ? "Choose File (Direct)"
                  : "Requires WatchParty Plus"}
              </Button>
            </CardContent>
          </Card>

          {canTranscode && (
            <div className="flex items-center space-x-2 pt-1">
              <Checkbox
                id="fileshare-convert"
                checked={convert}
                onCheckedChange={(c) => setConvert(Boolean(c))}
              />
              <Label htmlFor="fileshare-convert" className="text-sm font-normal">
                Convert incompatible codecs in browser (MKV, HEVC, AC-3)
              </Label>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
