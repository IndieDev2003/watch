"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Crown,
  Github,
  LogIn,
  Plus,
  Trash2,
  User as UserIcon,
  FolderOpen,
} from "lucide-react";
import { toast } from "sonner";
import type { OwnedRoomSummary } from "@shared/types";
import { useMetadata } from "@/components/providers/MetadataProvider";
import { LoginModal } from "@/components/modals/LoginModal";
import { ProfileModal } from "@/components/modals/ProfileModal";
import { SubscribeModal } from "@/components/modals/SubscribeModal";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { createNewRoom, getGravatarUrl } from "@/utils/mediaUtils";

export interface TopBarProps {
  hideNewRoom?: boolean;
  roomTitle?: string | null;
  roomDescription?: string | null;
  roomTitleColor?: string | null;
}

export function TopBar({
  hideNewRoom,
  roomTitle,
  roomDescription,
  roomTitleColor,
}: TopBarProps) {
  const router = useRouter();
  const { user, isSubscriber, authDisabled } = useMetadata();
  const [loginOpen, setLoginOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [subscribeOpen, setSubscribeOpen] = useState(false);
  const [rooms, setRooms] = useState<OwnedRoomSummary[]>([]);
  const [creating, setCreating] = useState(false);

  const handleCreateRoom = async () => {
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

  const loadMyRooms = async () => {
    try {
      const res = await fetch("/api/rooms");
      if (res.ok) {
        setRooms((await res.json()) as OwnedRoomSummary[]);
      }
    } catch {
      // Ignore
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    try {
      const res = await fetch(
        `/api/rooms?roomId=${encodeURIComponent(roomId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setRooms((prev) => prev.filter((r) => r.roomId !== roomId));
        toast.success("Room deleted");
      }
    } catch {
      toast.error("Failed to delete room");
    }
  };

  return (
    <header className="border-b bg-card/50 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1920px] items-center justify-between gap-4 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo192.png"
              alt="WatchParty"
              className="h-8 w-8 rounded-md"
            />
            {!roomTitle && (
              <span className="text-lg font-semibold tracking-tight">
                WatchParty
              </span>
            )}
          </Link>
          {roomTitle && (
            <div className="min-w-0">
              <div
                className="truncate text-base font-semibold leading-tight"
                style={roomTitleColor ? { color: roomTitleColor } : undefined}
              >
                {roomTitle}
              </div>
              {roomDescription && (
                <div className="truncate text-xs text-muted-foreground">
                  {roomDescription}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!hideNewRoom && (
            <Button
              size="sm"
              onClick={handleCreateRoom}
              disabled={creating}
            >
              <Plus className="mr-1 h-4 w-4" />
              New Room
            </Button>
          )}

          {user && (
            <DropdownMenu onOpenChange={(open) => open && void loadMyRooms()}>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <FolderOpen className="mr-1 h-4 w-4" />
                  <span className="hidden sm:inline">My Rooms</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel>Permanent Rooms</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {rooms.length === 0 ? (
                  <DropdownMenuItem disabled>No saved rooms yet</DropdownMenuItem>
                ) : (
                  rooms.map((r) => {
                    const href = r.vanity
                      ? `/r/${r.vanity}`
                      : `/watch/${r.roomId.replace(/^\/+/, "")}`;
                    return (
                      <DropdownMenuItem
                        key={r.roomId}
                        className="flex items-center justify-between gap-2"
                        onSelect={() => router.push(href)}
                      >
                        <span className="truncate">
                          {r.roomTitle || r.vanity || r.roomId.replace(/^\/+/, "")}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 shrink-0"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteRoom(r.roomId);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </DropdownMenuItem>
                    );
                  })
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {!isSubscriber && !authDisabled && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSubscribeOpen(true)}
            >
              <Crown className="mr-1 h-4 w-4" />
              <span className="hidden sm:inline">Plus</span>
            </Button>
          )}

          <Button variant="ghost" size="icon" asChild>
            <a
              href="https://github.com/howardchung/watchparty"
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
            >
              <Github className="h-4 w-4" />
            </a>
          </Button>

          {!authDisabled &&
            (user ? (
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => setProfileOpen(true)}
              >
                <Avatar className="h-5 w-5">
                  <AvatarImage
                    src={user.image || getGravatarUrl(user.email)}
                    alt={user.name}
                  />
                  <AvatarFallback>
                    <UserIcon className="h-3 w-3" />
                  </AvatarFallback>
                </Avatar>
                <span className="hidden sm:inline">{user.name}</span>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLoginOpen(true)}
              >
                <LogIn className="mr-1 h-4 w-4" />
                Sign In
              </Button>
            ))}
        </div>
      </div>

      <LoginModal open={loginOpen} onOpenChange={setLoginOpen} />
      <ProfileModal open={profileOpen} onOpenChange={setProfileOpen} />
      <SubscribeModal open={subscribeOpen} onOpenChange={setSubscribeOpen} />
    </header>
  );
}
