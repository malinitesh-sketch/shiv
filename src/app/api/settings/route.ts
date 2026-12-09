import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { isPrivateOllamaUrl } from "@/lib/ai/ollama";
import { DEFAULT_USER_SETTINGS } from "@/lib/db/academicDefaults";
import { UserSettingsModel } from "@/lib/db/models";

const updateSettingsSchema = z.object({
  ownerName: z.string().min(1).max(60).optional(),
  division: z.string().min(1).max(20).optional(),
  wakeTime: z.string().optional(),
  sleepTime: z.string().optional(),
  morningBusStart: z.string().optional(),
  morningBusEnd: z.string().optional(),
  collegeStart: z.string().optional(),
  collegeEnd: z.string().optional(),
  returnBusStart: z.string().optional(),
  returnBusEnd: z.string().optional(),
  dailyMissionLimit: z.number().int().min(1).max(5).optional(),
  leetcodeTarget: z.number().int().min(10).max(2000).optional(),
  examModeEnabled: z.boolean().optional(),
  activeExamTitle: z.string().max(120).optional(),
  preferredAiProvider: z.enum(["auto", "offline", "ollama", "gemini"]).optional(),
  ollamaEndpoint: z.string().max(200).optional(),
  timetable: z.array(z.any()).optional(),
  notificationPrefs: z
    .object({
      dailyPlan: z.boolean(),
      taskReminders: z.boolean(),
      deadlineAlerts: z.boolean(),
      missedTaskAlerts: z.boolean(),
      learningGapReminders: z.boolean(),
      weeklyReport: z.boolean(),
      busModeReminder: z.boolean(),
    })
    .partial()
    .optional(),
});

export async function GET() {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  if (!auth.databaseAvailable) {
    return NextResponse.json({
      settings: DEFAULT_USER_SETTINGS,
      offlineMode: true,
      dbStatus: "OFFLINE MODE",
    });
  }

  const settings = await UserSettingsModel.findOne({ key: "owner" });
  return NextResponse.json({ settings, dbStatus: "DATABASE CONNECTED" });
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuthorizedDevice({ requireDatabase: true });
  if (!auth.ok) return auth.response;

  try {
    const body = updateSettingsSchema.parse(await req.json());
    const existing = await UserSettingsModel.findOne({ key: "owner" });
    if (!existing) {
      return NextResponse.json({ error: "Settings not initialized" }, { status: 404 });
    }

    if (body.ownerName !== undefined) existing.ownerName = body.ownerName;
    if (body.division !== undefined) existing.division = body.division;
    if (body.wakeTime !== undefined) existing.wakeTime = body.wakeTime;
    if (body.sleepTime !== undefined) existing.sleepTime = body.sleepTime;
    if (body.morningBusStart !== undefined) existing.morningBusStart = body.morningBusStart;
    if (body.morningBusEnd !== undefined) existing.morningBusEnd = body.morningBusEnd;
    if (body.collegeStart !== undefined) existing.collegeStart = body.collegeStart;
    if (body.collegeEnd !== undefined) existing.collegeEnd = body.collegeEnd;
    if (body.returnBusStart !== undefined) existing.returnBusStart = body.returnBusStart;
    if (body.returnBusEnd !== undefined) existing.returnBusEnd = body.returnBusEnd;
    if (body.dailyMissionLimit !== undefined) existing.dailyMissionLimit = body.dailyMissionLimit;
    if (body.leetcodeTarget !== undefined) existing.leetcodeTarget = body.leetcodeTarget;
    if (body.examModeEnabled !== undefined) existing.examModeEnabled = body.examModeEnabled;
    if (body.activeExamTitle !== undefined) existing.activeExamTitle = body.activeExamTitle;
    if (body.preferredAiProvider !== undefined) existing.preferredAiProvider = body.preferredAiProvider;
    if (body.ollamaEndpoint !== undefined) {
      const cleaned = body.ollamaEndpoint.trim();
      if (cleaned && !isPrivateOllamaUrl(cleaned)) {
        return NextResponse.json(
          { error: "Ollama endpoint must be localhost or a private LAN/Tailscale IP." },
          { status: 400 }
        );
      }
      existing.ollamaEndpoint = cleaned;
    }
    if (body.timetable !== undefined) existing.timetable = body.timetable;
    if (body.notificationPrefs) {
      existing.notificationPrefs = {
        ...existing.notificationPrefs,
        ...body.notificationPrefs,
      };
    }

    await existing.save();
    return NextResponse.json({ settings: existing });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid settings payload" },
      { status: 400 }
    );
  }
}
