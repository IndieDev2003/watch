import { getSessionFromHeaders } from "@/lib/auth";
import { serverConfig } from "@/lib/config";
import { getCustomerByUserId, getIsSubscriberByUserId, stripe } from "@/lib/stripe";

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
  if (await getIsSubscriberByUserId(session.user.id)) {
    return Response.json(
      { error: "Already subscribed" },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    returnUrl?: string;
  };
  const returnUrl = body.returnUrl || serverConfig.NEXT_PUBLIC_APP_URL;

  let customer = await getCustomerByUserId(session.user.id);
  if (!customer) {
    customer = await stripe.customers.create({
      email: session.user.email,
      metadata: { userId: session.user.id },
    });
  }

  const checkout = await stripe.checkout.sessions.create({
    customer: customer.id,
    mode: "subscription",
    line_items: [
      {
        price: serverConfig.STRIPE_PRICE_ID,
        quantity: 1,
      },
    ],
    success_url: `${serverConfig.NEXT_PUBLIC_APP_URL}/api/billing/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: returnUrl,
    metadata: {
      userId: session.user.id,
      returnUrl,
    },
  });

  return Response.json({ url: checkout.url });
}
