import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { runAIAgentCommand } from "@/lib/ai/agent";
import { SyncOperationLogModel, TaskModel } from "@/lib/db/models";
import { getISTDateString } from "@/lib/utils";

const operationSchema = z.object({
  operationId: z.string().min(4).max(120),
  type: z.enum(["ai_command", "create_task", "update_task", "delete_task"]),
  payload: z.record(z.unknown()),
  baseUpdatedAt: z.string().optional(),
  forceOverwrite: z.boolean().optional(),
});

const batchSchema = z.object({
  operations: z.array(operationSchema).min(1).max(50),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice({ requireDatabase: true });
  if (!auth.ok) return auth.response;

  try {
    const body = batchSchema.parse(await req.json());
    const results: Array<{
      operationId: string;
      status: "applied" | "duplicate" | "conflict" | "error";
      message: string;
      serverData?: unknown;
    }> = [];

    for (const op of body.operations) {
      const existingLog = await SyncOperationLogModel.findOne({ operationId: op.operationId });
      if (existingLog) {
        results.push({
          operationId: op.operationId,
          status: "duplicate",
          message: "Already synchronized earlier (deduplicated).",
        });
        continue;
      }

      if (op.type === "ai_command") {
        const instruction = String(op.payload.instruction || "").trim();
        if (!instruction) {
          results.push({ operationId: op.operationId, status: "error", message: "Missing instruction" });
          continue;
        }
        const agentRes = await runAIAgentCommand(instruction, {
          operationId: op.operationId,
        });
        await SyncOperationLogModel.create({
          operationId: op.operationId,
          operationType: op.type,
          status: "applied",
          entityId: agentRes.actionLogId,
          message: agentRes.message,
        });
        results.push({
          operationId: op.operationId,
          status: "applied",
          message: agentRes.message,
          serverData: agentRes,
        });
      } else if (op.type === "create_task") {
        const existingTask = await TaskModel.findOne({ operationId: op.operationId });
        if (existingTask) {
          results.push({
            operationId: op.operationId,
            status: "duplicate",
            message: "Task already synced.",
          });
          continue;
        }
        const created = await TaskModel.create({
          title: String(op.payload.title || "Offline Task"),
          category: String(op.payload.category || "personal"),
          priority: String(op.payload.priority || "medium"),
          status: op.payload.status === "completed" ? "completed" : "pending",
          scheduledDate: String(op.payload.scheduledDate || getISTDateString(0)),
          estimatedMinutes: Number(op.payload.estimatedMinutes || 45),
          operationId: op.operationId,
          source: "manual",
        });
        await SyncOperationLogModel.create({
          operationId: op.operationId,
          operationType: op.type,
          status: "applied",
          entityId: String(created._id),
          message: `Synced task "${created.title}".`,
        });
        results.push({
          operationId: op.operationId,
          status: "applied",
          message: `Synced task "${created.title}".`,
          serverData: created,
        });
      } else if (op.type === "update_task") {
        const taskId = String(op.payload.taskId || "");
        const serverTask = taskId ? await TaskModel.findById(taskId) : null;
        if (!serverTask) {
          results.push({ operationId: op.operationId, status: "error", message: "Target task not found on server." });
          continue;
        }
        const serverUpdatedAt = (serverTask as unknown as { updatedAt?: Date }).updatedAt;
        if (
          op.baseUpdatedAt &&
          serverUpdatedAt &&
          new Date(serverUpdatedAt).getTime() > new Date(op.baseUpdatedAt).getTime() &&
          !op.forceOverwrite
        ) {
          results.push({
            operationId: op.operationId,
            status: "conflict",
            message: `Server copy of "${serverTask.title}" is newer than offline edit.`,
            serverData: serverTask,
          });
          continue;
        }

        if (op.payload.status) serverTask.status = op.payload.status as typeof serverTask.status;
        if (op.payload.scheduledDate) serverTask.scheduledDate = String(op.payload.scheduledDate);
        if (op.payload.title) serverTask.title = String(op.payload.title);
        if (op.payload.priority) serverTask.priority = op.payload.priority as typeof serverTask.priority;
        if (op.payload.isDailyMission !== undefined) {
          serverTask.isDailyMission = Boolean(op.payload.isDailyMission);
        }
        await serverTask.save();

        await SyncOperationLogModel.create({
          operationId: op.operationId,
          operationType: op.type,
          status: "applied",
          entityId: String(serverTask._id),
          message: `Synced update for "${serverTask.title}".`,
        });
        results.push({
          operationId: op.operationId,
          status: "applied",
          message: `Synced update for "${serverTask.title}".`,
          serverData: serverTask,
        });
      } else if (op.type === "delete_task") {
        const taskId = String(op.payload.taskId || "");
        if (taskId && !taskId.startsWith("local_")) {
          await TaskModel.findByIdAndDelete(taskId);
        }
        await SyncOperationLogModel.create({
          operationId: op.operationId,
          operationType: op.type,
          status: "applied",
          entityId: taskId,
          message: `Synced task deletion.`,
        });
        results.push({
          operationId: op.operationId,
          status: "applied",
          message: "Synced task deletion.",
        });
      }
    }

    return NextResponse.json({ ok: true, results });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 400 }
    );
  }
}
