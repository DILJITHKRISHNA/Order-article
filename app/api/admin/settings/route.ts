import { NextResponse } from "next/server";

import { getAdminSession } from "@/lib/admin-auth";
import { readSummaryMode, writeSummaryMode } from "@/lib/settings-repository";
import { isSummaryMode } from "@/lib/summary-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getAdminSession();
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

/** Switch the order summary view for the admin's own zone. */
export async function PUT(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { summaryMode?: unknown };
    if (!isSummaryMode(body.summaryMode)) {
      return NextResponse.json({ error: "Unknown summary view" }, { status: 400 });
    }
    await writeSummaryMode(session.zone, body.summaryMode);
    return NextResponse.json({ summaryMode: body.summaryMode });
  } catch (error) {
    console.error("Failed to save settings:", error);
    return NextResponse.json({ error: "Failed to save the setting" }, { status: 500 });
  }
}
