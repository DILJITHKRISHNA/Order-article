import type {
  AdminOrderRow,
  CustomerDetails,
  OrderLineItem,
  SubmittedOrderRecord,
} from "@/types/order";
import {
  createSubmittedOrderRecord,
  dedupeOrderLineItems,
  filterOrderedItems,
} from "@/lib/orders-utils";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { Zone } from "@/lib/zones";

interface SubmittedOrderItemRow {
  id: string;
  zone: string | null;
  order_number: string;
  customer_name: string;
  shop_name: string | null;
  executive_name: string | null;
  location: string;
  phone_number: string;
  article: string;
  color: string;
  size: string;
  qty: number;
  sku: string;
  submitted_at: string;
}

function mapRowToAdminOrder(row: SubmittedOrderItemRow): AdminOrderRow {
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerName: row.customer_name,
    shopName: row.shop_name ?? "",
    executiveName: row.executive_name ?? "",
    location: row.location,
    phoneNumber: row.phone_number,
    article: row.article,
    color: row.color,
    size: row.size,
    qty: row.qty,
    sku: row.sku,
    submittedAt: row.submitted_at,
  };
}

function groupRowsIntoSubmittedOrders(
  rows: SubmittedOrderItemRow[]
): SubmittedOrderRecord[] {
  const grouped = new Map<string, SubmittedOrderRecord>();

  for (const row of rows) {
    if (row.qty <= 0) continue;

    const key = `${row.order_number}-${row.submitted_at}`;
    const existing = grouped.get(key);

    const item: OrderLineItem = {
      article: row.article,
      color: row.color,
      size: row.size,
      qty: row.qty,
      sku: row.sku,
    };

    if (existing) {
      existing.items.push(item);
      continue;
    }

    grouped.set(
      key,
      createSubmittedOrderRecord(
        {
          orderNumber: row.order_number,
          customerName: row.customer_name,
          shopName: row.shop_name ?? "",
          executiveName: row.executive_name ?? "",
          location: row.location,
          phoneNumber: row.phone_number,
        },
        [item],
        row.submitted_at,
        row.zone ?? undefined
      )
    );
  }

  return Array.from(grouped.values());
}

export async function appendSubmittedOrderToSupabase(
  customer: CustomerDetails,
  items: OrderLineItem[],
  submittedAt: string,
  zone: Zone
): Promise<SubmittedOrderRecord> {
  const supabase = createSupabaseAdminClient();
  const orderedItems = dedupeOrderLineItems(filterOrderedItems(items));

  const { data: existingOrder, error: existingError } = await supabase
    .from("submitted_order_items")
    .select("order_number")
    .eq("order_number", customer.orderNumber)
    .limit(1);

  if (existingError) {
    throw new Error(`Supabase duplicate check failed: ${existingError.message}`);
  }

  if ((existingOrder ?? []).length > 0) {
    throw new Error("This order has already been submitted");
  }

  const rows = orderedItems.map((item) => ({
    zone,
    order_number: customer.orderNumber,
    customer_name: customer.customerName,
    shop_name: customer.shopName,
    executive_name: customer.executiveName,
    location: customer.location,
    phone_number: customer.phoneNumber,
    article: item.article,
    color: item.color,
    size: item.size,
    qty: item.qty,
    sku: item.sku,
    submitted_at: submittedAt,
  }));

  const { error } = await supabase.from("submitted_order_items").insert(rows);

  if (error) {
    throw new Error(`Supabase insert failed: ${error.message}`);
  }

  return createSubmittedOrderRecord(customer, orderedItems, submittedAt, zone);
}

/**
 * Saves the new lines first and removes dropped ones after, so a failure part
 * way never loses the order.
 */
