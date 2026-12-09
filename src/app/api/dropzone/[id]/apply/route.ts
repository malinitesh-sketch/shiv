import { NextRequest, NextResponse } from "next/server";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { applyDropZoneItem } from "@/lib/ai/applyDrop";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const overrides = (await req.json().catch(() => ({}))) as {
    classification?: string;
    subjectCode?: string;
    dueDate?: string;
    title?: string;
    status?: string;
  };
  const result = await applyDropZoneItem(id, overrides);
  if (!result.applied) {
    return NextResponse.json({ error: result.message }, { status: 400 });
  }
  return NextResponse.json(result);
}
