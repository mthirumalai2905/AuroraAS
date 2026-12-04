import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const r = await pool.query(`
  SELECT
    (SELECT COUNT(*)::int FROM shareholders WHERE register_id = 'aurora-equity') AS aurora_holders,
    (SELECT COUNT(*)::int FROM register_events WHERE register_id = 'aurora-equity') AS aurora_events,
    (SELECT COUNT(*)::int FROM shareholders WHERE register_id = 'nordlys-energy') AS nordlys_holders,
    (SELECT name FROM register_meta WHERE register_id = 'aurora-equity') AS aurora_name,
    (SELECT email FROM shareholders WHERE id = 'semantic-as-0') AS semantic_email
`);
console.log(JSON.stringify(r.rows[0], null, 2));
await pool.query("SELECT 1 FROM shareholders LIMIT 1");
await pool.end();
console.log("ok");
