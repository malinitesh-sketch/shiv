import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { PushSubscriptionModel } from "@/lib/db/models";
import { sendWebPushToAllDevices } from "@/lib/notifications/push";

const subSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = subSchema.parse(await req.json());
    const sub = await PushSubscriptionModel.findOneAndUpdate(
      { endpoint: body.endpoint },
      {
        deviceId: auth.device.deviceId,
        endpoint: body.endpoint,
        keys: body.keys,
        active: true,
      },
      { upsert: true, new: true }
    );
    return NextResponse.json({ ok: true, id: String(sub._id) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid push subscription" },
      { status: 400 }
    );
  }
}

export async function PUT() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const result = await sendWebPushToAllDevices({
    title: "SHIV Push Check",
    body: "Web Push notifications are active on this device.",
    url: "/",
  });
  return NextResponse.json({ ok: true, result });
}
