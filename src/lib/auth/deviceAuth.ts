import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { connectDB, isDatabaseOptional, tryConnectDB } from "@/lib/db/connect";
import { DeviceModel, PairingTokenModel, type IDevice } from "@/lib/db/models";
import { ensureInitialSeed } from "@/lib/db/seed";
import {
  generateDeviceToken,
  generatePairingCode,
  hashToken,
  signLocalSessionToken,
  timingSafeEqualStr,
  verifyLocalSessionToken,
} from "./crypto";

export const DEVICE_COOKIE_NAME = "shiv_device_token";
export const LOCAL_SESSION_COOKIE_NAME = "shiv_local_session";

export function detectPlatform(userAgent: string): IDevice["platform"] {
  const ua = userAgent.toLowerCase();
  if (ua.includes("android")) return "android";
  if (ua.includes("iphone") || ua.includes("ipad")) return "ios";
  if (ua.includes("windows")) return "windows";
  if (ua.includes("linux")) return "linux";
  return "other";
}

export function detectDefaultDeviceName(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  if (ua.includes("cph") || ua.includes("oppo")) return "Oppo F29 (Android)";
  if (ua.includes("android")) return "Android Phone";
  if (ua.includes("windows")) return "Windows Laptop";
  return "Personal Device";
}

export interface AuthState {
  authorized: boolean;
  needsInitialSetup: boolean;
  databaseAvailable: boolean;
  databaseOptional: boolean;
  dbStatus: "DATABASE CONNECTED" | "OFFLINE MODE";
  dbError?: string;
  device: {
    deviceId: string;
    name: string;
    platform: string;
    lastSeenAt: Date;
  } | null;
}

export async function getAuthState(): Promise<AuthState> {
  const probe = await tryConnectDB();
  const optional = isDatabaseOptional();

  const cookieStore = await cookies();
  const rawToken = cookieStore.get(DEVICE_COOKIE_NAME)?.value;
  const localToken = cookieStore.get(LOCAL_SESSION_COOKIE_NAME)?.value;

  if (probe.connected) {
    await ensureInitialSeed().catch(() => {});

    if (rawToken) {
      const tokenHash = hashToken(rawToken);
      const device = await DeviceModel.findOne({ tokenHash, status: "approved" });
      if (device) {
        device.lastSeenAt = new Date();
        await device.save().catch(() => {});
        return {
          authorized: true,
          needsInitialSetup: false,
          databaseAvailable: true,
          databaseOptional: optional,
          dbStatus: "DATABASE CONNECTED",
          device: {
            deviceId: device.deviceId,
            name: device.name,
            platform: device.platform,
            lastSeenAt: device.lastSeenAt,
          },
        };
      }
    }

    const approvedCount = await DeviceModel.countDocuments({ status: "approved" });
    return {
      authorized: false,
      needsInitialSetup: approvedCount === 0,
      databaseAvailable: true,
      databaseOptional: optional,
      dbStatus: "DATABASE CONNECTED",
      device: null,
    };
  }

  // MongoDB is unreachable
  if (!optional) {
    return {
      authorized: false,
      needsInitialSetup: false,
      databaseAvailable: false,
      databaseOptional: false,
      dbStatus: "OFFLINE MODE",
      dbError: probe.error || "Database connection required (DATABASE_OPTIONAL=false).",
      device: null,
    };
  }

  // DATABASE_OPTIONAL=true: verify signed local session or previously issued device token on localhost
  if (localToken) {
    const claims = verifyLocalSessionToken(localToken);
    if (claims) {
      return {
        authorized: true,
        needsInitialSetup: false,
        databaseAvailable: false,
        databaseOptional: true,
        dbStatus: "OFFLINE MODE",
        dbError: probe.error,
        device: {
          deviceId: claims.deviceId,
          name: claims.name,
          platform: claims.platform,
          lastSeenAt: new Date(),
        },
      };
    }
  }

  const hdrs = await headers();
  const ua = hdrs.get("user-agent") || "";
  const localAllowed = await isLocalBootstrapAllowed();
  if (localAllowed || rawToken) {
    return {
      authorized: true,
      needsInitialSetup: false,
      databaseAvailable: false,
      databaseOptional: true,
      dbStatus: "OFFLINE MODE",
      dbError: probe.error,
      device: {
        deviceId: rawToken ? `offline_${hashToken(rawToken).slice(0, 10)}` : "local_offline_primary",
        name: detectDefaultDeviceName(ua),
        platform: detectPlatform(ua),
        lastSeenAt: new Date(),
      },
    };
  }

  return {
    authorized: false,
    needsInitialSetup: true,
    databaseAvailable: false,
    databaseOptional: true,
    dbStatus: "OFFLINE MODE",
    dbError: probe.error,
    device: null,
  };
}

