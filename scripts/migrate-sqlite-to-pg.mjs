import { DatabaseSync } from "node:sqlite";
import { homedir } from "node:os";
import { join } from "node:path";
import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const DATA = join(homedir(), ".aurora-as");
const FILES = [
  { registerId: "aurora-equity", sqlite: join(DATA, "aurora-register.sqlite"), forum: join(DATA, "aurora-forum.sqlite") },
  { registerId: "nordlys-energy", sqlite: join(DATA, "registers", "nordlys-energy.sqlite") },
];

function openSqlite(path) {
  return new DatabaseSync(path, { readOnly: true });
}

function jsonText(value) {
  if (value == null || value === "") return "{}";
  if (typeof value === "string") {
    try {
      JSON.parse(value);
      return value;
    } catch {
      return "{}";
    }
  }
  return JSON.stringify(value);
}

async function migrateRegister(pool, registerId, sqlitePath) {
  const db = openSqlite(sqlitePath);
  const meta = db.prepare("SELECT * FROM register_meta").get();
  const flags = db.prepare("SELECT * FROM app_flags").all();
  const holders = db.prepare("SELECT * FROM shareholders ORDER BY rank ASC").all();
  const events = db.prepare("SELECT * FROM register_events ORDER BY at ASC").all();
  db.close();

  await pool.query(
    `INSERT INTO register_meta (
      register_id, name, org_nr, as_of, share_class, shares_outstanding, holders, companies, persons,
      company_shares_pct, largest_id, largest_name, largest_pct, top10_pct, countries, domestic_pct,
      registered, updated_at, updated_by
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
    ON CONFLICT (register_id) DO UPDATE SET
      name = EXCLUDED.name, org_nr = EXCLUDED.org_nr, as_of = EXCLUDED.as_of,
      share_class = EXCLUDED.share_class, shares_outstanding = EXCLUDED.shares_outstanding,
      holders = EXCLUDED.holders, companies = EXCLUDED.companies, persons = EXCLUDED.persons,
      company_shares_pct = EXCLUDED.company_shares_pct, largest_id = EXCLUDED.largest_id,
      largest_name = EXCLUDED.largest_name, largest_pct = EXCLUDED.largest_pct,
      top10_pct = EXCLUDED.top10_pct, countries = EXCLUDED.countries,
      domestic_pct = EXCLUDED.domestic_pct, registered = EXCLUDED.registered,
      updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
    [
      registerId,
      meta.name,
      meta.org_nr,
      meta.as_of,
      meta.share_class,
      meta.shares_outstanding,
      meta.holders,
      meta.companies,
      meta.persons,
      meta.company_shares_pct,
      meta.largest_id,
      meta.largest_name,
      meta.largest_pct,
      meta.top10_pct,
      meta.countries,
      meta.domestic_pct,
      meta.registered,
      meta.updated_at,
      meta.updated_by,
    ]
  );

  for (const h of holders) {
    await pool.query(
      `INSERT INTO shareholders (
        register_id, id, rank, kind, name, first_name, display_name, investor_id, org_nr, contact,
        address, address2, postal_code, city, country, email, shares, opening_shares,
        stake_text, pct, cum_pct, transfers_json, created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,$23,$24
      )
      ON CONFLICT (register_id, id) DO UPDATE SET
        rank = EXCLUDED.rank, kind = EXCLUDED.kind, name = EXCLUDED.name, first_name = EXCLUDED.first_name,
        display_name = EXCLUDED.display_name, investor_id = EXCLUDED.investor_id, org_nr = EXCLUDED.org_nr,
        contact = EXCLUDED.contact, address = EXCLUDED.address, address2 = EXCLUDED.address2,
        postal_code = EXCLUDED.postal_code, city = EXCLUDED.city, country = EXCLUDED.country,
        email = EXCLUDED.email, shares = EXCLUDED.shares, opening_shares = EXCLUDED.opening_shares,
        stake_text = EXCLUDED.stake_text, pct = EXCLUDED.pct, cum_pct = EXCLUDED.cum_pct,
        transfers_json = EXCLUDED.transfers_json, updated_at = EXCLUDED.updated_at`,
      [
        registerId,
        h.id,
        h.rank,
        h.kind,
        h.name,
        h.first_name,
        h.display_name,
        h.investor_id,
        h.org_nr,
        h.contact,
        h.address,
        h.address2,
        h.postal_code,
        h.city,
        h.country,
        h.email,
        h.shares,
        h.opening_shares,
        h.stake_text,
        h.pct,
        h.cum_pct,
        jsonText(h.transfers_json),
        h.created_at,
        h.updated_at,
      ]
    );
  }

  for (const e of events) {
    await pool.query(
      `INSERT INTO register_events (
        register_id, id, at, actor, source, kind, holder_id, holder_name, shares, field, before_value,
        after_value, counterparty_id, counterparty_name, group_id, note, audit_hash
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      ON CONFLICT (id) DO NOTHING`,
      [
        registerId,
        e.id,
        e.at,
        e.actor,
        e.source,
        e.kind,
        e.holder_id,
        e.holder_name,
        e.shares,
        e.field,
        e.before_value,
        e.after_value,
        e.counterparty_id,
        e.counterparty_name,
        e.group_id,
        e.note,
        e.audit_hash,
      ]
    );
  }

  for (const f of flags) {
    await pool.query(
      `INSERT INTO app_flags (register_id, key, value) VALUES ($1,$2,$3)
       ON CONFLICT (register_id, key) DO UPDATE SET value = EXCLUDED.value`,
      [registerId, f.key, f.value]
    );
  }

  return { holders: holders.length, events: events.length };
}

async function migrateForum(pool, registerId, sqlitePath) {
  const db = openSqlite(sqlitePath);
  const offers = db.prepare("SELECT * FROM forum_offers ORDER BY created_at ASC").all();
  const messages = db.prepare("SELECT * FROM forum_messages ORDER BY at ASC").all();
  db.close();

  for (const o of offers) {
    await pool.query(
      `INSERT INTO forum_offers (
        register_id, id, created_at, updated_at, shares, seller_email, seller_name, seller_holder_id,
        seller_holder_name, seller_vote, buyer_email, buyer_name, buyer_holder_id, buyer_holder_name,
        buyer_vote, status, settled_at, settlement_group_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
      ON CONFLICT (register_id, id) DO UPDATE SET
        updated_at = EXCLUDED.updated_at, shares = EXCLUDED.shares, seller_vote = EXCLUDED.seller_vote,
        buyer_email = EXCLUDED.buyer_email, buyer_name = EXCLUDED.buyer_name,
        buyer_holder_id = EXCLUDED.buyer_holder_id, buyer_holder_name = EXCLUDED.buyer_holder_name,
        buyer_vote = EXCLUDED.buyer_vote, status = EXCLUDED.status, settled_at = EXCLUDED.settled_at,
        settlement_group_id = EXCLUDED.settlement_group_id`,
      [
        registerId,
        o.id,
        o.created_at,
        o.updated_at,
        o.shares,
        o.seller_email,
        o.seller_name,
        o.seller_holder_id,
        o.seller_holder_name,
        o.seller_vote,
        o.buyer_email,
        o.buyer_name,
        o.buyer_holder_id,
        o.buyer_holder_name,
        o.buyer_vote,
        o.status,
        o.settled_at,
        o.settlement_group_id,
      ]
    );
  }

  for (const m of messages) {
    await pool.query(
      `INSERT INTO forum_messages (register_id, id, at, author_email, author_name, kind, text, offer_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (register_id, id) DO NOTHING`,
      [registerId, m.id, m.at, m.author_email, m.author_name, m.kind, m.text, m.offer_id]
    );
  }

  return { offers: offers.length, messages: messages.length };
}

const pool = new pg.Pool({ connectionString: DATABASE_URL });
try {
  for (const file of FILES) {
    const stats = await migrateRegister(pool, file.registerId, file.sqlite);
    console.log(file.registerId, "holders", stats.holders, "events", stats.events);
    if (file.forum) {
      const forum = await migrateForum(pool, file.registerId, file.forum);
      console.log(file.registerId, "forum offers", forum.offers, "messages", forum.messages);
    }
  }
  const counts = await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM shareholders) AS holders,
      (SELECT COUNT(*)::int FROM register_events) AS events,
      (SELECT COUNT(*)::int FROM register_meta) AS books
  `);
  console.log("postgres totals", counts.rows[0]);
} finally {
  await pool.end();
}
