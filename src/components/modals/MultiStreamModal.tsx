"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { formatSize } from "@/utils/mediaUtils";

export interface StreamFileOption {
  name: string;
  size: number;
  index: number;
  url?: string;
}

export function MultiStreamModal({
  open,
  onOpenChange,
  files,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  files: StreamFileOption[];
  onSelect: (file: StreamFileOption) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Select a file to play</DialogTitle>
          <DialogDescription>
            This stream contains multiple files. Choose which one to play.
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-80 pr-3">
          <div className="space-y-1.5">
            {files.map((file) => (
              <Button
                key={`${file.index}-${file.name}`}
                variant="outline"
                className="h-auto w-full justify-between gap-3 py-2 text-left"
                onClick={() => {
                  onSelect(file);
                  onOpenChange(false);
                }}
              >
                <span className="truncate font-normal">{file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatSize(file.size)}
                </span>
              </Button>
            ))}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
