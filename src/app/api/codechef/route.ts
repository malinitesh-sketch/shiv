import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { CodeChefProgressModel } from "@/lib/db/models";
import { getISTDateString } from "@/lib/utils";

const ccSchema = z.object({
  entryType: z.enum(["practice", "contest", "goal"]).default("practice"),
  problemCode: z.string().max(40).default(""),
  title: z.string().min(2).max(160),
  topic: z.string().max(80).default("General"),
  status: z.enum(["planned", "attempted", "solved"]).default("attempted"),
  contestName: z.string().max(120).optional(),
  rating: z.number().int().min(0).max(4000).optional(),
  ratingDelta: z.number().int().min(-1000).max(1000).optional(),
  sessionDate: z.string().default(() => getISTDateString(0)),
  notes: z.string().max(1000).optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ entries: [], offlineMode: true });
  }

  const entries = await CodeChefProgressModel.find().sort({ sessionDate: -1, createdAt: -1 });
  return NextResponse.json({ entries });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = ccSchema.parse(await req.json());
    const entry = await CodeChefProgressModel.create(body);
    return NextResponse.json({ entry }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid CodeChef entry" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  await CodeChefProgressModel.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
