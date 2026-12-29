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
import { getPool } from "@/lib/db/pool";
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

const ORDER_COLUMNS = `id, zone, order_number, customer_name, shop_name, executive_name,
  location, phone_number, article, color, size, qty, sku, submitted_at`;

/** pg returns timestamptz as a Date; the rest of the app expects ISO strings. */
function normalizeRows(
  rows: Array<Omit<SubmittedOrderItemRow, "submitted_at"> & { submitted_at: string | Date }>
): SubmittedOrderItemRow[] {
  return rows.map((row) => ({
    ...row,
    submitted_at: new Date(row.submitted_at).toISOString(),
  }));
}

async function selectZoneRows(zone: Zone): Promise<SubmittedOrderItemRow[]> {
  const { rows } = await getPool().query(
    `SELECT ${ORDER_COLUMNS} FROM submitted_order_items
     WHERE zone = $1 ORDER BY submitted_at DESC`,
    [zone]
  );
  return normalizeRows(rows);
}

export async function appendSubmittedOrderToPostgres(
  customer: CustomerDetails,
  items: OrderLineItem[],
  submittedAt: string,
  zone: Zone
): Promise<SubmittedOrderRecord> {
  const orderedItems = dedupeOrderLineItems(filterOrderedItems(items));
  const pool = getPool();

  const existing = await pool.query(
    "SELECT 1 FROM submitted_order_items WHERE order_number = $1 LIMIT 1",
    [customer.orderNumber]
  );

  if (existing.rowCount) {
    throw new Error("This order has already been submitted");
  }

  // A single statement inserts every line, so an order is saved all-or-nothing.
  await pool.query(
    `INSERT INTO submitted_order_items
       (zone, order_number, customer_name, shop_name, executive_name, location,
        phone_number, article, color, size, qty, sku, submitted_at)
     SELECT $1, $2, $3, $4, $5, $6, $7, t.article, t.color, t.size, t.qty, t.sku, $8
     FROM unnest($9::text[], $10::text[], $11::text[], $12::int[], $13::text[])
       AS t(article, color, size, qty, sku)`,
    [
      zone,
      customer.orderNumber,
      customer.customerName,
      customer.shopName,
      customer.executiveName,
      customer.location,
      customer.phoneNumber,
      submittedAt,
      orderedItems.map((item) => item.article),
      orderedItems.map((item) => item.color),
      orderedItems.map((item) => item.size),
      orderedItems.map((item) => item.qty),
      orderedItems.map((item) => item.sku),
    ]
  );

  return createSubmittedOrderRecord(customer, orderedItems, submittedAt, zone);
}

/** Swaps an order's lines in one transaction; its number and date stay. */
export async function replaceSubmittedOrderInPostgres(
  customer: CustomerDetails,
  items: OrderLineItem[],
  submittedAt: string,
  zone: Zone
): Promise<void> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const removed = await client.query(
      `DELETE FROM submitted_order_items
       WHERE zone = $1 AND order_number = $2 AND submitted_at = $3`,
      [zone, customer.orderNumber, submittedAt]
    );
    if (!removed.rowCount) throw new Error("Order not found");

    await client.query(
      `INSERT INTO submitted_order_items
         (zone, order_number, customer_name, shop_name, executive_name, location,
          phone_number, article, color, size, qty, sku, submitted_at)
       SELECT $1, $2, $3, $4, $5, $6, $7, t.article, t.color, t.size, t.qty, t.sku, $8
       FROM unnest($9::text[], $10::text[], $11::text[], $12::int[], $13::text[])
         AS t(article, color, size, qty, sku)`,
      [
        zone,
        customer.orderNumber,
        customer.customerName,
        customer.shopName,
        customer.executiveName,
        customer.location,
        customer.phoneNumber,
        submittedAt,
        items.map((item) => item.article),
        items.map((item) => item.color),
        items.map((item) => item.size),
        items.map((item) => item.qty),
        items.map((item) => item.sku),
      ]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function clearSubmittedOrdersFromPostgres(zone: Zone): Promise<void> {
  await getPool().query("DELETE FROM submitted_order_items WHERE zone = $1", [zone]);
}

export async function deleteSubmittedOrderLineFromPostgres(
  orderNumber: string,
  sku: string,
  submittedAt: string,
  zone: Zone,
  id?: string
): Promise<void> {
  const result = id
    ? await getPool().query(
        "DELETE FROM submitted_order_items WHERE zone = $1 AND id = $2 RETURNING id",
        [zone, id]
      )
    : await getPool().query(
        `DELETE FROM submitted_order_items
         WHERE zone = $1 AND order_number = $2 AND sku = $3 AND submitted_at = $4
         RETURNING id`,
        [zone, orderNumber, sku, submittedAt]
      );

  if (!result.rowCount) {
    throw new Error("Order line not found");
  }
}

export async function countSubmittedOrderItemsInPostgres(zone: Zone): Promise<number> {
  const { rows } = await getPool().query<{ count: number }>(
    "SELECT count(*)::int AS count FROM submitted_order_items WHERE zone = $1",
    [zone]
  );
  return rows[0]?.count ?? 0;
}

export async function countUniqueOrdersInPostgres(zone: Zone): Promise<number> {
  const { rows } = await getPool().query<{ count: number }>(
    `SELECT count(DISTINCT order_number)::int AS count
     FROM submitted_order_items WHERE zone = $1`,
    [zone]
  );
  return rows[0]?.count ?? 0;
}

export async function readSubmittedOrderRowsPageFromPostgres(
  page: number,
  pageSize: number,
  zone: Zone
): Promise<AdminOrderRow[]> {
  const { rows } = await getPool().query(
    `SELECT ${ORDER_COLUMNS} FROM submitted_order_items
     WHERE zone = $1 ORDER BY submitted_at DESC LIMIT $2 OFFSET $3`,
    [zone, pageSize, (page - 1) * pageSize]
  );
  return mapRowsToAdminOrders(normalizeRows(rows));
}

export async function readSubmittedOrderRowsFromPostgres(zone: Zone): Promise<AdminOrderRow[]> {
  return mapRowsToAdminOrders(await selectZoneRows(zone));
}

export async function readSubmittedOrdersFromPostgres(
  zone: Zone
): Promise<SubmittedOrderRecord[]> {
  return groupRowsIntoSubmittedOrders(await selectZoneRows(zone));
}
