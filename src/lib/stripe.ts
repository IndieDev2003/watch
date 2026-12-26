import Stripe from "stripe";
import { serverConfig } from "./config";
import { getCollections, isMongoConfigured } from "./mongodb";

export const stripe = serverConfig.STRIPE_SECRET_KEY
  ? new Stripe(serverConfig.STRIPE_SECRET_KEY)
  : null;

export async function getIsSubscriberByUserId(
  userId: string | null | undefined
): Promise<boolean> {
  // Self-hosting fail-open when Stripe or MongoDB is omitted
  if (!serverConfig.STRIPE_SECRET_KEY || !isMongoConfigured()) {
    return true;
  }
  if (!userId) return false;
  try {
    const { subscribers } = await getCollections();
    const doc = await subscribers.findOne({
      userId,
      status: { $in: ["active", "trialing"] },
    });
    return Boolean(doc);
  } catch (err) {
    console.error("[stripe] getIsSubscriberByUserId failed:", err);
    return false;
  }
}

export async function getCustomerByUserId(
  userId: string
): Promise<Stripe.Customer | null> {
  if (!stripe) return null;
  if (isMongoConfigured()) {
    const { subscribers } = await getCollections();
    const doc = await subscribers.findOne({ userId });
    if (doc?.customerId) {
      const cust = await stripe.customers.retrieve(doc.customerId);
      if (!cust.deleted) return cust;
    }
  }
  const search = await stripe.customers.search({
    query: `metadata['userId']:'${userId.replace(/'/g, "\\'")}'`,
    limit: 1,
  });
  return search.data[0] ?? null;
}

export async function updateStripeCustomerEmail(
  userId: string,
  email: string
): Promise<void> {
  if (!stripe) return;
  const customer = await getCustomerByUserId(userId);
  if (customer) {
    await stripe.customers.update(customer.id, { email });
  }
}

export async function recordCheckoutSession(sessionId: string): Promise<string> {
  if (!stripe || !isMongoConfigured()) return "/";
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const userId = session.metadata?.userId;
  const customerId =
    typeof session.customer === "string"
      ? session.customer
      : session.customer?.id;
  if (userId && customerId && session.status === "complete") {
    const { subscribers, rooms } = await getCollections();
    await subscribers.updateOne(
      { userId },
      {
        $set: {
          userId,
          customerId,
          email: session.customer_details?.email ?? "",
          status: "active",
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );
    await rooms.updateMany({ owner: userId }, { $set: { isSubRoom: true } });
  }
  return session.metadata?.returnUrl || "/";
}

export async function getAllActiveSubscriptions(): Promise<
  Array<{ userId: string; customerId: string; email: string; status: string }>
> {
  if (!stripe) return [];
  const results: Array<{
    userId: string;
    customerId: string;
    email: string;
    status: string;
  }> = [];
  for await (const sub of stripe.subscriptions.list({
    status: "active",
    expand: ["data.customer"],
    limit: 100,
  })) {
    const cust = sub.customer;
    if (typeof cust === "string" || cust.deleted) continue;
    const userId = cust.metadata?.userId ?? cust.metadata?.firebaseUid;
    if (!userId) continue;
    results.push({
      userId,
      customerId: cust.id,
      email: cust.email ?? "",
      status: sub.status,
    });
  }
  return results;
}
