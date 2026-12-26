import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { nextCookies } from "better-auth/next-js";
import { serverConfig } from "./config";
import { getCollections, getDb, getMongoClient, isMongoConfigured } from "./mongodb";
import { betterAuthSecondaryStorage, getRedis } from "./redis";
import {
  sendChangeEmailConfirmation as sendChangeEmail,
  sendPasswordResetEmail,
  sendVerificationEmail as sendVerifyEmail,
} from "./email";
import { updateStripeCustomerEmail } from "./stripe";

function buildSocialProviders() {
  const providers: Record<string, { clientId: string; clientSecret: string }> =
    {};
  if (serverConfig.GOOGLE_CLIENT_ID && serverConfig.GOOGLE_CLIENT_SECRET) {
    providers.google = {
      clientId: serverConfig.GOOGLE_CLIENT_ID,
      clientSecret: serverConfig.GOOGLE_CLIENT_SECRET,
    };
  }
  if (serverConfig.FACEBOOK_CLIENT_ID && serverConfig.FACEBOOK_CLIENT_SECRET) {
    providers.facebook = {
      clientId: serverConfig.FACEBOOK_CLIENT_ID,
      clientSecret: serverConfig.FACEBOOK_CLIENT_SECRET,
    };
  }
  if (serverConfig.DISCORD_CLIENT_ID && serverConfig.DISCORD_CLIENT_SECRET) {
    providers.discord = {
      clientId: serverConfig.DISCORD_CLIENT_ID,
      clientSecret: serverConfig.DISCORD_CLIENT_SECRET,
    };
  }
  return providers;
}

type AuthInstance = Awaited<ReturnType<typeof createAuthInstance>>;

const globalForAuth = globalThis as typeof globalThis & {
  __wpAuth?: Promise<AuthInstance>;
};

async function createAuthInstance() {
  const client = await getMongoClient();
  const db = await getDb();
  const redis = getRedis();

  const trustedOrigins = Array.from(
    new Set([
      serverConfig.BETTER_AUTH_URL,
      serverConfig.NEXT_PUBLIC_APP_URL,
      ...serverConfig.BETTER_AUTH_TRUSTED_ORIGINS,
    ])
  ).filter(Boolean);

  return betterAuth({
    appName: "WatchParty",
    baseURL: serverConfig.BETTER_AUTH_URL,
    secret:
      serverConfig.BETTER_AUTH_SECRET ||
      "dev-better-auth-secret-change-in-production-32chars",
    database: mongodbAdapter(db, { client }),
    secondaryStorage: redis ? betterAuthSecondaryStorage : undefined,
    trustedOrigins,
    emailAndPassword: {
      enabled: true,
      async sendResetPassword({ user, url }) {
        await sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          url,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      async sendVerificationEmail({ user, url }) {
        await sendVerifyEmail({
          to: user.email,
          name: user.name,
          url,
        });
      },
    },
    socialProviders: buildSocialProviders(),
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        enabled: true,
        trustedProviders: ["google", "facebook", "discord"],
      },
    },
    user: {
      changeEmail: {
        enabled: true,
        async sendChangeEmailConfirmation({ user, newEmail, url }) {
          await sendChangeEmail({
            to: user.email,
            newEmail,
            name: user.name,
            url,
          });
        },
      },
      deleteUser: {
        enabled: true,
        async beforeDelete(user) {
          if (isMongoConfigured()) {
            const { rooms, subscribers, activeUsers } = await getCollections();
            await Promise.all([
              rooms.deleteMany({ owner: user.id }),
              subscribers.deleteMany({ userId: user.id }),
              activeUsers.deleteMany({ userId: user.id }),
            ]);
          }
        },
      },
    },
    databaseHooks: {
      user: {
        update: {
          after: async (user) => {
            if (user.email) {
              await updateStripeCustomerEmail(user.id, user.email).catch((e) =>
                console.error("[auth] Stripe email sync failed:", e)
              );
            }
          },
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: true,
        maxAge: 300,
        strategy: "compact",
      },
    },
    rateLimit: {
      enabled: true,
      storage: redis ? "secondary-storage" : "database",
    },
    plugins: [nextCookies()],
  });
}

export function getAuth(): Promise<AuthInstance> {
  if (!globalForAuth.__wpAuth) {
    globalForAuth.__wpAuth = createAuthInstance().catch((err) => {
      globalForAuth.__wpAuth = undefined;
      throw err;
    });
  }
  return globalForAuth.__wpAuth;
}

export async function getSessionFromHeaders(headers: Headers) {
  if (serverConfig.AUTH_DISABLED || !isMongoConfigured()) {
    return null;
  }
  try {
    const auth = await getAuth();
    return await auth.api.getSession({ headers });
  } catch {
    return null;
  }
}
