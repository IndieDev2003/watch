"use client";

import { useState } from "react";
import { Check, Crown } from "lucide-react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import { useMetadata } from "@/components/providers/MetadataProvider";

const FEATURES = [
  ["Permanent rooms", "1", "20"],
  ["Custom vanity URL & branding", "—", "Yes"],
  ["Screen share relay (HLS)", "—", "Yes"],
  ["File share relay & direct byte-range", "—", "Yes"],
  ["Cloudflare ephemeral TURN", "—", "Yes"],
];

export function SubscribeModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user, isSubscriber } = useMetadata();
  const [loading, setLoading] = useState(false);

  const handleCheckout = async () => {
    if (!user) {
      toast.error("Please sign in first");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ returnUrl: window.location.href }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(data.error ?? "Checkout unavailable");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Crown className="h-5 w-5" />
            WatchParty Plus
          </DialogTitle>
          <DialogDescription>
            Upgrade for $5/month to unlock relay streaming, direct file
            sharing, custom vanity rooms, and more.
          </DialogDescription>
        </DialogHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Feature</TableHead>
              <TableHead className="text-center">Free</TableHead>
              <TableHead className="text-center">Plus</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {FEATURES.map(([label, free, plus]) => (
              <TableRow key={label}>
                <TableCell>{label}</TableCell>
                <TableCell className="text-center text-muted-foreground">
                  {free}
                </TableCell>
                <TableCell className="text-center font-medium">
                  {plus === "Yes" ? (
                    <Check className="mx-auto h-4 w-4 text-primary" />
                  ) : (
                    plus
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {!isSubscriber && (
            <Button onClick={handleCheckout} disabled={loading || !user}>
              {user ? "Subscribe — $5/mo" : "Sign in to Subscribe"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
