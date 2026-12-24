import { NextResponse } from "next/server";

import { getSession } from "@/lib/auth/session";
import { syncAdminOrdersExcel } from "@/lib/admin-orders-store";
import { appendSubmittedOrder } from "@/lib/orders-repository";
import { submitOrderSchema } from "@/schemas/submit-order-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getSession("user");
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = submitOrderSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid order data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const submittedAt = new Date().toISOString();

    await appendSubmittedOrder(
      { ...parsed.data.customer, executiveName: session.executiveName ?? "" },
      parsed.data.items,
      submittedAt,
      session.zone
    );

    await syncAdminOrdersExcel(session.zone);

    return NextResponse.json({
      success: true,
      orderNumber: parsed.data.customer.orderNumber,
      submittedAt,
    });
  } catch (error) {
    console.error("Failed to submit order:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to save order",
      },
      { status: 500 }
    );
  }
}
