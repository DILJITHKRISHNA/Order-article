import { NextResponse } from "next/server";

import { getAdminSession } from "@/lib/admin-auth";
import { parseDealersWorkbook } from "@/lib/dealers/parse";
import { countDealers, importDealers } from "@/lib/dealers-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_DEALER_FILE_BYTES = 5 * 1024 * 1024;

function failure(error: unknown, fallback: string, status = 500) {
  return NextResponse.json(
    { error: error instanceof Error ? error.message : fallback },
    { status }
  );
}

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    return NextResponse.json({ count: await countDealers(session.zone) });
  } catch (error) {
    console.error("Failed to count dealers:", error);
    return failure(error, "Failed to load dealers");
  }
}

/** Import an Excel sheet of dealers into the admin's own zone. */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const upload = (await request.formData()).get("file");

    if (!(upload instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (!/\.xlsx?$/i.test(upload.name)) {
      return NextResponse.json(
        { error: "Only Excel files (.xlsx, .xls) are supported" },
        { status: 400 }
      );
    }
    if (upload.size === 0 || upload.size > MAX_DEALER_FILE_BYTES) {
      return NextResponse.json(
        { error: "File must be between 1 byte and 5 MB" },
        { status: 400 }
      );
    }

    let sheet;
    try {
      sheet = parseDealersWorkbook(Buffer.from(await upload.arrayBuffer()));
    } catch (error) {
      return failure(error, "Invalid Excel file", 422);
    }

    await importDealers(session.zone, sheet.dealers);

    return NextResponse.json({
      imported: sheet.dealers.length,
      skipped: sheet.skipped,
      count: await countDealers(session.zone),
    });
  } catch (error) {
    console.error("Failed to import dealers:", error);
    return failure(error, "Upload failed");
  }
}
