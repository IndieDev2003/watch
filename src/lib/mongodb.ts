import { type Collection, type Db, MongoClient } from "mongodb";
import type { RoomSnapshot, TimeSeriesEntry } from "@shared/types";
import { serverConfig } from "./config";

export interface RoomDoc {
  roomId: string;
  creationTime: Date;
  lastUpdateTime: Date;
  password: string | null;
  owner: string | null;
  vanity: string | null;
  vanityLower: string | null;
  isChatDisabled: boolean;
  isSubRoom: boolean;
  roomTitle: string | null;
  roomDescription: string | null;
  roomTitleColor: string | null;
  mediaPath: string | null;
  data: RoomSnapshot;
}

export interface SubscriberDoc {
  userId: string;
  customerId: string;
  email: string;
  status: string;
  updatedAt: Date;
}

export interface ActiveUserDoc {
  userId: string;
  lastActiveTime: Date;
}

export interface TimeSeriesDoc {
  timestamp: Date;
  snapshot: TimeSeriesEntry;
}

const globalForMongo = globalThis as typeof globalThis & {
  __wpMongoClientPromise?: Promise<MongoClient>;
  __wpMongoIndexesReady?: Promise<void>;
};

export function isMongoConfigured(): boolean {
  return Boolean(serverConfig.MONGODB_URI);
}

export async function getMongoClient(): Promise<MongoClient> {
  if (!serverConfig.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured");
  }
  if (!globalForMongo.__wpMongoClientPromise) {
    const client = new MongoClient(serverConfig.MONGODB_URI, {
      maxPoolSize: 20,
    });
    globalForMongo.__wpMongoClientPromise = client.connect();
  }
  return globalForMongo.__wpMongoClientPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  const db = client.db(serverConfig.MONGODB_DB_NAME);
  if (!globalForMongo.__wpMongoIndexesReady) {
    globalForMongo.__wpMongoIndexesReady = ensureIndexes(db).catch((err) => {
      globalForMongo.__wpMongoIndexesReady = undefined;
      console.error("[mongodb] ensureIndexes failed:", err);
    });
  }
  await globalForMongo.__wpMongoIndexesReady;
  return db;
}

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection<RoomDoc>("rooms").createIndexes([
      { key: { roomId: 1 }, unique: true },
      {
        key: { vanityLower: 1 },
        unique: true,
        partialFilterExpression: { vanityLower: { $type: "string" } },
      },
      { key: { owner: 1 }, sparse: true },
      { key: { creationTime: 1 } },
      { key: { lastUpdateTime: 1 } },
    ]),
    db.collection<SubscriberDoc>("subscribers").createIndexes([
      { key: { userId: 1 }, unique: true },
      { key: { customerId: 1 } },
    ]),
    db
      .collection<ActiveUserDoc>("activeUsers")
      .createIndex({ userId: 1 }, { unique: true }),
    db
      .collection<TimeSeriesDoc>("timeSeries")
      .createIndex({ timestamp: -1 }),
  ]);
}

export async function getCollections(): Promise<{
  db: Db;
  client: MongoClient;
  rooms: Collection<RoomDoc>;
  subscribers: Collection<SubscriberDoc>;
  activeUsers: Collection<ActiveUserDoc>;
  timeSeries: Collection<TimeSeriesDoc>;
}> {
  const client = await getMongoClient();
  const db = await getDb();
  return {
    db,
    client,
    rooms: db.collection<RoomDoc>("rooms"),
    subscribers: db.collection<SubscriberDoc>("subscribers"),
    activeUsers: db.collection<ActiveUserDoc>("activeUsers"),
    timeSeries: db.collection<TimeSeriesDoc>("timeSeries"),
  };
}
