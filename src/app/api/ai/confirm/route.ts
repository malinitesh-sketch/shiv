import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { confirmPendingAIAction } from "@/lib/ai/agent";

const schema = z.object({
  actionLogId: z.string().min(1),
  approve: z.boolean(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = schema.parse(await req.json());
    const result = await confirmPendingAIAction(body.actionLogId, body.approve);
    return NextResponse.json({ result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Confirmation failed" },
      { status: 400 }
    );
  }
}
