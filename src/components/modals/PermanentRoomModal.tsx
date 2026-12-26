"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function PermanentRoomModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Temporary vs Permanent Rooms</DialogTitle>
          <DialogDescription>
            Claim a room to keep it permanently and customize its settings.
          </DialogDescription>
        </DialogHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Feature</TableHead>
              <TableHead>Temporary</TableHead>
              <TableHead>Permanent</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Lifetime</TableCell>
              <TableCell className="text-muted-foreground">
                Expires after 24h idle
              </TableCell>
              <TableCell>Saved to your account</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Password & moderation</TableCell>
              <TableCell className="text-muted-foreground">No</TableCell>
              <TableCell>Yes</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Media path presets</TableCell>
              <TableCell className="text-muted-foreground">No</TableCell>
              <TableCell>Yes</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Vanity URL & branding</TableCell>
              <TableCell className="text-muted-foreground">No</TableCell>
              <TableCell>Plus subscribers</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </DialogContent>
    </Dialog>
  );
}
