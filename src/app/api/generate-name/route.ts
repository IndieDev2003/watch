import { makeUserName } from "@/lib/moniker";

export async function GET() {
  return new Response(makeUserName(), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
