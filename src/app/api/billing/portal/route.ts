import { getSessionFromHeaders } from "@/lib/auth";
import { serverConfig } from "@/lib/config";
import { getCustomerByUserId, stripe } from "@/lib/stripe";

export async function POST(request: Request) {
  if (!stripe) {
    return Response.json(
      { error: "Stripe is not configured" },
      { status: 503 }
    );
  }
  const session = await getSessionFromHeaders(request.headers);
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const customer = await getCustomerByUserId(session.user.id);
  if (!customer) {
    return Response.json({ error: "No subscription found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    returnUrl?: string;
  };
  const portal = await stripe.billingPortal.sessions.create({
    customer: customer.id,
    return_url: body.returnUrl || serverConfig.NEXT_PUBLIC_APP_URL,
  });
  return Response.json({ url: portal.url });
}
