import { NextRequest, NextResponse } from "next/server";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { NotificationItemModel } from "@/lib/db/models";

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ notifications: [], offlineMode: true });
  }

  const notifications = await NotificationItemModel.find().sort({ createdAt: -1 }).limit(30);
  return NextResponse.json({ notifications });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthorizedDevice({ requireDatabase: true });
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => ({}))) as { id?: string; markAll?: boolean };
  if (body.markAll) {
    await NotificationItemModel.updateMany({ read: false }, { read: true });
    return NextResponse.json({ ok: true });
  }
  if (body.id) {
    await NotificationItemModel.findByIdAndUpdate(body.id, { read: true });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Provide id or markAll" }, { status: 400 });
}
