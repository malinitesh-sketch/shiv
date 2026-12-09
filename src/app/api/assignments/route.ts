import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { AssignmentModel } from "@/lib/db/models";

const assignmentSchema = z.object({
  subjectCode: z.string().min(1),
  subjectName: z.string().optional(),
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional(),
  dueDate: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).default("high"),
  notes: z.string().optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ assignments: [], offlineMode: true });
  }

  const assignments = await AssignmentModel.find().sort({ status: 1, dueDate: 1, createdAt: -1 });
  return NextResponse.json({ assignments });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = assignmentSchema.parse(await req.json());
    const assignment = await AssignmentModel.create({
      ...body,
      subjectCode: body.subjectCode.toUpperCase(),
      status: "pending",
    });
    return NextResponse.json({ assignment }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid assignment" },
      { status: 400 }
    );
  }
}
