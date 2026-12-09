import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { ExamModel } from "@/lib/db/models";

const patchSchema = z.object({
  readinessScore: z.number().min(0).max(100).optional(),
  examDate: z.string().optional(),
  title: z.string().optional(),
  notes: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const body = patchSchema.parse(await req.json());
  const exam = await ExamModel.findByIdAndUpdate(id, body, { new: true });
  if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 });
  return NextResponse.json({ exam });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  await ExamModel.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
