import mongoose from "mongoose";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __agentAppMongoose: MongooseCache | undefined;
}

const cached: MongooseCache = globalThis.__agentAppMongoose ?? {
  conn: null,
  promise: null,
};

globalThis.__agentAppMongoose = cached;

const DEFAULT_DB_NAME = "agent_studio_prod";

export function getDatabaseName(): string {
  const configured = process.env.MONGODB_DB_NAME?.trim() || DEFAULT_DB_NAME;
  if (configured.toLowerCase() === "test") {
    throw new Error(
      "Refusing to connect to the 'test' database. Set MONGODB_DB_NAME to a dedicated production database name (e.g. agent_studio_prod).",
    );
  }
  return configured;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim().length > 0);
}

export async function connectDB(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not configured. Add MONGODB_URI to agent-app/.env.local before connecting to MongoDB.",
    );
  }

  const dbName = getDatabaseName();

  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        dbName,
        bufferCommands: false,
        maxPoolSize: 10,
      })
      .then((m) => m);
  }

  try {
    cached.conn = await cached.promise;
  } catch (error) {
    cached.promise = null;
    throw error;
  }

  return cached.conn;
}
