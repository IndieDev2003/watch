import { getSessionFromHeaders } from "@/lib/auth";
import { serverConfig } from "@/lib/config";
import { getCollections, isMongoConfigured } from "@/lib/mongodb";
import { getIsSubscriberByUserId } from "@/lib/stripe";

export async function GET(request: Request) {
  const session = await getSessionFromHeaders(request.headers);
  const user = session?.user;

  if (user && isMongoConfigured()) {
    const { activeUsers } = await getCollections();
    activeUsers
      .updateOne(
        { userId: user.id },
        { $set: { userId: user.id, lastActiveTime: new Date() } },
        { upsert: true }
      )
      .catch(() => {});
  }

  const isSubscriber = serverConfig.AUTH_DISABLED
    ? true
    : await getIsSubscriberByUserId(user?.id);

  const beta = Boolean(
    user?.email &&
      serverConfig.BETA_USER_EMAILS.includes(user.email.toLowerCase())
  );

  return Response.json({
    isSubscriber,
    beta,
    streamPath: serverConfig.NEXT_PUBLIC_STREAM_PATH,
    authDisabled: serverConfig.AUTH_DISABLED,
  });
}
