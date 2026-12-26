"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowDown, Crown, Reply, Send, SmilePlus, X } from "lucide-react";
import type { ChatMessage, ChatPayload, StringDict } from "@shared/types";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  formatTimestamp,
  getColorForString,
  isEmojiString,
} from "@/utils/mediaUtils";
import { UserMenu } from "./UserMenu";

const EmojiPicker = dynamic(() => import("@emoji-mart/react"), { ssr: false });

const IMAGE_URL_RE = /^https?:\/\/\S+\.(?:png|jpe?g|gif|webp)(?:\?\S*)?$/i;

function formatSystemCmd(msg: ChatMessage): string {
  switch (msg.cmd) {
    case "host":
      return `changed the video to ${msg.msg ?? ""}`;
    case "playlistAdd":
      return `added ${msg.msg ?? ""} to the playlist`;
    case "seek":
      return `jumped to ${formatTimestamp(Number(msg.msg ?? 0))}`;
    case "play":
      return `started the video at ${formatTimestamp(msg.videoTS ?? 0)}`;
    case "pause":
      return `paused the video at ${formatTimestamp(msg.videoTS ?? 0)}`;
    case "playbackRate":
      return `set playback speed to ${msg.msg === "0" ? "Auto" : `${msg.msg}x`}`;
    case "lock":
      return "locked the room";
    case "unlock":
      return "unlocked the room";
    default:
      return msg.msg ?? "";
  }
}

