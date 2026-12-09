import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { TechRadarItemModel } from "@/lib/db/models";

const radarSchema = z.object({
  title: z.string().min(2).max(160),
  category: z.enum(["tech", "opensource", "hackathon", "event", "tool", "resource"]).default("tech"),
  url: z.string().max(400).optional(),
  status: z.enum(["to_explore", "exploring", "applied"]).default("to_explore"),
  notes: z.string().max(1500).optional(),
  eventDate: z.string().optional(),
});

const patchSchema = z.object({
  id: z.string(),
  status: z.enum(["to_explore", "exploring", "applied"]).optional(),
  notes: z.string().max(1500).optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ items: [], offlineMode: true });
  }

  const items = await TechRadarItemModel.find().sort({ createdAt: -1 });
  return NextResponse.json({ items });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = radarSchema.parse(await req.json());
    const item = await TechRadarItemModel.create(body);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid radar item" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = patchSchema.parse(await req.json());
    const { id, ...rest } = body;
    const item = await TechRadarItemModel.findByIdAndUpdate(id, rest, { new: true });
    if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });
    return NextResponse.json({ item });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  await TechRadarItemModel.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
