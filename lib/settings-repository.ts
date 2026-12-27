import { promises as fs } from "node:fs";
import path from "node:path";

import { ARTICLES_BUCKET } from "@/lib/articles/storage";
import { getPool, isPostgresConfigured } from "@/lib/db/pool";
import { getWritableDataFilePath } from "@/lib/server-data-path";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import {
  DEFAULT_SUMMARY_MODE,
  isSummaryMode,
  type SummaryMode,
} from "@/lib/summary-mode";
import type { Zone } from "@/lib/zones";

/**
 * Per-zone order summary setting. Needs no manual migration:
 *  - PostgreSQL: `zone_settings` table, created on first use.
 *  - Supabase: `<zone>/settings.json` in the private article bucket.
 *  - Otherwise: local `data/settings/<zone>.json`.
 */
const CREATE_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS zone_settings (
    zone          text PRIMARY KEY,
    summary_mode  text NOT NULL
  )`;

const objectPath = (zone: Zone) => `${zone}/settings.json`;
const localName = (zone: Zone) => path.join("settings", `${zone}.json`);

function modeFromJson(text: string): SummaryMode {
  const value = (JSON.parse(text) as { summaryMode?: unknown }).summaryMode;
  return isSummaryMode(value) ? value : DEFAULT_SUMMARY_MODE;
}

export async function readSummaryMode(zone: Zone): Promise<SummaryMode> {
  if (isPostgresConfigured()) {
    await getPool().query(CREATE_TABLE_SQL);
    const { rows } = await getPool().query<{ summary_mode: string }>(
      "SELECT summary_mode FROM zone_settings WHERE zone = $1",
      [zone]
    );
    const value = rows[0]?.summary_mode;
    return isSummaryMode(value) ? value : DEFAULT_SUMMARY_MODE;
  }

  if (isSupabaseConfigured()) {
    const { data, error } = await createSupabaseAdminClient()
      .storage.from(ARTICLES_BUCKET)
      .download(objectPath(zone));
    // No file yet means the admin has never changed the setting.
    return error || !data ? DEFAULT_SUMMARY_MODE : modeFromJson(await data.text());
  }

  const filePath = await getWritableDataFilePath(localName(zone));
  if (!filePath) return DEFAULT_SUMMARY_MODE;
  try {
    return modeFromJson(await fs.readFile(filePath, "utf8"));
  } catch {
    return DEFAULT_SUMMARY_MODE;
  }
}

export async function writeSummaryMode(
  zone: Zone,
  mode: SummaryMode
): Promise<void> {
  if (isPostgresConfigured()) {
    await getPool().query(CREATE_TABLE_SQL);
    await getPool().query(
      `INSERT INTO zone_settings (zone, summary_mode) VALUES ($1, $2)
       ON CONFLICT (zone) DO UPDATE SET summary_mode = EXCLUDED.summary_mode`,
      [zone, mode]
    );
    return;
  }

  const json = JSON.stringify({ summaryMode: mode });

  if (isSupabaseConfigured()) {
    const supabase = createSupabaseAdminClient();
    const created = await supabase.storage.createBucket(ARTICLES_BUCKET, {
      public: false,
    });
    if (created.error && !/already exists|duplicate/i.test(created.error.message)) {
      throw new Error(`Could not prepare storage bucket: ${created.error.message}`);
    }
    const { error } = await supabase.storage
      .from(ARTICLES_BUCKET)
      .upload(objectPath(zone), Buffer.from(json), {
        upsert: true,
        contentType: "application/json",
        cacheControl: "0", // a switch must be visible to users right away
      });
    if (error) throw new Error(`Could not save setting: ${error.message}`);
    return;
  }

  const filePath = await getWritableDataFilePath(localName(zone));
  if (!filePath) throw new Error("No writable storage available for settings");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, json);
}
