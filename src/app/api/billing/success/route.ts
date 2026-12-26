import { NextResponse } from "next/server";
import { recordCheckoutSession } from "@/lib/stripe";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("session_id");
  const returnUrl = sessionId
    ? await recordCheckoutSession(sessionId).catch(() => "/")
    : "/";
  return NextResponse.redirect(new URL(returnUrl, request.url));
}
