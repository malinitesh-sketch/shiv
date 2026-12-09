import { NextResponse } from "next/server";
import { tryConnectDB } from "@/lib/db/connect";
import { getAIProviderStatus } from "@/lib/ai/provider";
import { isVapidConfigured } from "@/lib/notifications/push";

export async function GET() {
  const probe = await tryConnectDB();

  return NextResponse.json({
    ok: probe.connected || probe.optionalMode,
    app: "SHIV",
    database: {
      connected: probe.connected,
      optionalMode: probe.optionalMode,
      status: probe.statusLabel,
      dbName: process.env.MONGODB_DB_NAME || "shiv",
      error: probe.connected ? undefined : probe.error,
    },
    ai: getAIProviderStatus(),
    push: {
      vapidConfigured: isVapidConfigured(),
    },
    timestamp: new Date().toISOString(),
  });
}
