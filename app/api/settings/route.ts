import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { readSummaryMode } from "@/lib/settings-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Display settings for the logged-in user's zone. */
export async function GET() {
  const session = await getSession("user");
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    return NextResponse.json({ summaryMode: await readSummaryMode(session.zone) });
  } catch (error) {
    console.error("Failed to load settings:", error);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}
