import { NextResponse } from "next/server";

import { syncAdminOrdersExcel } from "@/lib/admin-orders-store";
import { getAdminSession } from "@/lib/admin-auth";
import { verifyZonePassword } from "@/lib/auth/credentials";
import { clearSubmittedOrders } from "@/lib/orders-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readPassword(request: Request): Promise<string> {
  const body = (await request.json().catch(() => null)) as {
    password?: unknown;
  } | null;
  return typeof body?.password === "string" ? body.password : "";
}

/** Lets the popup enable its delete button once the admin password is right. */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const password = await readPassword(request);
  return NextResponse.json({
    valid: verifyZonePassword("admin", session.zone, password),
  });
}

/** Deletes every submitted order in the admin's own zone. */
export async function DELETE(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const password = await readPassword(request);
  if (!verifyZonePassword("admin", session.zone, password)) {
    return NextResponse.json({ error: "Incorrect password" }, { status: 403 });
  }

  try {
    await clearSubmittedOrders(session.zone);
    await syncAdminOrdersExcel(session.zone);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete all orders:", error);
    return NextResponse.json(
      { error: "Failed to delete orders" },
      { status: 500 }
    );
  }
}
