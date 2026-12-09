import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { ProjectModel } from "@/lib/db/models";

const projectSchema = z.object({
  title: z.string().min(2).max(150),
  category: z.enum(["android", "web", "python", "experiment", "github"]).default("web"),
  status: z.enum(["idea", "active", "paused", "shipped"]).default("idea"),
  repoUrl: z.string().max(300).optional(),
  stack: z.array(z.string()).default([]),
  nextMilestone: z.string().max(200).optional(),
  description: z.string().max(1500).optional(),
});

const patchSchema = z.object({
  id: z.string(),
  status: z.enum(["idea", "active", "paused", "shipped"]).optional(),
  nextMilestone: z.string().max(200).optional(),
  notes: z.string().max(1500).optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({ projects: [], offlineMode: true });
  }

  const projects = await ProjectModel.find().sort({ updatedAt: -1 });
  return NextResponse.json({ projects });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = projectSchema.parse(await req.json());
    const project = await ProjectModel.create(body);
    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid project" },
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
    const project = await ProjectModel.findByIdAndUpdate(id, rest, { new: true });
    if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
    return NextResponse.json({ project });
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
  await ProjectModel.findByIdAndDelete(id);
  return NextResponse.json({ ok: true });
}
