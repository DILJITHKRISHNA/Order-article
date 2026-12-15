import { getPool } from "@/lib/db/pool";
import type { Zone } from "@/lib/zones";

/**
 * Per-zone article workbooks stored in PostgreSQL (one row per zone).
 * The files are small (a few hundred KB), so a bytea column is enough.
 */

const CREATE_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS article_sheets (
    zone        text PRIMARY KEY,
    file        bytea NOT NULL,
    size_bytes  integer NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
  )`;

let tableReady: Promise<void> | null = null;

/** Creates the table on first use, so no manual migration step is needed. */
function ensureTable(): Promise<void> {
  if (!tableReady) {
    tableReady = getPool()
      .query(CREATE_TABLE_SQL)
      .then(() => undefined)
      .catch((error: unknown) => {
        tableReady = null; // retry on the next call
        throw error;
      });
  }
  return tableReady;
}

export async function readArticleSheetFromPostgres(
  zone: Zone
): Promise<{ buffer: Buffer; updatedAt: string } | null> {
  await ensureTable();
  const { rows } = await getPool().query<{ file: Buffer; updated_at: Date }>(
    "SELECT file, updated_at FROM article_sheets WHERE zone = $1",
    [zone]
  );
  const row = rows[0];
  if (!row) return null;
  return { buffer: row.file, updatedAt: new Date(row.updated_at).toISOString() };
}

export async function writeArticleSheetToPostgres(
  zone: Zone,
  buffer: Buffer
): Promise<void> {
  await ensureTable();
  await getPool().query(
    `INSERT INTO article_sheets (zone, file, size_bytes, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (zone) DO UPDATE SET
       file = EXCLUDED.file,
       size_bytes = EXCLUDED.size_bytes,
       updated_at = now()`,
    [zone, buffer, buffer.length]
  );
}

export async function deleteArticleSheetFromPostgres(zone: Zone): Promise<void> {
  await ensureTable();
  await getPool().query("DELETE FROM article_sheets WHERE zone = $1", [zone]);
}
