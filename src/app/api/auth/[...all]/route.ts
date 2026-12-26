import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";
import { isMongoConfigured } from "@/lib/mongodb";

export async function GET(request: Request) {
  if (!isMongoConfigured()) {
    return Response.json(
      { error: "Database not configured" },
      { status: 503 }
    );
  }
  const auth = await getAuth();
  return toNextJsHandler(auth).GET(request);
}

export async function POST(request: Request) {
  if (!isMongoConfigured()) {
    return Response.json(
      { error: "Database not configured" },
      { status: 503 }
    );
  }
  const auth = await getAuth();
  return toNextJsHandler(auth).POST(request);
}