export async function replaceSubmittedOrderInSupabase(
  customer: CustomerDetails,
  items: OrderLineItem[],
  submittedAt: string,
  zone: Zone
): Promise<void> {
  const supabase = createSupabaseAdminClient();

  const { data: existing, error: existingError } = await supabase
    .from("submitted_order_items")
    .select("id")
    .eq("zone", zone)
    .eq("order_number", customer.orderNumber)
    .eq("submitted_at", submittedAt)
    .limit(1);

  if (existingError) {
    throw new Error(`Supabase read failed: ${existingError.message}`);
  }
  if (!existing?.length) throw new Error("Order not found");

  const { data: saved, error } = await supabase
    .from("submitted_order_items")
    .upsert(
      items.map((item) => ({
        zone,
        order_number: customer.orderNumber,
        customer_name: customer.customerName,
        shop_name: customer.shopName,
        executive_name: customer.executiveName,
        location: customer.location,
        phone_number: customer.phoneNumber,
        article: item.article,
        color: item.color,
        size: item.size,
        qty: item.qty,
        sku: item.sku,
        submitted_at: submittedAt,
      })),
      { onConflict: "order_number,sku" }
    )
    .select("id");

  if (error) {
    throw new Error(`Supabase update failed: ${error.message}`);
  }

  const { error: deleteError } = await supabase
    .from("submitted_order_items")
    .delete()
    .eq("zone", zone)
    .eq("order_number", customer.orderNumber)
    .eq("submitted_at", submittedAt)
    .not("id", "in", `(${(saved ?? []).map((row) => row.id).join(",")})`);

  if (deleteError) {
    throw new Error(`Supabase delete failed: ${deleteError.message}`);
  }
}

export async function clearSubmittedOrdersFromSupabase(zone: Zone): Promise<void> {
  const supabase = createSupabaseAdminClient();

  const { error } = await supabase
    .from("submitted_order_items")
    .delete()
    .eq("zone", zone);

  if (error) {
    throw new Error(`Supabase clear failed: ${error.message}`);
  }
}

export async function deleteSubmittedOrderLineFromSupabase(
  orderNumber: string,
  sku: string,
  submittedAt: string,
  zone: Zone,
  id?: string
): Promise<void> {
  const supabase = createSupabaseAdminClient();

  let query = supabase
    .from("submitted_order_items")
    .delete()
    .eq("zone", zone);

  if (id) {
    query = query.eq("id", id);
  } else {
    query = query
      .eq("order_number", orderNumber)
      .eq("sku", sku)
      .eq("submitted_at", submittedAt);
  }

  const { data, error } = await query.select("id");

  if (error) {
    throw new Error(`Supabase delete failed: ${error.message}`);
  }

  if (!data || data.length === 0) {
    throw new Error("Order line not found");
  }
}

function mapRowsToAdminOrders(rows: SubmittedOrderItemRow[]): AdminOrderRow[] {
  const seen = new Set<string>();

  return rows
    .filter((row) => row.qty > 0)
    .filter((row) => {
      const key = row.id ?? `${row.order_number}-${row.sku}-${row.submitted_at}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(mapRowToAdminOrder);
}

export async function countSubmittedOrderItemsInSupabase(zone: Zone): Promise<number> {
  const supabase = createSupabaseAdminClient();

  const { count, error } = await supabase
    .from("submitted_order_items")
    .select("*", { count: "exact", head: true })
    .eq("zone", zone);

  if (error) {
    throw new Error(`Supabase count failed: ${error.message}`);
  }

  return count ?? 0;
}

export async function countUniqueOrdersInSupabase(zone: Zone): Promise<number> {
  const supabase = createSupabaseAdminClient();
  const rows = await fetchAllRows<{ order_number: string }>(
    supabase,
    "submitted_order_items",
    { select: "order_number", orderBy: "submitted_at", ascending: false, zone }
  );

  return new Set(rows.map((row) => row.order_number)).size;
}

export async function readSubmittedOrderRowsPageFromSupabase(
  page: number,
  pageSize: number,
  zone: Zone
): Promise<AdminOrderRow[]> {
  const supabase = createSupabaseAdminClient();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, error } = await supabase
    .from("submitted_order_items")
    .select("*")
    .eq("zone", zone)
    .order("submitted_at", { ascending: false })
    .range(from, to);

  if (error) {
    throw new Error(`Supabase read failed: ${error.message}`);
  }

  return mapRowsToAdminOrders((data ?? []) as SubmittedOrderItemRow[]);
}

export async function readSubmittedOrderRowsFromSupabase(zone: Zone): Promise<AdminOrderRow[]> {
  const supabase = createSupabaseAdminClient();
  const rows = await fetchAllRows<SubmittedOrderItemRow>(
    supabase,
    "submitted_order_items",
    { orderBy: "submitted_at", ascending: false, zone }
  );

  return mapRowsToAdminOrders(rows);
}

export async function readSubmittedOrdersFromSupabase(zone: Zone): Promise<SubmittedOrderRecord[]> {
  const supabase = createSupabaseAdminClient();
  const rows = await fetchAllRows<SubmittedOrderItemRow>(
    supabase,
    "submitted_order_items",
    { orderBy: "submitted_at", ascending: false, zone }
  );

  return groupRowsIntoSubmittedOrders(rows);
}