export function Chat({
  chat,
  nameMap,
  pictureMap,
  clientId,
  isOwner,
  isChatDisabled,
  onSendChat,
  onAddReaction,
  onRemoveReaction,
  onDeleteMessage,
  onDeleteAllByUser,
  onKickUser,
}: {
  chat: ChatMessage[];
  nameMap: StringDict;
  pictureMap: StringDict;
  clientId: string;
  isOwner: boolean;
  isChatDisabled: boolean;
  onSendChat: (payload: ChatPayload) => void;
  onAddReaction: (value: string, msg: ChatMessage) => void;
  onRemoveReaction: (value: string, msg: ChatMessage) => void;
  onDeleteMessage: (msg: ChatMessage) => void;
  onDeleteAllByUser: (userId: string) => void;
  onKickUser: (userId: string) => void;
}) {
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [emojiData, setEmojiData] = useState<unknown>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isNearBottom) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chat.length, isNearBottom]);

  const loadEmojiData = async () => {
    if (emojiData) return;
    const mod = await import("@emoji-mart/data");
    setEmojiData(mod.default);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || isChatDisabled) return;
    onSendChat({
      msg: trimmed,
      ...(replyTo
        ? { replyToId: replyTo.id, replyToTimestamp: replyTo.timestamp }
        : {}),
    });
    setText("");
    setReplyTo(null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col rounded-md border bg-card">
      <div className="flex items-center justify-between border-b px-3 py-2 text-sm font-medium">
        <span>Chat</span>
        {isChatDisabled && (
          <Badge variant="secondary" className="text-[10px]">
            Disabled
          </Badge>
        )}
      </div>

      <div className="relative flex-1 min-h-0">
        <ScrollArea
          className="h-full"
          viewportRef={viewportRef}
          onScroll={(e) => {
            const el = e.currentTarget as HTMLDivElement;
            const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
            setIsNearBottom(dist < 80);
          }}
        >
          <div className="space-y-2 p-3 text-sm">
            {chat.map((msg) => {
              const displayName =
                nameMap[msg.id] || msg.id.slice(0, 6);
              const color = getColorForString(msg.id);
              const isReplyToSelf = msg.replyToUserId === clientId;

              if (msg.system) {
                return (
                  <div
                    key={`${msg.id}-${msg.timestamp}`}
                    className="text-xs italic text-muted-foreground"
                  >
                    <span className="font-medium" style={{ color }}>
                      {displayName}
                    </span>{" "}
                    {formatSystemCmd(msg)}
                  </div>
                );
              }

              const content = msg.msg ?? "";
              const isImg = IMAGE_URL_RE.test(content.trim());
              const isEmojiOnly = isEmojiString(content);

              return (
                <div
                  key={`${msg.id}-${msg.timestamp}`}
                  className={`group rounded-md px-1.5 py-1 hover:bg-muted/50 ${
                    isReplyToSelf ? "border-l-2 border-primary bg-muted/30" : ""
                  }`}
                >
                  {msg.replyToMsg && (
                    <div className="mb-1 flex items-center gap-1 truncate text-xs text-muted-foreground">
                      <Reply className="h-3 w-3 shrink-0" />
                      <span className="font-medium">
                        {msg.replyToUserId
                          ? nameMap[msg.replyToUserId] ||
                            msg.replyToUserId.slice(0, 6)
                          : "User"}
                        :
                      </span>
                      <span className="truncate">{msg.replyToMsg}</span>
                    </div>
                  )}

                  <div className="flex items-start gap-2">
                    <Avatar className="mt-0.5 h-6 w-6 shrink-0">
                      <AvatarImage src={pictureMap[msg.id]} alt={displayName} />
                      <AvatarFallback className="text-[10px]">
                        {displayName.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <UserMenu
                          displayName={displayName}
                          nameColor={color}
                          isOwner={isOwner}
                          onDeleteMessage={() => onDeleteMessage(msg)}
                          onDeleteAllByUser={() => onDeleteAllByUser(msg.id)}
                          onKickUser={() => onKickUser(msg.id)}
                        />
                        {msg.isSub && (
                          <Crown className="h-3 w-3 text-primary" />
                        )}
                        <span className="text-[10px] text-muted-foreground">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>

                        <div className="ml-auto hidden items-center gap-0.5 group-hover:flex">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-5 w-5"
                            onClick={() => setReplyTo(msg)}
                          >
                            <Reply className="h-3 w-3" />
                          </Button>
                          <Popover
                            onOpenChange={(open) => open && void loadEmojiData()}
                          >
                            <PopoverTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-5 w-5"
                              >
                                <SmilePlus className="h-3 w-3" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent
                              align="end"
                              className="w-auto border-0 bg-transparent p-0 shadow-none"
                            >
                              {emojiData ? (
                                <EmojiPicker
                                  data={emojiData}
                                  theme="dark"
                                  onEmojiSelect={(e: { native?: string }) => {
                                    if (e.native) onAddReaction(e.native, msg);
                                  }}
                                />
                              ) : null}
                            </PopoverContent>
                          </Popover>
                        </div>
                      </div>

                      {isImg ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={content.trim()}
                          alt=""
                          className="mt-1 max-h-48 rounded border object-contain"
                        />
                      ) : (
                        <p
                          className={`break-words whitespace-pre-wrap ${
                            isEmojiOnly ? "text-2xl leading-tight" : ""
                          }`}
                        >
                          {content}
                        </p>
                      )}

                      {msg.reactions &&
                        Object.keys(msg.reactions).length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {Object.entries(msg.reactions).map(
                              ([emoji, users]) => {
                                const reacted = users.includes(clientId);
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() =>
                                      reacted
                                        ? onRemoveReaction(emoji, msg)
                                        : onAddReaction(emoji, msg)
                                    }
                                    className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs ${
                                      reacted
                                        ? "border-primary bg-primary/20"
                                        : "bg-muted"
                                    }`}
                                  >
                                    <span>{emoji}</span>
                                    <span>{users.length}</span>
                                  </button>
                                );
                              }
                            )}
                          </div>
                        )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>
        </ScrollArea>

        {!isNearBottom && (
          <Button
            size="sm"
            variant="secondary"
            className="absolute bottom-2 left-1/2 -translate-x-1/2 shadow"
            onClick={() =>
              endRef.current?.scrollIntoView({ behavior: "smooth" })
            }
          >
            <ArrowDown className="mr-1 h-3 w-3" />
            Latest
          </Button>
        )}
      </div>

      {replyTo && (
        <div className="flex items-center justify-between gap-2 border-t bg-muted/50 px-3 py-1.5 text-xs">
          <span className="truncate text-muted-foreground">
            Replying to{" "}
            <strong className="text-foreground">
              {nameMap[replyTo.id] || replyTo.id.slice(0, 6)}
            </strong>
            : {replyTo.msg}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="h-5 w-5"
            onClick={() => setReplyTo(null)}
          >
            <X className="h-3 w-3" />
          </Button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2 border-t p-2">
        <Input
          value={text}
          maxLength={10_000}
          disabled={isChatDisabled}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            isChatDisabled ? "Chat is disabled" : "Send a message..."
          }
        />
        <Button
          type="submit"
          size="icon"
          disabled={isChatDisabled || !text.trim()}
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
