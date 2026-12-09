import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedDevice } from "@/lib/auth/deviceAuth";
import { undoAIAction } from "@/lib/ai/agent";

const schema = z.object({
  actionLogId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthorizedDevice();
  if (!auth.ok) return auth.response;

  try {
    const body = schema.parse(await req.json());
    const res = await undoAIAction(body.actionLogId);
    if (!res.ok) return NextResponse.json({ error: res.message }, { status: 400 });
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Undo failed" },
      { status: 400 }
    );
  }
}
