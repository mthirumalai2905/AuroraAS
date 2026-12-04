import { NextResponse } from "next/server";
import { ensureSchema, getPool, queryOne } from "@/lib/data/pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  try {
    await ensureSchema();
    const db = getPool();
    const row = await queryOne<{
      books: number;
      holders: number;
      events: number;
      ok: number;
    }>(
      db,
      `SELECT
         1 AS ok,
         (SELECT COUNT(*)::int FROM register_meta) AS books,
         (SELECT COUNT(*)::int FROM shareholders) AS holders,
         (SELECT COUNT(*)::int FROM register_events) AS events`
    );
    return NextResponse.json({
      ok: true,
      postgres: "up",
      books: row?.books ?? 0,
      holders: row?.holders ?? 0,
      events: row?.events ?? 0,
      ms: Date.now() - started,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        postgres: "down",
        error: error instanceof Error ? error.message : "health check failed",
        ms: Date.now() - started,
      },
      { status: 503 }
    );
  }
}
