import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { AssignmentModel } from "@/lib/db/models";

const patchSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  dueDate: z.string().optional(),
  status: z.enum(["pending", "in_progress", "submitted"]).optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  notes: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = patchSchema.parse(await req.json());
    const updated = await AssignmentModel.findByIdAndUpdate(id, body, { new: true });
    if (!updated) return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
    return NextResponse.json({ assignment: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  await AssignmentModel.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
