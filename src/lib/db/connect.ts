import mongoose from "mongoose";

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
const MONGODB_URI_MISSING = "MONGODB_URI is not configured in server environment.";
const MONGODB_URI_INVALID = "MONGODB_URI must use the mongodb:// or mongodb+srv:// scheme.";

function getSafeConnectionError(err: unknown): string {
  if (!(err instanceof Error)) return "MongoDB connection failed.";
  if (err.message === MONGODB_URI_MISSING || err.message === MONGODB_URI_INVALID) {
    return err.message;
  }
  if (
    /^MongoDB (?:authentication failed|connection or network failed|connection failed)(?: \(code \d+\))?\.$/.test(
      err.message,
    )
  ) {
    return err.message;
  }

  const rawCode = "code" in err ? err.code : undefined;
  const code = typeof rawCode === "number" ? ` (code ${rawCode})` : "";

  if (/authentication failed|bad auth/i.test(err.message)) {
    return `MongoDB authentication failed${code}.`;
  }
  if (
    err.name === "MongooseServerSelectionError" ||
    /ENOTFOUND|ECONN|ETIMEDOUT|server selection|timed out|TLS/i.test(err.message)
  ) {
    return `MongoDB connection or network failed${code}.`;
  }
  return `MongoDB connection failed${code}.`;
}

export function isDatabaseOptional(): boolean {
  return process.env.DATABASE_OPTIONAL?.trim().toLowerCase() !== "false";
}

export async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error(MONGODB_URI_MISSING);
  }

  if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) {
    throw new Error(MONGODB_URI_INVALID);
  }

  const dbName = process.env.MONGODB_DB_NAME?.trim() || "shiv";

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
      .catch((err: unknown) => {
        cached.promise = null;
        cached.lastFailureAt = Date.now();
        cached.lastError = getSafeConnectionError(err);
        throw new Error(cached.lastError);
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
    return {
      connected: false,
      optionalMode,
      statusLabel: "OFFLINE MODE",
      error: getSafeConnectionError(err),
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
