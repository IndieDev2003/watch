"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { useMetadata } from "@/components/providers/MetadataProvider";
import {
  changeEmail,
  deleteUser,
  linkSocial,
  sendVerificationEmail,
  signOut,
} from "@/lib/auth-client";

export function ProfileModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { user, isSubscriber } = useMetadata();
  const [newEmail, setNewEmail] = useState("");
  const [loading, setLoading] = useState(false);

  if (!user) return null;

  const handleManageSub = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ returnUrl: window.location.href }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(data.error ?? "Unable to open billing portal");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleChangeEmail = async () => {
    if (!newEmail.trim()) return;
    setLoading(true);
    try {
      const res = await changeEmail({ newEmail: newEmail.trim() });
      if (res.error) {
        toast.error(res.error.message ?? "Failed to update email");
      } else {
        toast.success("Email update initiated. Check your inbox.");
        setNewEmail("");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    setLoading(true);
    try {
      const res = await deleteUser();
      if (res.error) {
        toast.error(res.error.message ?? "Failed to delete account");
        return;
      }
      toast.success("Account deleted");
      onOpenChange(false);
      window.location.href = "/";
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {user.name}
            {isSubscriber && <Badge>Plus</Badge>}
          </DialogTitle>
          <DialogDescription>{user.email}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {!user.emailVerified && (
            <Button
              variant="outline"
              className="w-full"
              onClick={async () => {
                await sendVerificationEmail({ email: user.email });
                toast.success("Verification email sent");
              }}
            >
              Verify Email
            </Button>
          )}

          <div className="space-y-2">
            <Label htmlFor="change-email-input">Change Email</Label>
            <div className="flex gap-2">
              <Input
                id="change-email-input"
                type="email"
                placeholder="new@example.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
              <Button
                variant="secondary"
                disabled={loading || !newEmail}
                onClick={handleChangeEmail}
              >
                Update
              </Button>
            </div>
          </div>

          <Separator />

          <div className="flex flex-col gap-2">
            {isSubscriber && (
              <Button
                variant="outline"
                disabled={loading}
                onClick={handleManageSub}
              >
                Manage Subscription
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() =>
                void linkSocial({
                  provider: "discord",
                  callbackURL: window.location.href,
                })
              }
            >
              Link Discord Account
            </Button>
          </div>

          <Separator />

          <div className="flex items-center justify-between gap-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" size="sm">
                  Delete Account
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete account?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This permanently deletes your account, permanent rooms, and
                    subscription metadata. This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDeleteAccount}>
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await signOut();
                onOpenChange(false);
                window.location.reload();
              }}
            >
              Sign Out
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
