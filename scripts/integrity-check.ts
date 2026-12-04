import { loadEvents, loadRegister } from "../lib/data/register-db";
import { AURORA_REGISTER_ID, registers } from "../lib/data/registers";
import { ensureSchema, query } from "../lib/data/pg";
import { getPool } from "../lib/data/pg";

async function main() {
  await ensureSchema();
  const db = getPool();
  const problems: string[] = [];

  for (const info of registers.filter((r) => r.id === AURORA_REGISTER_ID || r.id === "nordlys-energy")) {
    const cap = await loadRegister(info.id);
    const held = cap.shareholders.reduce((sum, h) => sum + h.shares, 0);
    if (held !== cap.sharesOutstanding) {
      problems.push(`${info.id}: composed outstanding ${cap.sharesOutstanding} != sum ${held}`);
    }
    const negatives = cap.shareholders.filter((h) => h.shares < 0);
    if (negatives.length) problems.push(`${info.id}: negative balances ${negatives.map((h) => h.id).join(",")}`);

    const row = await query<{ held: string; outstanding: string }>(
      db,
      `SELECT COALESCE(SUM(s.shares),0)::text AS held, m.shares_outstanding::text AS outstanding
       FROM register_meta m LEFT JOIN shareholders s ON s.register_id = m.register_id
       WHERE m.register_id = $1 GROUP BY m.shares_outstanding`,
      [info.id]
    );
    if (row[0] && Number(row[0].held) !== Number(row[0].outstanding)) {
      problems.push(`${info.id}: sql held ${row[0].held} != meta ${row[0].outstanding}`);
    }

    const events = await loadEvents(info.id);
    const groups = new Map<string, { debit: number; credit: number }>();
    for (const event of events) {
      if (!event.groupId || event.shares == null) continue;
      if (event.kind !== "debit" && event.kind !== "credit") continue;
      const g = groups.get(event.groupId) ?? { debit: 0, credit: 0 };
      if (event.kind === "debit") g.debit += event.shares;
      else g.credit += event.shares;
      groups.set(event.groupId, g);
    }
    for (const [groupId, g] of groups) {
      if (g.debit > 0 && g.credit > 0 && g.debit !== g.credit) {
        problems.push(`${info.id}: group ${groupId} debit ${g.debit} credit ${g.credit}`);
      }
    }
  }

  if (problems.length) {
    console.error(JSON.stringify({ ok: false, problems }, null, 2));
    process.exit(1);
  }
  const cap = await loadRegister(AURORA_REGISTER_ID);
  console.log(
    JSON.stringify({
      ok: true,
      auroraHolders: cap.shareholders.length,
      outstanding: cap.sharesOutstanding,
    })
  );
  await db.end();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
