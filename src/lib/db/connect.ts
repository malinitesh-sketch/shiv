import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  lastFailureAt: number;
  lastError: string | null;
}

declare global {
  // eslint-disable-next-line no-var
  var _shivMongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global._shivMongooseCache ?? {
  conn: null,
  promise: null,
  lastFailureAt: 0,
  lastError: null,
};
global._shivMongooseCache = cached;

const FAILURE_COOLDOWN_MS = 15_000;

function readEnvFallback(key: string): string | undefined {
  if (process.env[key]) return process.env[key];
  const candidates = ["atlas-credentials.env", ".env.local", ".env"];
  for (const filename of candidates) {
    const filePath = path.join(process.cwd(), filename);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const k = trimmed.slice(0, eq).trim();
      if (k !== key) continue;
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      return val;
    }
  }
  return undefined;
}

export function isDatabaseOptional(): boolean {
  const raw = readEnvFallback("DATABASE_OPTIONAL");
  if (raw !== undefined) {
    return raw.toLowerCase() !== "false";
  }
  return true;
}

export async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  const uri = readEnvFallback("MONGODB_URI");
  if (!uri) {
    throw new Error("MONGODB_URI is not configured in server environment.");
  }

  const dbName = process.env.MONGODB_DB_NAME || "shiv";

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        dbName,
        bufferCommands: false,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 3500,
        connectTimeoutMS: 3500,
      })
      .then((conn) => {
        cached.lastFailureAt = 0;
        cached.lastError = null;
        return conn;
      })
      .catch((err) => {
        cached.promise = null;
        cached.lastFailureAt = Date.now();
        cached.lastError = err instanceof Error ? err.message : "Database connection failed";
        throw err;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}

export interface DBConnectionProbe {
  connected: boolean;
  optionalMode: boolean;
  statusLabel: "DATABASE CONNECTED" | "OFFLINE MODE";
  error?: string;
}

/**
 * Non-throwing connection attempt with short failure cooldown so offline startup never hangs.
 */
export async function tryConnectDB(forceRetry = false): Promise<DBConnectionProbe> {
  const optionalMode = isDatabaseOptional();

  if (mongoose.connection.readyState === 1) {
    return {
      connected: true,
      optionalMode,
      statusLabel: "DATABASE CONNECTED",
    };
  }

  if (!forceRetry && cached.lastFailureAt > 0 && Date.now() - cached.lastFailureAt < FAILURE_COOLDOWN_MS) {
    return {
      connected: false,
      optionalMode,
      statusLabel: "OFFLINE MODE",
      error: cached.lastError || "MongoDB recently unreachable (offline cooldown active).",
    };
  }

  try {
    await connectDB();
    return {
      connected: true,
      optionalMode,
      statusLabel: "DATABASE CONNECTED",
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "MongoDB unreachable";
    return {
      connected: false,
      optionalMode,
      statusLabel: "OFFLINE MODE",
      error: message,
    };
  }
}

export function isDBConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export function resetDBFailureCooldown(): void {
  cached.lastFailureAt = 0;
  cached.lastError = null;
}
