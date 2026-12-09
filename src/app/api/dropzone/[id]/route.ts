import { NextRequest, NextResponse } from "next/server";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { DropZoneItemModel } from "@/lib/db/models";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  await DropZoneItemModel.findByIdAndUpdate(id, { status: "dismissed" });
  return NextResponse.json({ ok: true });
}
