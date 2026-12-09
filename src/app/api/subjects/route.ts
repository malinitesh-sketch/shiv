import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { DEFAULT_SUBJECTS } from "@/lib/db/academicDefaults";
import { SubjectModel } from "@/lib/db/models";

const subjectSchema = z.object({
  code: z.string().min(1).max(15),
  name: z.string().min(2).max(120),
  shortName: z.string().min(1).max(30),
  credits: z.number().min(0).max(10).default(3),
  color: z.string().default("#4f46e5"),
  professor: z.string().optional(),
  isExamPriority: z.boolean().optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({
      subjects: DEFAULT_SUBJECTS.map((s) => ({ ...s, _id: `local_${s.code}` })),
      offlineMode: true,
    });
  }

  const subjects = await SubjectModel.find().sort({ code: 1 });
  return NextResponse.json({ subjects });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = subjectSchema.parse(await req.json());
    const subject = await SubjectModel.findOneAndUpdate(
      { code: body.code.toUpperCase() },
      { ...body, code: body.code.toUpperCase() },
      { upsert: true, new: true }
    );
    return NextResponse.json({ subject }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid subject data" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const code = req.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.json({ error: "code is required" }, { status: 400 });
  await SubjectModel.deleteOne({ code: code.toUpperCase() });
  return NextResponse.json({ ok: true });
}
