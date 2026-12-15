import { Pool } from "pg";

/**
 * PostgreSQL connection (self-hosted database on the VPS).
 *
 *  - DATABASE_URL      postgresql://user:password@host:port/database
 *  - DATABASE_CA_CERT  optional PEM certificate of the server. When set, the
 *                      connection is encrypted and the server is verified.
 *                      Newlines may be written as "\n" (single-line env value).
 *
 * When DATABASE_URL is not set, the app keeps using Supabase.
 */

// One pool per server instance (also survives Next.js hot reload in dev).
const globalForPg = globalThis as unknown as { orderArticlePool?: Pool };

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getPool(): Pool {
  if (!globalForPg.orderArticlePool) {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error("DATABASE_URL is not set");
    }

    const ca = process.env.DATABASE_CA_CERT?.trim().replace(/\\n/g, "\n");

    globalForPg.orderArticlePool = new Pool({
      connectionString,
      ssl: ca ? { ca } : undefined,
      // Serverless runs many small instances: keep each one light.
      max: 2,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return globalForPg.orderArticlePool;
}

export async function testPostgresConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  if (!isPostgresConfigured()) {
    return { ok: false, message: "DATABASE_URL is not set" };
  }

  try {
    await getPool().query("SELECT 1 FROM submitted_order_items LIMIT 1");
    return { ok: true, message: "Connected" };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Failed to connect to PostgreSQL",
    };
  }
}
