import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";

import { getPool, isPostgresConfigured } from "@/lib/db/pool";
import type { DealerSheetRow } from "@/lib/dealers/parse";
import type { DealerPayload } from "@/schemas/dealer-schema";
import { getWritableDataFilePath } from "@/lib/server-data-path";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all-rows";
import type { Zone } from "@/lib/zones";
import type { Dealer } from "@/types/order";

/**
 * Saved dealers per zone.
 *  - DATABASE_URL set: `dealers` table in PostgreSQL on the VPS.
 *  - Else Supabase configured: `dealers` table (see supabase/schema.sql).
 *  - Otherwise: local `data/dealers.json` (dev fallback).
 */
const DEALERS_FILENAME = "dealers.json";
const IMPORT_BATCH_SIZE = 500;
const DEALER_COLUMNS =
  "id, customer_name, shop_name, executive_name, location, phone_number";

interface DealerRow {
  id: string;
  customer_name: string;
  shop_name: string | null;
  executive_name: string | null;
  location: string;
  phone_number: string;
}

function mapRow(row: DealerRow): Dealer {
  return {
    id: row.id,
    customerName: row.customer_name,
    shopName: row.shop_name ?? "",
    executiveName: row.executive_name ?? "",
    location: row.location,
    phoneNumber: row.phone_number,
  };
}

function clean(payload: DealerPayload): DealerPayload {
  return {
    customerName: payload.customerName.trim(),
    shopName: payload.shopName.trim(),
    executiveName: payload.executiveName.trim(),
    location: payload.location.trim(),
    phoneNumber: payload.phoneNumber.trim(),
  };
}

