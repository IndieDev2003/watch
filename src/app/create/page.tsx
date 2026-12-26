"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createNewRoom } from "@/utils/mediaUtils";

function CreateRoomInner() {
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    const video = params.get("video") ?? undefined;
    createNewRoom(video)
      .then((slug) => router.replace(`/watch/${slug}`))
      .catch(() => router.replace("/"));
  }, [params, router]);

  return (
    <div className="flex min-h-screen items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      Creating your room...
    </div>
  );
}

export default function CreatePage() {
  return (
    <Suspense>
      <CreateRoomInner />
    </Suspense>
  );
}
