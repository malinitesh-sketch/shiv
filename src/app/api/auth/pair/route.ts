import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  consumePairingCode,
  createDeviceSession,
  detectDefaultDeviceName,
  detectPlatform,
  isLocalBootstrapAllowed,
  setDeviceCookieOnResponse,
  setLocalSessionCookieOnResponse,
  verifyMasterPairingSecret,
} from "@/lib/auth/deviceAuth";
import { isDatabaseOptional, tryConnectDB } from "@/lib/db/connect";
import { DeviceModel } from "@/lib/db/models";
import { checkRateLimit } from "@/lib/security/rateLimit";

const pairSchema = z.object({
  mode: z.enum(["bootstrap", "code", "master_secret"]),
  code: z.string().optional(),
  masterSecret: z.string().optional(),
  deviceName: z.string().max(80).optional(),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for") || "local";
  const rl = checkRateLimit(`pair:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many pairing attempts. Try again shortly." },
      { status: 429 }
    );
  }

  try {
    const body = pairSchema.parse(await req.json());
    const userAgent = req.headers.get("user-agent") || "";
    const probe = await tryConnectDB();

    if (!probe.connected) {
      if (!isDatabaseOptional()) {
        return NextResponse.json(
          { error: probe.error || "Database connection required." },
          { status: 503 }
        );
      }

      const localAllowed = await isLocalBootstrapAllowed();
      const secretOk = Boolean(body.masterSecret && verifyMasterPairingSecret(body.masterSecret));
      if (!localAllowed && !secretOk) {
        return NextResponse.json(
          { error: "Master pairing secret is required to pair while MongoDB is offline." },
          { status: 403 }
        );
      }

      const offlineDevice = {
        deviceId: `offline_${Date.now().toString(36)}`,
        name: body.deviceName?.trim() || detectDefaultDeviceName(userAgent),
        platform: detectPlatform(userAgent),
      };
      const res = NextResponse.json({
        ok: true,
        offlineMode: true,
        device: offlineDevice,
      });
      await setLocalSessionCookieOnResponse(res, offlineDevice);
      return res;
    }

    if (body.mode === "bootstrap") {
      const approvedCount = await DeviceModel.countDocuments({ status: "approved" });
      if (approvedCount > 0) {
        return NextResponse.json(
          { error: "Initial setup already completed. Use a pairing code from an approved device." },
          { status: 403 }
        );
      }
      const localAllowed = await isLocalBootstrapAllowed();
      if (!localAllowed && (!body.masterSecret || !verifyMasterPairingSecret(body.masterSecret))) {
        return NextResponse.json(
          { error: "Master pairing secret is required outside local development." },
          { status: 403 }
        );
      }
      const { rawToken, device } = await createDeviceSession({
        name: body.deviceName,
        userAgent,
      });
      const res = NextResponse.json({
        ok: true,
        device: { deviceId: device.deviceId, name: device.name, platform: device.platform },
      });
      await setDeviceCookieOnResponse(res, rawToken);
      await setLocalSessionCookieOnResponse(res, {
        deviceId: device.deviceId,
        name: device.name,
        platform: device.platform,
      });
      return res;
    }

    if (body.mode === "master_secret") {
      if (!body.masterSecret || !verifyMasterPairingSecret(body.masterSecret)) {
        return NextResponse.json({ error: "Invalid master pairing secret." }, { status: 403 });
      }
      const { rawToken, device } = await createDeviceSession({
        name: body.deviceName,
        userAgent,
      });
      const res = NextResponse.json({
        ok: true,
        device: { deviceId: device.deviceId, name: device.name, platform: device.platform },
      });
      await setDeviceCookieOnResponse(res, rawToken);
      await setLocalSessionCookieOnResponse(res, {
        deviceId: device.deviceId,
        name: device.name,
        platform: device.platform,
      });
      return res;
    }

    const result = await consumePairingCode({
      code: body.code || "",
      deviceName: body.deviceName,
      userAgent,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    const res = NextResponse.json({
      ok: true,
      device: {
        deviceId: result.device.deviceId,
        name: result.device.name,
        platform: result.device.platform,
      },
    });
    await setDeviceCookieOnResponse(res, result.rawToken);
    await setLocalSessionCookieOnResponse(res, {
      deviceId: result.device.deviceId,
      name: result.device.name,
      platform: result.device.platform,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Pairing failed" },
      { status: 400 }
    );
  }
}
