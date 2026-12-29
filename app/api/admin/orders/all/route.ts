import { NextResponse } from "next/server";

import { syncAdminOrdersExcel } from "@/lib/admin-orders-store";
import { getAdminSession } from "@/lib/admin-auth";
import { clearSubmittedOrders } from "@/lib/orders-repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Deletes every submitted order in the admin's own zone. */
export async function DELETE() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
