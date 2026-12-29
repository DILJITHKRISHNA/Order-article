import { NextResponse } from "next/server";
import { z } from "zod";

import { syncAdminOrdersExcel } from "@/lib/admin-orders-store";
import { getAdminSession } from "@/lib/admin-auth";
import {
  DEFAULT_ADMIN_PAGE_SIZE,
  appendSubmittedOrder,
  deleteSubmittedOrderLine,
  readFilteredOrderRows,
  readFilteredOrderRowsPage,
  readSubmittedOrderRowsPage,
} from "@/lib/orders-repository";
import {
  columnValues,
  filtersFromParams,
  isOrderColumn,
} from "@/lib/admin-order-filters";
import { submitOrderSchema } from "@/schemas/submit-order-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deleteOrderLineSchema = z.object({
  id: z.string().optional(),
  orderNumber: z.string().min(1),
  sku: z.string().min(1),
  submittedAt: z.string().min(1),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});

function parsePagination(searchParams: URLSearchParams) {
  const page = Number(searchParams.get("page") ?? "1");
  const pageSize = Number(
    searchParams.get("pageSize") ?? String(DEFAULT_ADMIN_PAGE_SIZE)
  );

  return {
    page: Number.isFinite(page) ? page : 1,
    pageSize: Number.isFinite(pageSize) ? pageSize : DEFAULT_ADMIN_PAGE_SIZE,
  };
}

export async function GET(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const { page, pageSize } = parsePagination(searchParams);
    // A column's tick list offers what the other filters leave, as Excel does.
    const column = searchParams.get("values");
    if (isOrderColumn(column)) {
      const filters = filtersFromParams(searchParams);
      const others = { ...filters.columns };
      delete others[column];
      const { rows } = await readFilteredOrderRows(session.zone, {
        ...filters,
        columns: others,
      });
      return NextResponse.json({
        values: columnValues(rows, column, filters.timeZone),
      });
    }
    // Printing needs every matching row, not one page.
    if (searchParams.get("all") === "1") {
      const { rows } = await readFilteredOrderRows(
        session.zone,
        filtersFromParams(searchParams)
      );
      return NextResponse.json({ orders: rows });
    }
    const result = await readFilteredOrderRowsPage(
      session.zone,
      filtersFromParams(searchParams),
      page,
      pageSize
    );

    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to read admin orders:", error);
    return NextResponse.json(
      { error: "Failed to read orders" },
      { status: 500 }
    );
  }
}

/** An order entered by hand, always into the admin's own zone. */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const parsed = submitOrderSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid order data" },
        { status: 400 }
      );
    }

    await appendSubmittedOrder(
      parsed.data.customer,
      parsed.data.items,
      new Date().toISOString(),
      session.zone
    );
    await syncAdminOrdersExcel(session.zone);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to add admin order:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to add order" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = deleteOrderLineSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid delete request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    await deleteSubmittedOrderLine(
      parsed.data.orderNumber,
      parsed.data.sku,
      parsed.data.submittedAt,
      session.zone,
      parsed.data.id
    );

    await syncAdminOrdersExcel(session.zone);

    const result = await readSubmittedOrderRowsPage(
      session.zone,
      parsed.data.page ?? 1,
      parsed.data.pageSize ?? DEFAULT_ADMIN_PAGE_SIZE
    );

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Failed to delete admin order line:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to delete order line",
      },
      { status: 500 }
    );
  }
}
