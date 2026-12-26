"use client";

import { useEffect, useState } from "react";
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
import { useMetadata } from "@/components/providers/MetadataProvider";
import { saveRoomPassword } from "@/utils/mediaUtils";
import type { OwnedRoomSummary } from "@shared/types";

export function PasswordModal({
  open,
  roomId,
  onSubmit,
}: {
  open: boolean;
  roomId: string;
  onSubmit: (password: string) => void;
}) {
  const { user } = useMetadata();
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (!open || !user) return;
    fetch("/api/rooms")
      .then((res) => (res.ok ? res.json() : []))
      .then((rooms: OwnedRoomSummary[]) => {
        const normalized = roomId.startsWith("/") ? roomId : `/${roomId}`;
        const match = rooms.find((r) => r.roomId === normalized);
        if (match?.password) {
          saveRoomPassword(roomId, match.password);
          onSubmit(match.password);
        }
      })
      .catch(() => {});
  }, [open, user, roomId, onSubmit]);

  return (
    <Dialog open={open}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Password required</DialogTitle>
          <DialogDescription>
            This room is protected by a password. Enter it to join.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveRoomPassword(roomId, password);
            onSubmit(password);
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="room-password-input">Room Password</Label>
            <Input
              id="room-password-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="submit">Join Room</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
