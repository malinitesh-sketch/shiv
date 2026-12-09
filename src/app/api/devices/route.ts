import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { issuePairingCode, requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { DeviceModel } from "@/lib/db/models";

const createCodeSchema = z.object({
  deviceNameHint: z.string().max(80).optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({
      currentDeviceId: auth.device.deviceId,
      devices: [
        {
          deviceId: auth.device.deviceId,
          name: auth.device.name,
          platform: auth.device.platform,
          status: "approved",
          lastSeenAt: auth.device.lastSeenAt,
        },
      ],
      offlineMode: true,
    });
  }

  const devices = await DeviceModel.find({}, { tokenHash: 0 }).sort({ createdAt: -1 });
  return NextResponse.json({
    currentDeviceId: auth.device.deviceId,
    devices,
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const body = createCodeSchema.parse(await req.json().catch(() => ({})));
  const { code, expiresAt } = await issuePairingCode(body.deviceNameHint);

  const origin = req.nextUrl.origin;
  const pairUrl = `${origin}/pair?code=${encodeURIComponent(code)}`;
  const qrDataUrl = await QRCode.toDataURL(pairUrl, { width: 220, margin: 1 });

  return NextResponse.json({
    code,
    expiresAt,
    pairUrl,
    qrDataUrl,
  });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const deviceId = req.nextUrl.searchParams.get("deviceId");
  if (!deviceId) {
    return NextResponse.json({ error: "deviceId is required" }, { status: 400 });
  }

  const updated = await DeviceModel.findOneAndUpdate(
    { deviceId },
    { status: "revoked" },
    { new: true, projection: { tokenHash: 0 } }
  );
  if (!updated) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, device: updated });
}
