import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { TaskModel } from "@/lib/db/models";

const patchTaskSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().max(2000).optional(),
  category: z
    .enum(["college", "dsa", "leetcode", "codechef", "java", "python", "project", "revision", "personal"])
    .optional(),
  subjectCode: z.string().max(20).optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  status: z.enum(["pending", "in_progress", "completed", "missed"]).optional(),
  scope: z.enum(["daily", "weekly", "monthly"]).optional(),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dueDate: z.string().optional(),
  timeSlot: z
    .enum(["morning_early", "bus_morning", "college", "bus_return", "evening", "sunday_deep", "any"])
    .optional(),
  estimatedMinutes: z.number().int().min(5).max(360).optional(),
  isDailyMission: z.boolean().optional(),
  notes: z.string().optional(),
  subtasks: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        title: z.string().min(1).max(200),
        done: z.boolean().default(false),
      })
    )
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthorizedDevice({ requireDatabase: true });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = patchTaskSchema.parse(await req.json());
    const task = await TaskModel.findById(id);
    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    if (body.scheduledDate && body.scheduledDate !== task.scheduledDate) {
      task.rescheduleCount = (task.rescheduleCount ?? 0) + 1;
    }

    Object.assign(task, body);
    if (body.status === "completed") {
      task.completedAt = new Date();
    } else if (body.status === "pending" || body.status === "in_progress") {
      task.completedAt = undefined;
    }

    await task.save();
    return NextResponse.json({ task });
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
  const auth = await requireAuthorizedDevice({ requireDatabase: true });
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const deleted = await TaskModel.findByIdAndDelete(id);
  if (!deleted) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
