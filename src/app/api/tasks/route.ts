import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { TaskModel } from "@/lib/db/models";
import { getISTDateString } from "@/lib/utils";

const createTaskSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional(),
  category: z
    .enum(["college", "dsa", "leetcode", "codechef", "java", "python", "project", "revision", "personal"])
    .default("college"),
  subjectCode: z.string().max(20).optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).default("medium"),
  scope: z.enum(["daily", "weekly", "monthly"]).default("daily"),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(() => getISTDateString(0)),
  dueDate: z.string().optional(),
  timeSlot: z
    .enum(["morning_early", "bus_morning", "college", "bus_return", "evening", "sunday_deep", "any"])
    .default("any"),
  estimatedMinutes: z.number().int().min(5).max(360).default(45),
  isDailyMission: z.boolean().default(false),
  recurringRule: z.enum(["none", "daily", "weekly", "sunday"]).default("none"),
  dependencies: z.array(z.string()).default([]),
  notes: z.string().max(2000).optional(),
  subtasks: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        title: z.string().min(1).max(200),
        done: z.boolean().default(false),
      })
    )
    .optional(),
  operationId: z.string().max(120).optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({
      tasks: [],
      offlineMode: true,
      dbStatus: "OFFLINE MODE",
    });
  }

  const status = req.nextUrl.searchParams.get("status");
  const scope = req.nextUrl.searchParams.get("scope");
  const date = req.nextUrl.searchParams.get("date");

  const filter: Record<string, unknown> = {};
  if (status && status !== "all") filter.status = status;
  if (scope && scope !== "all") filter.scope = scope;
  if (date) filter.scheduledDate = date;

  const tasks = await TaskModel.find(filter).sort({
    scheduledDate: 1,
    isDailyMission: -1,
    priority: -1,
    createdAt: -1,
  });

  return NextResponse.json({ tasks });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json(
      { offlineMode: true, dbStatus: "OFFLINE MODE", error: "Database offline; use client IndexedDB queue." },
      { status: 503 }
    );
  }

  try {
    const body = createTaskSchema.parse(await req.json());
    if (body.operationId) {
      const existing = await TaskModel.findOne({ operationId: body.operationId });
      if (existing) return NextResponse.json({ task: existing, deduplicated: true }, { status: 200 });
    }
    const task = await TaskModel.create({
      ...body,
      status: "pending",
      source: "manual",
    });
    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid task data" },
      { status: 400 }
    );
  }
}
