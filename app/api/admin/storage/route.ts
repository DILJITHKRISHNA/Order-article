import { NextResponse } from "next/server";

import {
  getActiveStorageName,
  isCloudStorageEnabled,
} from "@/lib/orders-repository";
import {
  isSupabaseConfigured,
  testSupabaseConnection,
} from "@/lib/supabase/server";
import { isPostgresConfigured, testPostgresConnection } from "@/lib/db/pool";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  // Report on the database actually in use (see getActiveStorageName).
  if (isPostgresConfigured()) {
    const connection = await testPostgresConnection();
    return NextResponse.json({
      provider: getActiveStorageName(),
      cloudEnabled: isCloudStorageEnabled(),
      supabaseConfigured: true,
      supabaseConnected: connection.ok,
      supabaseMessage: connection.message,
    });
  }

  const supabaseConfigured = isSupabaseConfigured();
  const connection = supabaseConfigured
    ? await testSupabaseConnection()
    : { ok: false, message: "Supabase environment variables are not set" };

  return NextResponse.json({
    provider: getActiveStorageName(),
    cloudEnabled: isCloudStorageEnabled(),
    supabaseConfigured,
    supabaseConnected: connection.ok,
    supabaseMessage: connection.message,
  });
}
