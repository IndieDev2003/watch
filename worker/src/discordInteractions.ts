import type { Env } from "./env";

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

async function verifyDiscordSignature(
  publicKeyHex: string,
  signatureHex: string,
  timestamp: string,
  body: string
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      hexToBytes(publicKeyHex),
      { name: "Ed25519" },
      false,
      ["verify"]
    );
    const data = new TextEncoder().encode(timestamp + body);
    return await crypto.subtle.verify(
      "Ed25519",
      key,
      hexToBytes(signatureHex),
      data
    );
  } catch {
    return false;
  }
}

interface DiscordInteraction {
  type: number;
  data?: {
    name?: string;
    options?: Array<{ name: string; value?: string }>;
  };
}

export async function handleDiscordInteraction(
  request: Request,
  env: Env
): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  if (!env.DISCORD_PUBLIC_KEY) {
    return new Response("Discord interactions not configured", { status: 503 });
  }

  const signature = request.headers.get("X-Signature-Ed25519");
  const timestamp = request.headers.get("X-Signature-Timestamp");
  const rawBody = await request.text();

  if (!signature || !timestamp) {
    return new Response("Missing signature headers", { status: 401 });
  }

  const valid = await verifyDiscordSignature(
    env.DISCORD_PUBLIC_KEY,
    signature,
    timestamp,
    rawBody
  );
  if (!valid) {
    return new Response("Invalid signature", { status: 401 });
  }

  const interaction = JSON.parse(rawBody) as DiscordInteraction;

  // Discord PING
  if (interaction.type === 1) {
    return Response.json({ type: 1 });
  }

  // APPLICATION_COMMAND (/watch [video])
  if (interaction.type === 2 && interaction.data?.name === "watch") {
    const videoOption = interaction.data.options?.find(
      (o) => o.name === "video"
    );
    const video =
      typeof videoOption?.value === "string" ? videoOption.value : undefined;

    try {
      const res = await fetch(`${env.APP_ORIGIN}/api/rooms`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Internal-Secret": env.INTERNAL_SYNC_SECRET,
        },
        body: JSON.stringify({ video }),
      });
      if (!res.ok) {
        return Response.json({
          type: 4,
          data: { content: "Failed to create WatchParty room. Please try again." },
        });
      }
      const data = (await res.json()) as { name: string };
      const slug = data.name.replace(/^\/+/, "");
      return Response.json({
        type: 4,
        data: {
          content: `Join your WatchParty room: ${env.APP_ORIGIN}/watch/${slug}`,
        },
      });
    } catch {
      return Response.json({
        type: 4,
        data: { content: "Unable to reach WatchParty backend right now." },
      });
    }
  }

  return Response.json({
    type: 4,
    data: { content: "Unknown command." },
  });
}