/** A dealer is identified by its shop name, ignoring case and extra spaces. */
function shopKey(shopName: string): string {
  return shopName.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * One dealer per shop name. `dealers` must be newest first: the first one seen
 * wins, so older rows for the same shop (other phone or casing) are hidden.
 */
function onePerShop(dealers: Dealer[]): Dealer[] {
  const byShop = new Map<string, Dealer>();
  for (const dealer of dealers) {
    const key = shopKey(dealer.shopName);
    if (!byShop.has(key)) byShop.set(key, dealer);
  }
  return [...byShop.values()].sort((a, b) => a.shopName.localeCompare(b.shopName));
}

// --- local fallback ---------------------------------------------------------

type LocalStore = Record<string, Dealer[]>;
let memoryStore: LocalStore = {};

async function readLocal(): Promise<LocalStore> {
  const filePath = await getWritableDataFilePath(DEALERS_FILENAME);
  if (!filePath) return memoryStore;
  try {
    memoryStore = JSON.parse(await fs.readFile(filePath, "utf8")) as LocalStore;
  } catch {
    // missing or unreadable file: keep what we have in memory
  }
  return memoryStore;
}

async function writeLocal(store: LocalStore): Promise<void> {
  memoryStore = store;
  const filePath = await getWritableDataFilePath(DEALERS_FILENAME);
  if (filePath) await fs.writeFile(filePath, JSON.stringify(store, null, 2), "utf8");
}

// --- public API ---------------------------------------------------------------

export async function listDealers(zone: Zone): Promise<Dealer[]> {
  if (isPostgresConfigured()) {
    const { rows } = await getPool().query<DealerRow>(
      `SELECT id, customer_name, shop_name, executive_name, location, phone_number
       FROM dealers WHERE zone = $1 ORDER BY created_at DESC`,
      [zone]
    );
    return onePerShop(rows.map(mapRow));
  }

  if (isSupabaseConfigured()) {
    // Paged: an uploaded sheet can exceed Supabase's 1000-row response limit.
    const rows = await fetchAllRows<DealerRow>(
      createSupabaseAdminClient(),
      "dealers",
      { select: DEALER_COLUMNS, orderBy: "created_at", ascending: false, zone }
    );
    return onePerShop(rows.map(mapRow));
  }

  const store = await readLocal();
  // Saves append to the list, so the newest entries are at the end.
  return onePerShop([...(store[zone] ?? [])].reverse());
}

/** Number of dealers users can actually pick (one per shop name). */
export async function countDealers(zone: Zone): Promise<number> {
  return (await listDealers(zone)).length;
}

/**
 * Adds or updates many dealers from an uploaded sheet (matched on shop + phone).
 * Only the sheet's columns are written, so saved customer / executive names stay.
 */
export async function importDealers(
  zone: Zone,
  dealers: DealerSheetRow[]
): Promise<void> {
  if (isPostgresConfigured()) {
    // One statement, so a failed upload leaves nothing half imported.
    await getPool().query(
      `INSERT INTO dealers (zone, shop_name, location, phone_number)
       SELECT $1::text, * FROM unnest($2::text[], $3::text[], $4::text[])
       ON CONFLICT (zone, shop_name, phone_number) DO UPDATE SET
         location = EXCLUDED.location,
         created_at = now()`,
      [
        zone,
        dealers.map((dealer) => dealer.shopName),
        dealers.map((dealer) => dealer.location),
        dealers.map((dealer) => dealer.phoneNumber),
      ]
    );
    return;
  }

  if (isSupabaseConfigured()) {
    const supabase = createSupabaseAdminClient();
    for (let start = 0; start < dealers.length; start += IMPORT_BATCH_SIZE) {
      const { error } = await supabase.from("dealers").upsert(
        dealers.slice(start, start + IMPORT_BATCH_SIZE).map((dealer) => ({
          zone,
          shop_name: dealer.shopName,
          location: dealer.location,
          phone_number: dealer.phoneNumber,
          created_at: new Date().toISOString(),
        })),
        { onConflict: "zone,shop_name,phone_number" }
      );
      if (error) throw new Error(error.message);
    }
    return;
  }

  const store = await readLocal();
  const byKey = new Map(
    (store[zone] ?? []).map((item) => [
      `${item.shopName}\n${item.phoneNumber}`,
      item,
    ])
  );
  for (const dealer of dealers) {
    const key = `${dealer.shopName}\n${dealer.phoneNumber}`;
    const existing = byKey.get(key);
    byKey.delete(key);
    byKey.set(key, {
      customerName: "",
      executiveName: "",
      ...existing,
      ...dealer,
      id: existing?.id ?? randomUUID(),
    });
  }
  await writeLocal({ ...store, [zone]: [...byKey.values()] });
}

/**
 * Adds a dealer, or replaces the details saved for that shop name in this zone.
 * created_at doubles as "last saved", which is what listDealers orders by.
 */
export async function saveDealer(
  zone: Zone,
  payload: DealerPayload
): Promise<Dealer> {
  const dealer = clean(payload);

  if (isPostgresConfigured()) {
    const { rows } = await getPool().query<DealerRow>(
      `INSERT INTO dealers
         (zone, customer_name, shop_name, executive_name, location, phone_number)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (zone, shop_name, phone_number) DO UPDATE SET
         customer_name = EXCLUDED.customer_name,
         executive_name = EXCLUDED.executive_name,
         location = EXCLUDED.location,
         created_at = now()
       RETURNING id, customer_name, shop_name, executive_name, location, phone_number`,
      [
        zone,
        dealer.customerName,
        dealer.shopName,
        dealer.executiveName,
        dealer.location,
        dealer.phoneNumber,
      ]
    );
    return mapRow(rows[0]);
  }

  if (isSupabaseConfigured()) {
    const { data, error } = await createSupabaseAdminClient()
      .from("dealers")
      .upsert(
        {
          zone,
          customer_name: dealer.customerName,
          shop_name: dealer.shopName,
          executive_name: dealer.executiveName,
          location: dealer.location,
          phone_number: dealer.phoneNumber,
          created_at: new Date().toISOString(),
        },
        { onConflict: "zone,shop_name,phone_number" }
      )
      .select(DEALER_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return mapRow(data as DealerRow);
  }

  const store = await readLocal();
  const list = store[zone] ?? [];
  const existing = list.find(
    (item) => shopKey(item.shopName) === shopKey(dealer.shopName)
  );
  const saved: Dealer = { id: existing?.id ?? randomUUID(), ...dealer };
  await writeLocal({
    ...store,
    [zone]: [
      ...list.filter((item) => shopKey(item.shopName) !== shopKey(saved.shopName)),
      saved,
    ],
  });
  return saved;
}
