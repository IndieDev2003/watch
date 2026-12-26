"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useSession } from "@/lib/auth-client";

export interface MetadataContextValue {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    image?: string | null;
  } | null;
  isSubscriber: boolean;
  beta: boolean;
  streamPath: string;
  authDisabled: boolean;
  isPending: boolean;
  refreshMetadata: () => Promise<void>;
}

const MetadataContext = createContext<MetadataContextValue>({
  user: null,
  isSubscriber: false,
  beta: false,
  streamPath: "",
  authDisabled: false,
  isPending: true,
  refreshMetadata: async () => {},
});

export function MetadataProvider({ children }: { children: React.ReactNode }) {
  const { data: session, isPending } = useSession();
  const [meta, setMeta] = useState({
    isSubscriber: false,
    beta: false,
    streamPath: "",
    authDisabled: false,
  });

  const refreshMetadata = useCallback(async () => {
    try {
      const res = await fetch("/api/metadata");
      if (res.ok) {
        const data = (await res.json()) as typeof meta;
        setMeta(data);
      }
    } catch {
      // Ignore network failure
    }
  }, []);

  useEffect(() => {
    void refreshMetadata();
  }, [session?.user?.id, refreshMetadata]);

  return (
    <MetadataContext.Provider
      value={{
        user: session?.user ?? null,
        isSubscriber: meta.isSubscriber,
        beta: meta.beta,
        streamPath: meta.streamPath,
        authDisabled: meta.authDisabled,
        isPending,
        refreshMetadata,
      }}
    >
      {children}
    </MetadataContext.Provider>
  );
}

export function useMetadata() {
  return useContext(MetadataContext);
}