export async function requireAuthorizedDevice(options?: { requireDatabase?: boolean }): Promise<
  | { ok: true; device: NonNullable<AuthState["device"]>; databaseAvailable: boolean }
  | { ok: false; response: NextResponse }
> {
  const state = await getAuthState();
  if (!state.authorized || !state.device) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: state.dbError || "Device authorization required. Pair this device to access SHIV.",
          needsInitialSetup: state.needsInitialSetup,
          databaseAvailable: state.databaseAvailable,
        },
        { status: state.databaseAvailable ? 401 : 503 }
      ),
    };
  }
  if (options?.requireDatabase && !state.databaseAvailable) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "MongoDB Atlas is currently unreachable (OFFLINE MODE). Changes should be queued locally.",
          offlineMode: true,
          dbStatus: "OFFLINE MODE",
        },
        { status: 503 }
      ),
    };
  }
  return { ok: true, device: state.device, databaseAvailable: state.databaseAvailable };
}

export async function setDeviceCookieOnResponse(res: NextResponse, rawToken: string): Promise<void> {
  const hdrs = await headers();
  const proto = hdrs.get("x-forwarded-proto") || "";
  const isHttps = proto === "https";
  res.cookies.set(DEVICE_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
}

export async function setLocalSessionCookieOnResponse(
  res: NextResponse,
  device: { deviceId: string; name: string; platform: string }
): Promise<void> {
  const hdrs = await headers();
  const proto = hdrs.get("x-forwarded-proto") || "";
  const isHttps = proto === "https";
  const now = Date.now();
  const signed = signLocalSessionToken({
    deviceId: device.deviceId,
    name: device.name,
    platform: device.platform,
    iat: now,
    exp: now + 1000 * 60 * 60 * 24 * 30,
  });
  res.cookies.set(LOCAL_SESSION_COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function createDeviceSession(params: {
  name?: string;
  userAgent: string;
}): Promise<{ rawToken: string; device: IDevice }> {
  await connectDB();
  const rawToken = generateDeviceToken();
  const tokenHash = hashToken(rawToken);
  const deviceId = `dev_${generatePairingCode().toLowerCase()}_${Date.now().toString(36)}`;
  const device = await DeviceModel.create({
    deviceId,
    name: params.name?.trim() || detectDefaultDeviceName(params.userAgent),
    platform: detectPlatform(params.userAgent),
    userAgent: params.userAgent.slice(0, 240),
    tokenHash,
    status: "approved",
    lastSeenAt: new Date(),
  });
  return { rawToken, device };
}

export async function issuePairingCode(deviceNameHint?: string): Promise<{
  code: string;
  expiresAt: Date;
}> {
  await connectDB();
  const code = generatePairingCode();
  const codeHash = hashToken(code.toUpperCase());
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await PairingTokenModel.create({
    codeHash,
    deviceNameHint: deviceNameHint?.trim() || "Oppo F29",
    expiresAt,
  });
  return { code, expiresAt };
}

export async function consumePairingCode(params: {
  code: string;
  deviceName?: string;
  userAgent: string;
}): Promise<{ ok: true; rawToken: string; device: IDevice } | { ok: false; error: string }> {
  await connectDB();
  const normalized = params.code.trim().toUpperCase();
  if (!normalized) return { ok: false, error: "Pairing code is required." };

  const codeHash = hashToken(normalized);
  const tokenDoc = await PairingTokenModel.findOne({
    codeHash,
    usedAt: { $exists: false },
    expiresAt: { $gt: new Date() },
  });

  if (!tokenDoc) {
    return { ok: false, error: "Pairing code is invalid or expired." };
  }

  tokenDoc.usedAt = new Date();
  await tokenDoc.save();

  const { rawToken, device } = await createDeviceSession({
    name: params.deviceName || tokenDoc.deviceNameHint,
    userAgent: params.userAgent,
  });

  return { ok: true, rawToken, device };
}

export async function isLocalBootstrapAllowed(): Promise<boolean> {
  const hdrs = await headers();
  const host = (hdrs.get("host") || "").toLowerCase();
  const isLocalHost =
    host.startsWith("localhost:") ||
    host === "localhost" ||
    host.startsWith("127.0.0.1:") ||
    host === "127.0.0.1" ||
    host.startsWith("[::1]");
  const devAuto = process.env.SHIV_DEV_AUTO_PAIR !== "false";
  return isLocalHost && devAuto;
}

export function verifyMasterPairingSecret(candidate: string): boolean {
  const secret = process.env.SHIV_MASTER_PAIRING_SECRET;
  if (!secret || secret.length < 8) return false;
  return timingSafeEqualStr(candidate.trim(), secret);
}
