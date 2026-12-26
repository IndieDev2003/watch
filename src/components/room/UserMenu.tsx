"use client";

import { Ban, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function UserMenu({
  displayName,
  nameColor,
  isOwner,
  onDeleteMessage,
  onDeleteAllByUser,
  onKickUser,
}: {
  displayName: string;
  nameColor: string;
  isOwner: boolean;
  onDeleteMessage: () => void;
  onDeleteAllByUser: () => void;
  onKickUser: () => void;
}) {
  if (!isOwner) {
    return (
      <span className="font-semibold" style={{ color: nameColor }}>
        {displayName}
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="cursor-pointer font-semibold hover:underline"
          style={{ color: nameColor }}
        >
          {displayName}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={onDeleteMessage}>
          <Trash2 className="mr-2 h-4 w-4" />
          Delete message
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onDeleteAllByUser}>
          <Trash2 className="mr-2 h-4 w-4" />
          Delete all from user
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={onKickUser}
          className="text-destructive focus:text-destructive"
        >
          <Ban className="mr-2 h-4 w-4" />
          Kick user
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
