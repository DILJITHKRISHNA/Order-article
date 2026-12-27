import { NextResponse } from "next/server";

import { getAdminSession } from "@/lib/admin-auth";
import { parseArticlesWorkbook } from "@/lib/articles/parse";
import { readArticleFile } from "@/lib/articles/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Article catalog for the admin's own zone, used to add an order by hand. */
export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const file = await readArticleFile(session.zone);
    if (!file) {
      return NextResponse.json(
        { error: "Upload an article sheet before adding orders" },
        { status: 404 }
      );
    }
    return NextResponse.json({ articles: parseArticlesWorkbook(file.buffer) });
  } catch (error) {
    console.error("Failed to load admin catalog:", error);
    return NextResponse.json({ error: "Failed to load articles" }, { status: 500 });
  }
}
