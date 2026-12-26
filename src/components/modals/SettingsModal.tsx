"use client";

import { useEffect, useState } from "react";
import { HexColorPicker } from "react-colorful";
import { Info } from "lucide-react";
import type { RoomMeta } from "@shared/types";
import type { SetRoomStatePayload } from "@shared/protocol";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useMetadata } from "@/components/providers/MetadataProvider";
import { getLocalSettings, saveLocalSettings } from "@/utils/mediaUtils";
import { PermanentRoomModal } from "./PermanentRoomModal";

export function SettingsModal({
  open,
  onOpenChange,
  roomMeta,
  locked,
  onLockChange,
  onSetRoomOwner,
  onSaveRoomState,
  onClearChat,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomMeta: RoomMeta | null;
  locked: boolean;
  onLockChange: (locked: boolean) => void;
  onSetRoomOwner: (undo?: boolean) => void;
  onSaveRoomState: (payload: SetRoomStatePayload) => void;
  onClearChat: () => void;
}) {
  const { user, isSubscriber } = useMetadata();
  const isOwner = Boolean(user && roomMeta?.owner === user.id);

  const [disableChatSound, setDisableChatSound] = useState(false);
  const [password, setPassword] = useState("");
  const [mediaPath, setMediaPath] = useState("");
  const [isChatDisabled, setIsChatDisabled] = useState(false);
  const [vanity, setVanity] = useState("");
  const [vanityStatus, setVanityStatus] = useState<string>("");
  const [roomTitle, setRoomTitle] = useState("");
  const [roomDescription, setRoomDescription] = useState("");
  const [roomTitleColor, setRoomTitleColor] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    setDisableChatSound(Boolean(getLocalSettings().disableChatSound));
  }, [open]);

  useEffect(() => {
    if (!open || !roomMeta) return;
    setPassword(roomMeta.password ?? "");
    setMediaPath(roomMeta.mediaPath ?? "");
    setIsChatDisabled(Boolean(roomMeta.isChatDisabled));
    setVanity(roomMeta.vanity ?? "");
    setRoomTitle(roomMeta.roomTitle ?? "");
    setRoomDescription(roomMeta.roomDescription ?? "");
    setRoomTitleColor(roomMeta.roomTitleColor ?? "");
    setVanityStatus("");
  }, [open, roomMeta]);

  useEffect(() => {
    if (!isOwner || !isSubscriber || !vanity.trim()) {
      setVanityStatus("");
      return;
    }
    if (vanity.trim().toLowerCase() === (roomMeta?.vanity ?? "").toLowerCase()) {
      setVanityStatus("");
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/rooms/resolve/${encodeURIComponent(vanity.trim())}`
        );
        if (res.ok) {
          const data = await res.json();
          setVanityStatus(data ? "Already taken" : "Available");
        }
      } catch {
        setVanityStatus("");
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [vanity, isOwner, isSubscriber, roomMeta?.vanity]);

  const handleSave = () => {
    onSaveRoomState({
      password,
      mediaPath,
      isChatDisabled,
      ...(isSubscriber
        ? {
            vanity: vanity.trim(),
            roomTitle,
            roomDescription,
            roomTitleColor,
          }
        : {}),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Room Settings</DialogTitle>
          <DialogDescription>
            Manage playback locking, local preferences, and permanent room
            options.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Lock Room</Label>
              <p className="text-xs text-muted-foreground">
                Only you can change video, seek, or pause.
              </p>
            </div>
            <Switch
              checked={locked}
              disabled={!user}
              onCheckedChange={onLockChange}
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label className="flex items-center gap-1.5">
                Permanent Room
                <button
                  type="button"
                  onClick={() => setInfoOpen(true)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </Label>
              <p className="text-xs text-muted-foreground">
                {roomMeta?.owner
                  ? isOwner
                    ? "You own this room."
                    : "Owned by another user."
                  : "Save this room to your account."}
              </p>
            </div>
            {!roomMeta?.owner ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={!user}
                onClick={() => onSetRoomOwner(false)}
              >
                Make Permanent
              </Button>
            ) : isOwner ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSetRoomOwner(true)}
              >
                Release
              </Button>
            ) : null}
          </div>

          <Separator />

          <div className="flex items-center justify-between">
            <Label>Disable chat notification sound</Label>
            <Switch
              checked={disableChatSound}
              onCheckedChange={(checked) => {
                setDisableChatSound(checked);
                saveLocalSettings({
                  ...getLocalSettings(),
                  disableChatSound: checked,
                });
              }}
            />
          </div>

          {isOwner && (
            <>
              <Separator />
              <div className="space-y-3">
                <h4 className="text-sm font-medium">Owner Settings</h4>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-password">Room Password</Label>
                  <Input
                    id="settings-password"
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Optional password"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-mediapath">Media Path URL</Label>
                  <Input
                    id="settings-mediapath"
                    value={mediaPath}
                    onChange={(e) => setMediaPath(e.target.value)}
                    placeholder="YouTube playlist URL or newline text list URL"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label>Disable Chat</Label>
                  <Switch
                    checked={isChatDisabled}
                    onCheckedChange={setIsChatDisabled}
                  />
                </div>

                <Button
                  variant="destructive"
                  size="sm"
                  onClick={onClearChat}
                >
                  Clear All Chat Messages
                </Button>

                {isSubscriber && (
                  <>
                    <Separator />
                    <h4 className="text-sm font-medium">Plus Branding</h4>

                    <div className="space-y-1.5">
                      <Label htmlFor="settings-vanity">Vanity URL (/r/...)</Label>
                      <Input
                        id="settings-vanity"
                        value={vanity}
                        onChange={(e) => setVanity(e.target.value)}
                        placeholder="my-movie-night"
                      />
                      {vanityStatus && (
                        <p className="text-xs text-muted-foreground">
                          {vanityStatus}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="settings-title">Custom Title</Label>
                      <Input
                        id="settings-title"
                        maxLength={50}
                        value={roomTitle}
                        onChange={(e) => setRoomTitle(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="settings-desc">Custom Description</Label>
                      <Input
                        id="settings-desc"
                        maxLength={120}
                        value={roomDescription}
                        onChange={(e) => setRoomDescription(e.target.value)}
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <Label>Title Color</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button variant="outline" size="sm" className="gap-2">
                            <span
                              className="h-4 w-4 rounded border"
                              style={{
                                backgroundColor: roomTitleColor || "#ffffff",
                              }}
                            />
                            {roomTitleColor || "Default"}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-3">
                          <HexColorPicker
                            color={roomTitleColor || "#ffffff"}
                            onChange={setRoomTitleColor}
                          />
                        </PopoverContent>
                      </Popover>
                    </div>
                  </>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button onClick={handleSave}>Save Settings</Button>
              </DialogFooter>
            </>
          )}
        </div>
      </DialogContent>
      <PermanentRoomModal open={infoOpen} onOpenChange={setInfoOpen} />
    </Dialog>
  );
}
