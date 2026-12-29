import { NextResponse } from "next/server";
import { z } from "zod";

import { getAdminSession } from "@/lib/admin-auth";
import { syncAdminOrdersExcel } from "@/lib/admin-orders-store";
import {
  readSubmittedOrders,
  updateSubmittedOrder,
} from "@/lib/orders-repository";
import { submitOrderSchema } from "@/schemas/submit-order-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSchema = submitOrderSchema.extend({
  submittedAt: z.string().min(1),
});

/** One whole order, since its lines can be spread over several table pages. */
export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const order = (await readSubmittedOrders(session.zone)).find(
      (candidate) =>
        candidate.customer.orderNumber === searchParams.get("orderNumber") &&
        candidate.submittedAt === searchParams.get("submittedAt")
    );

    return order
      ? NextResponse.json({ order })
      : NextResponse.json({ error: "Order not found" }, { status: 404 });
  } catch (error) {
    console.error("Failed to read admin order:", error);
    return NextResponse.json({ error: "Failed to read order" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid order data" },
        { status: 400 }
      );
    }

    await updateSubmittedOrder(
      parsed.data.customer,
      parsed.data.items,
      parsed.data.submittedAt,
      session.zone
    );
    await syncAdminOrdersExcel(session.zone);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to update admin order:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update order" },
      { status: 500 }
    );
  }
}
