import { NextResponse } from "next/server";
import { getAuthState, setLocalSessionCookieOnResponse } from "@/lib/auth/deviceAuth";

export async function GET() {
  try {
    const state = await getAuthState();
    const res = NextResponse.json(state);
    if (state.authorized && state.device) {
      await setLocalSessionCookieOnResponse(res, state.device);
    }
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        authorized: false,
        needsInitialSetup: false,
        databaseAvailable: false,
        databaseOptional: true,
        dbStatus: "OFFLINE MODE",
        device: null,
        error: err instanceof Error ? err.message : "Session check failed",
      },
      { status: 503 }
    );
  }
}
