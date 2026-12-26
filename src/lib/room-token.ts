import { SignJWT } from "jose";
import type { RoomTokenClaims } from "@shared/types";
import { serverConfig } from "./config";

export async function mintRoomToken(
  claims: Omit<RoomTokenClaims, "exp">,
  ttlSeconds = 120
): Promise<string> {
  const secret = new TextEncoder().encode(serverConfig.ROOM_TOKEN_SECRET);
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(secret);
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}
