import type { IceServer, IceServersResponse } from "@shared/types";
import { serverConfig } from "./config";

const DEFAULT_STUN: IceServer[] = [
  {
    urls: [
      "stun:stun.cloudflare.com:3478",
      "stun:stun.l.google.com:19302",
    ],
  },
];

let cachedCloudflareServers: { servers: IceServer[]; expiresAt: number } | null =
  null;
let inflightCloudflare: Promise<IceServer[] | null> | null = null;

function getFallbackIceServers(): IceServer[] {
  const servers: IceServer[] = [...DEFAULT_STUN];
  if (serverConfig.CUSTOM_TURN_URL) {
    servers.push({
      urls: serverConfig.CUSTOM_TURN_URL,
      username: serverConfig.CUSTOM_TURN_USERNAME || undefined,
      credential: serverConfig.CUSTOM_TURN_CREDENTIAL || undefined,
    });
  }
  return servers;
}

async function fetchCloudflareTurn(): Promise<IceServer[] | null> {
  const keyId = serverConfig.CLOUDFLARE_TURN_KEY_ID;
  const apiToken = serverConfig.CLOUDFLARE_TURN_API_TOKEN;
  if (!keyId || !apiToken) return null;

  if (
    cachedCloudflareServers &&
    Date.now() < cachedCloudflareServers.expiresAt
  ) {
    return cachedCloudflareServers.servers;
  }

  if (inflightCloudflare) return inflightCloudflare;

  inflightCloudflare = (async () => {
    try {
      const res = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ttl: 86400 }),
        }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { iceServers?: IceServer[] };
      if (!Array.isArray(data.iceServers) || data.iceServers.length === 0) {
        return null;
      }
      cachedCloudflareServers = {
        servers: data.iceServers,
        expiresAt: Date.now() + 3600 * 1000,
      };
      return data.iceServers;
    } catch {
      return cachedCloudflareServers?.servers ?? null;
    } finally {
      inflightCloudflare = null;
    }
  })();

  return inflightCloudflare;
}

export async function getIceServers(
  isSubRoom: boolean
): Promise<IceServersResponse> {
  if (isSubRoom) {
    const cf = await fetchCloudflareTurn();
    if (cf) {
      return { iceServers: cf };
    }
  }
  return { iceServers: getFallbackIceServers() };
}
