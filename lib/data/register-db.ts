import type { PoolClient } from "pg";
import {
  SHARES_OUTSTANDING,
  TRANSFER_COLUMNS,
  auroraEquity,
  type AuroraEquityRegister,
  type Shareholder,
  type ShareholderKind,
  type TransferKey,
} from "@/lib/data/aurora-equity";
import {
  composeRegister,
  displayHolderName,
  inferHolderKind,
  stampEvent,
  type RegisterEvent,
  type RegisterEventSource,
} from "@/lib/data/register-log";
import { AURORA_REGISTER_ID, getRegisterInfo } from "@/lib/data/registers";
import { ensureSchema, getPool, lockRegister, query, queryOne, type Db } from "@/lib/data/pg";
import { testInboxList } from "@/lib/data/test-inboxes";

type RegisterMeta = Pick<AuroraEquityRegister, "name" | "orgNr" | "asOf" | "shareClass">;

type HolderRow = {
  id: string;
  rank: number;
  kind: string;
  name: string;
  first_name: string;
  display_name: string;
  investor_id: string;
  org_nr: string | null;
  contact: string | null;
  address: string;
  address2: string;
  postal_code: string;
  city: string;
  country: string;
  email: string;
  activity: boolean;
  shares: number;
  opening_shares: number | null;
  stake_text: string;
  pct: number;
  cum_pct: number;
  transfers_json: unknown;
};

type EventRow = {
  id: string;
  at: string;
  actor: string;
  source: string;
  kind: string;
  holder_id: string;
  holder_name: string;
  shares: number | null;
  field: string | null;
  before_value: string | null;
  after_value: string | null;
  counterparty_id: string | null;
  counterparty_name: string | null;
  group_id: string | null;
  note: string | null;
  audit_hash: string;
};

const FIELD_ALIASES: Record<
  string,
  | "name"
  | "firstName"
  | "investorId"
  | "address"
  | "address2"
  | "postalCode"
  | "city"
  | "country"
  | "email"
  | "activity"
  | "shares"
  | "openingShares"
> = {
  name: "name",
  first_name: "firstName",
  firstName: "firstName",
  investor_id: "investorId",
  investorId: "investorId",
  org_nr: "investorId",
  address: "address",
  address2: "address2",
  postal: "postalCode",
  postalCode: "postalCode",
  city: "city",
  country: "country",
  email: "email",
  activity: "activity",
  num_shares: "shares",
  shares: "shares",
  opening_shares: "openingShares",
};

const TRANSFER_KEYS = new Set<string>(TRANSFER_COLUMNS.map((c) => c.key));

/** Bump this when aurora-equity.ts is replaced from a newer aksjebok tab so live Neon rows refresh. */
const AKSJEBOK_VERSION = "2026-12-09";

function metaFor(registerId: string): RegisterMeta {
  const info = getRegisterInfo(registerId);
  if (!info || registerId === AURORA_REGISTER_ID) return auroraEquity;
  return { name: info.name, orgNr: info.orgNr, asOf: info.asOf, shareClass: info.shareClass };
}

function requireRegister(registerId: string) {
  if (!getRegisterInfo(registerId)) throw new Error(`Unknown register "${registerId}".`);
}

function parseTransfers(raw: unknown): Shareholder["transfers"] {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Shareholder["transfers"];
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw || "{}");
    } catch {
      return {};
    }
  }
  return {};
}

function rowToHolder(row: HolderRow): Shareholder {
  return {
    id: row.id,
    rank: row.rank,
    kind: row.kind as ShareholderKind,
    name: row.name,
    firstName: row.first_name,
    displayName: row.display_name,
    investorId: row.investor_id,
    orgNr: row.org_nr,
    contact: row.contact,
    address: row.address,
    address2: row.address2,
    postalCode: row.postal_code,
    city: row.city,
    country: row.country,
    email: row.email,
    activity: Boolean(row.activity),
    shares: row.shares,
    openingShares: row.opening_shares,
    stakeText: row.stake_text,
    pct: row.pct,
    cumPct: row.cum_pct,
    transfers: parseTransfers(row.transfers_json),
  };
}

function rowToEvent(row: EventRow): RegisterEvent {
  return {
    id: row.id,
    at: row.at,
    actor: row.actor,
    source: row.source as RegisterEvent["source"],
    kind: row.kind as RegisterEvent["kind"],
    holderId: row.holder_id,
    holderName: row.holder_name,
    shares: row.shares,
    field: row.field,
    beforeValue: row.before_value,
    afterValue: row.after_value,
    counterpartyId: row.counterparty_id,
    counterpartyName: row.counterparty_name,
    groupId: row.group_id,
    note: row.note,
    auditHash: row.audit_hash,
  };
}

async function insertHolder(db: Db, registerId: string, holder: Shareholder, now: string) {
  await db.query(
    `INSERT INTO shareholders (
      register_id, id, rank, kind, name, first_name, display_name, investor_id, org_nr, contact,
      address, address2, postal_code, city, country, email, activity, shares, opening_shares,
      stake_text, pct, cum_pct, transfers_json, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23::jsonb, $24, $24
    )
    ON CONFLICT (register_id, id) DO UPDATE SET
      rank = EXCLUDED.rank,
      kind = EXCLUDED.kind,
      name = EXCLUDED.name,
      first_name = EXCLUDED.first_name,
      display_name = EXCLUDED.display_name,
      investor_id = EXCLUDED.investor_id,
      org_nr = EXCLUDED.org_nr,
      contact = EXCLUDED.contact,
      address = EXCLUDED.address,
      address2 = EXCLUDED.address2,
      postal_code = EXCLUDED.postal_code,
      city = EXCLUDED.city,
      country = EXCLUDED.country,
      email = EXCLUDED.email,
      activity = EXCLUDED.activity,
      shares = EXCLUDED.shares,
      opening_shares = EXCLUDED.opening_shares,
      stake_text = EXCLUDED.stake_text,
      pct = EXCLUDED.pct,
      cum_pct = EXCLUDED.cum_pct,
      transfers_json = EXCLUDED.transfers_json,
      updated_at = EXCLUDED.updated_at`,
    [
      registerId,
      holder.id,
      holder.rank,
      holder.kind,
      holder.name,
      holder.firstName,
      holder.displayName,
      holder.investorId,
      holder.orgNr,
      holder.contact,
      holder.address,
      holder.address2,
      holder.postalCode,
      holder.city,
      holder.country,
      holder.email,
      holder.activity === true,
      holder.shares,
      holder.openingShares,
      holder.stakeText,
      holder.pct,
      holder.cumPct,
      JSON.stringify(holder.transfers ?? {}),
      now,
    ]
  );
}

async function insertEvent(db: Db, registerId: string, event: RegisterEvent) {
  await db.query(
    `INSERT INTO register_events (
      register_id, id, at, actor, source, kind, holder_id, holder_name, shares, field, before_value,
      after_value, counterparty_id, counterparty_name, group_id, note, audit_hash
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
    [
      registerId,
      event.id,
      event.at,
      event.actor,
      event.source,
      event.kind,
      event.holderId,
      event.holderName,
      event.shares,
      event.field,
      event.beforeValue,
      event.afterValue,
      event.counterpartyId,
      event.counterpartyName,
      event.groupId,
      event.note,
      event.auditHash,
    ]
  );
}

async function persistRegister(
  db: Db,
  registerId: string,
  register: AuroraEquityRegister,
  actor: string,
  now: string
) {
  for (const holder of register.shareholders) {
    await insertHolder(db, registerId, holder, now);
  }
  const keep = register.shareholders.map((h) => h.id);
  if (keep.length === 0) {
    await db.query("DELETE FROM shareholders WHERE register_id = $1", [registerId]);
  } else {
    await db.query("DELETE FROM shareholders WHERE register_id = $1 AND NOT (id = ANY($2::text[]))", [registerId, keep]);
  }
  await db.query(
    `INSERT INTO register_meta (
      register_id, name, org_nr, as_of, share_class, shares_outstanding, holders, companies, persons,
      company_shares_pct, largest_id, largest_name, largest_pct, top10_pct, countries,
      domestic_pct, registered, updated_at, updated_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
    ON CONFLICT (register_id) DO UPDATE SET
      name = EXCLUDED.name,
      org_nr = EXCLUDED.org_nr,
      as_of = EXCLUDED.as_of,
      share_class = EXCLUDED.share_class,
      shares_outstanding = EXCLUDED.shares_outstanding,
      holders = EXCLUDED.holders,
      companies = EXCLUDED.companies,
      persons = EXCLUDED.persons,
      company_shares_pct = EXCLUDED.company_shares_pct,
      largest_id = EXCLUDED.largest_id,
      largest_name = EXCLUDED.largest_name,
      largest_pct = EXCLUDED.largest_pct,
      top10_pct = EXCLUDED.top10_pct,
      countries = EXCLUDED.countries,
      domestic_pct = EXCLUDED.domestic_pct,
      registered = EXCLUDED.registered,
      updated_at = EXCLUDED.updated_at,
      updated_by = EXCLUDED.updated_by`,
    [
      registerId,
      register.name,
      register.orgNr,
      register.asOf,
      register.shareClass,
      register.sharesOutstanding,
      register.summary.holders,
      register.summary.companies,
      register.summary.persons,
      register.summary.companySharesPct,
      register.summary.largest.id,
      register.summary.largest.name,
      register.summary.largest.pct,
      register.summary.top10Pct,
      register.summary.countries,
      register.summary.domesticPct,
      register.summary.registered,
      now,
      actor,
    ]
  );
}

async function loadHolders(db: Db, registerId: string): Promise<Shareholder[]> {
  const rows = await query<HolderRow>(
    db,
    "SELECT * FROM shareholders WHERE register_id = $1 ORDER BY rank ASC",
    [registerId]
  );
  return rows.map(rowToHolder);
}

type Snapshot = { register: AuroraEquityRegister; events: RegisterEvent[] };
const memory = globalThis as { __registerCache?: Map<string, Snapshot> };

function cache() {
  return (memory.__registerCache ??= new Map());
}

export function invalidateRegisterCache(registerId: string) {
  cache().delete(registerId);
}

async function snapshotFromDb(registerId: string): Promise<Snapshot> {
  try {
    await ensureSchema();
  } catch (error) {
    throw new Error(
      `Postgres schema failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  const db = getPool();
  await ensureSeeded(db, registerId);
  const fallback = metaFor(registerId);
  const meta = await queryOne<{ name: string; org_nr: string; as_of: string; share_class: string }>(
    db,
    "SELECT name, org_nr, as_of, share_class FROM register_meta WHERE register_id = $1",
    [registerId]
  );
  const register = composeRegister(await loadHolders(db, registerId), {
    name: meta?.name ?? fallback.name,
    orgNr: meta?.org_nr ?? fallback.orgNr,
    asOf: meta?.as_of ?? fallback.asOf,
    shareClass: meta?.share_class ?? fallback.shareClass,
  });
  const events = (
    await query<EventRow>(db, "SELECT * FROM register_events WHERE register_id = $1 ORDER BY at ASC", [registerId])
  ).map(rowToEvent);
  const snapshot = { register, events };
  cache().set(registerId, snapshot);
  return snapshot;
}

export async function loadEvents(registerId: string = AURORA_REGISTER_ID): Promise<RegisterEvent[]> {
  return (cache().get(registerId) ?? (await snapshotFromDb(registerId))).events;
}

export async function loadRegister(registerId: string = AURORA_REGISTER_ID): Promise<AuroraEquityRegister> {
  return (cache().get(registerId) ?? (await snapshotFromDb(registerId))).register;
}

async function applyTestEmails(db: Db, registerId: string) {
  if (registerId !== AURORA_REGISTER_ID) return;
  const emails = testInboxList();
  if (!emails.length) return;
  const signature = emails.join(",");
  const current = await queryOne<{ value: string }>(
    db,
    "SELECT value FROM app_flags WHERE register_id = $1 AND key = 'test_emails'",
    [registerId]
  );
  if (current?.value === signature) return;

  const rows = await query<{ id: string }>(
    db,
    "SELECT id FROM shareholders WHERE register_id = $1 ORDER BY rank ASC",
    [registerId]
  );
  for (let i = 0; i < rows.length; i++) {
    await db.query("UPDATE shareholders SET email = $1 WHERE register_id = $2 AND id = $3", [
      emails[i % emails.length],
      registerId,
      rows[i].id,
    ]);
  }
  await db.query(
    `INSERT INTO app_flags (register_id, key, value) VALUES ($1, 'test_emails', $2)
     ON CONFLICT (register_id, key) DO UPDATE SET value = EXCLUDED.value`,
    [registerId, signature]
  );
  cache().delete(registerId);
}

/** One-shot: Activity Yes on the Gmail test inbox so forum mail can be verified. */
async function applyMailTestActivity(db: Db, registerId: string) {
  if (registerId !== AURORA_REGISTER_ID) return;
  const email = "mthirumalai2905@gmail.com";
  const flag = "mail_test_activity";
  const current = await queryOne<{ value: string }>(
    db,
    "SELECT value FROM app_flags WHERE register_id = $1 AND key = $2",
    [registerId, flag]
  );
  if (current?.value === email) return;

  await db.query(
    `UPDATE shareholders SET activity = TRUE, updated_at = $3
     WHERE register_id = $1 AND lower(email) = $2`,
    [registerId, email, new Date().toISOString()]
  );
  await db.query(
    `INSERT INTO app_flags (register_id, key, value) VALUES ($1, $2, $3)
     ON CONFLICT (register_id, key) DO UPDATE SET value = EXCLUDED.value`,
    [registerId, flag, email]
  );
  cache().delete(registerId);
}

async function markAksjebokVersion(db: Db, registerId: string) {
  await db.query(
    `INSERT INTO app_flags (register_id, key, value) VALUES ($1, 'aksjebok_version', $2)
     ON CONFLICT (register_id, key) DO UPDATE SET value = EXCLUDED.value`,
    [registerId, AKSJEBOK_VERSION]
  );
}

/** Replace the live Aurora book when aurora-equity.ts is newer than the last imported sheet. */
async function applyLatestAksjebok(registerId: string) {
  if (registerId !== AURORA_REGISTER_ID) return;
  const current = await queryOne<{ value: string }>(
    getPool(),
    "SELECT value FROM app_flags WHERE register_id = $1 AND key = 'aksjebok_version'",
    [registerId]
  );
  if (current?.value === AKSJEBOK_VERSION) return;

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await lockRegister(client, registerId);
    const again = await queryOne<{ value: string }>(
      client,
      "SELECT value FROM app_flags WHERE register_id = $1 AND key = 'aksjebok_version'",
      [registerId]
    );
    if (again?.value === AKSJEBOK_VERSION) {
      await client.query("ROLLBACK");
      return;
    }

    const now = new Date().toISOString();
    const seeded = composeRegister(auroraEquity.shareholders, auroraEquity);
    await persistRegister(client, registerId, seeded, "system", now);
    await client.query(
      `DELETE FROM trade_listings
       WHERE register_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM shareholders s
           WHERE s.register_id = trade_listings.register_id AND s.id = trade_listings.holder_id
         )`,
      [registerId]
    );
    // Real sheet emails just landed — drop overlays so applyTestEmails / activity run again.
    await client.query(
      `DELETE FROM app_flags WHERE register_id = $1 AND key = ANY($2::text[])`,
      [registerId, ["test_emails", "mail_test_activity"]]
    );
    await markAksjebokVersion(client, registerId);
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw error;
  } finally {
    client.release();
  }
  cache().delete(registerId);
}

async function ensureSeeded(db: Db, registerId: string) {
  await seedIfEmpty(db, registerId);
  await applyLatestAksjebok(registerId);
  await applyTestEmails(db, registerId);
  await applyMailTestActivity(db, registerId);
}

async function seedIfEmpty(db: Db, registerId: string) {
  const countRow = await queryOne<{ n: number }>(
    db,
    "SELECT COUNT(*)::int AS n FROM shareholders WHERE register_id = $1",
    [registerId]
  );
  if ((countRow?.n ?? 0) > 0) return;
  if (registerId !== AURORA_REGISTER_ID) {
    const info = getRegisterInfo(registerId);
    if (!info) return;
    const now = new Date().toISOString();
    const empty = composeRegister([], {
      name: info.name,
      orgNr: info.orgNr,
      asOf: info.asOf,
      shareClass: info.shareClass,
    });
    await persistRegister(db, registerId, empty, "system", now);
    return;
  }

  const now = new Date().toISOString();

  const seeded = composeRegister(auroraEquity.shareholders, auroraEquity);
  await persistRegister(db, registerId, seeded, "system", now);
  await markAksjebokVersion(db, registerId);

  const semantic =
    seeded.shareholders.find((h) => h.investorId === "894577002" || h.name.toUpperCase() === "SEMANTIC AS") ??
    seeded.shareholders[0];

  for (const col of TRANSFER_COLUMNS) {
    const buyers = seeded.shareholders.filter((h) => h.id !== semantic?.id && (h.transfers[col.key] ?? 0) > 0);
    for (const buyer of buyers) {
      const shares = buyer.transfers[col.key] ?? 0;
      if (!shares) continue;
      const groupId = `seed-${col.key}-${buyer.id}`;
      await insertEvent(
        db,
        registerId,
        stampEvent({
          actor: "paal@synx.tools",
          source: "seed",
          kind: "debit",
          holderId: semantic.id,
          holderName: semantic.displayName,
          shares,
          field: col.key,
          beforeValue: String(semantic.openingShares ?? SHARES_OUTSTANDING),
          afterValue: String(semantic.shares),
          counterpartyId: buyer.id,
          counterpartyName: buyer.displayName,
          groupId,
          note: `Historical batch ${col.group} · ${col.title}`,
        })
      );
      await insertEvent(
        db,
        registerId,
        stampEvent({
          actor: "paal@synx.tools",
          source: "seed",
          kind: "credit",
          holderId: buyer.id,
          holderName: buyer.displayName,
          shares,
          field: col.key,
          beforeValue: String(buyer.openingShares ?? 0),
          afterValue: String(buyer.shares),
          counterpartyId: semantic.id,
          counterpartyName: semantic.displayName,
          groupId,
          note: `Historical batch ${col.group} · ${col.title}`,
        })
      );
    }
  }
}

function newHolderId(name: string) {
  const slug = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `${slug || "holder"}-${Date.now()}`;
}

function asText(value: unknown) {
  return value == null ? "" : String(value);
}

function parseYesNo(value: unknown): boolean | null {
  const s = asText(value).trim().toLowerCase();
  if (["yes", "y", "true", "1"].includes(s)) return true;
  if (["no", "n", "false", "0", "off"].includes(s)) return false;
  return null;
}

export type RegisterWriteResult =
  | { ok: true; register: AuroraEquityRegister; events: RegisterEvent[] }
  | { ok: false; error: string };

async function assertConservation(db: Db, registerId: string, register: AuroraEquityRegister) {
  const row = await queryOne<{ held: string; outstanding: string }>(
    db,
    `SELECT COALESCE(SUM(s.shares), 0)::text AS held, m.shares_outstanding::text AS outstanding
     FROM register_meta m
     LEFT JOIN shareholders s ON s.register_id = m.register_id
     WHERE m.register_id = $1
     GROUP BY m.shares_outstanding`,
    [registerId]
  );
  const held = Number(row?.held ?? NaN);
  const outstanding = Number(row?.outstanding ?? NaN);
  if (!Number.isFinite(held) || held !== outstanding || held !== register.sharesOutstanding) {
    throw new Error(
      `Share conservation failed for ${registerId}: held ${held}, meta ${outstanding}, composed ${register.sharesOutstanding}.`
    );
  }
}

/** Apply a register mutation on an open transaction (caller owns BEGIN/COMMIT). */
export async function applyRegisterWriteOn(
  db: PoolClient,
  registerId: string,
  actor: string,
  body: Record<string, unknown>
): Promise<RegisterWriteResult> {
  requireRegister(registerId);
  await lockRegister(db, registerId);
  const meta = metaFor(registerId);
  const source = (typeof body.source === "string" ? body.source : "grid") as RegisterEventSource;
  const action = typeof body.action === "string" ? body.action : "";
  await ensureSeeded(db, registerId);
  let result: RegisterWriteResult;
  if (action === "cell-update") result = await writeCell(meta, db, registerId, actor, source, body);
  else if (action === "add-shareholder") result = await writeAdd(meta, db, registerId, actor, source, body);
  else if (action === "transfer-shares") result = await writeTransfer(meta, db, registerId, actor, source, body);
  else if (action === "revert") result = await writeRevert(meta, db, registerId, actor, body);
  else result = { ok: false, error: "Unsupported register action." };
  if (result.ok) await assertConservation(db, registerId, result.register);
  return result;
}

export async function applyRegisterWrite(
  registerId: string,
  actor: string,
  body: Record<string, unknown>
): Promise<RegisterWriteResult> {
  try {
    requireRegister(registerId);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Unknown register." };
  }

  await ensureSchema();
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const result = await applyRegisterWriteOn(client, registerId, actor, body);
    if (!result.ok) {
      await client.query("ROLLBACK");
      return result;
    }
    await client.query("COMMIT");
    cache().delete(registerId);
    return { ok: true, register: await loadRegister(registerId), events: await loadEvents(registerId) };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    return { ok: false, error: error instanceof Error ? error.message : "Register write failed." };
  } finally {
    client.release();
  }
}

async function writeCell(
  meta: RegisterMeta,
  db: PoolClient,
  registerId: string,
  actor: string,
  source: RegisterEventSource,
  body: Record<string, unknown>
): Promise<RegisterWriteResult> {
  const id = asText(body.id);
  const columnKey = asText(body.columnKey);
  const rawValue = body.value;
  const holders = await loadHolders(db, registerId);
  const current = holders.find((h) => h.id === id);
  if (!current) return { ok: false, error: "Shareholder not found." };

  const next = { ...current, transfers: { ...current.transfers } };
  const now = new Date().toISOString();
  const events: RegisterEvent[] = [];

  if (TRANSFER_KEYS.has(columnKey)) {
    const key = columnKey as TransferKey;
    const trimmed = asText(rawValue).trim();
    const before = next.transfers[key] ?? 0;
    if (!trimmed) delete next.transfers[key];
    else {
      const parsed = Number(String(rawValue).replace(/[^0-9.-]/g, ""));
      if (!Number.isFinite(parsed)) return { ok: false, error: "Invalid batch transfer amount." };
      next.transfers[key] = Math.round(parsed);
    }
    const after = next.transfers[key] ?? 0;
    const delta = after - before;
    if (delta !== 0) {
      events.push(
        stampEvent({
          actor,
          source,
          kind: delta > 0 ? "credit" : "debit",
          holderId: next.id,
          holderName: next.displayName,
          shares: Math.abs(delta),
          field: key,
          beforeValue: String(before),
          afterValue: String(after),
          counterpartyId: null,
          counterpartyName: "Batch column",
          groupId: `grid-${key}-${next.id}-${Date.now()}`,
          note: `Batch column ${key} edited`,
        })
      );
    }
  } else {
    const field = FIELD_ALIASES[columnKey];
    if (!field) return { ok: false, error: `Unsupported field "${columnKey}".` };

    if (field === "shares") {
      const parsed = Number(String(rawValue).replace(/[^0-9.-]/g, ""));
      if (!Number.isFinite(parsed) || parsed < 0) return { ok: false, error: "Share count must be a non-negative number." };
      const after = Math.round(parsed);
      const delta = after - next.shares;
      events.push(
        stampEvent({
          actor,
          source,
          kind: delta >= 0 ? "credit" : "debit",
          holderId: next.id,
          holderName: next.displayName,
          shares: Math.abs(delta),
          field: "shares",
          beforeValue: String(next.shares),
          afterValue: String(after),
          counterpartyId: "share-capital",
          counterpartyName: "Share capital adjustment",
          groupId: `adj-${next.id}-${Date.now()}`,
          note: "Direct share balance edit",
        })
      );
      next.shares = after;
    } else if (field === "activity") {
      const after = parseYesNo(rawValue);
      if (after == null) return { ok: false, error: "Activity must be Yes or No." };
      const before = current.activity ? "Yes" : "No";
      next.activity = after;
      events.push(
        stampEvent({
          actor,
          source,
          kind: "field_update",
          holderId: next.id,
          holderName: next.displayName,
          shares: null,
          field: "activity",
          beforeValue: before,
          afterValue: after ? "Yes" : "No",
          counterpartyId: null,
          counterpartyName: null,
          groupId: null,
          note: "Activity updated",
        })
      );
    } else if (field === "openingShares") {
      const trimmed = asText(rawValue).trim();
      const before = next.openingShares;
      if (!trimmed) next.openingShares = null;
      else {
        const parsed = Number(trimmed.replace(/[^0-9.-]/g, ""));
        if (!Number.isFinite(parsed)) return { ok: false, error: "Invalid opening share count." };
        next.openingShares = Math.round(parsed);
      }
      events.push(
        stampEvent({
          actor,
          source,
          kind: "field_update",
          holderId: next.id,
          holderName: next.displayName,
          shares: next.openingShares,
          field: "openingShares",
          beforeValue: before == null ? "" : String(before),
          afterValue: next.openingShares == null ? "" : String(next.openingShares),
          counterpartyId: null,
          counterpartyName: null,
          groupId: null,
          note: "Opening balance updated",
        })
      );
    } else {
      const before = asText(next[field]);
      const after = asText(rawValue).trim();
      if (field === "name") next.name = after || next.name;
      else if (field === "firstName") next.firstName = after;
      else if (field === "investorId") next.investorId = after;
      else if (field === "address") next.address = after;
      else if (field === "address2") next.address2 = after;
      else if (field === "postalCode") next.postalCode = after;
      else if (field === "city") next.city = after;
      else if (field === "country") next.country = after;
      else if (field === "email") next.email = after;
      next.kind = inferHolderKind(next.name, next.investorId);
      next.displayName = displayHolderName(next.name, next.firstName, next.kind);
      events.push(
        stampEvent({
          actor,
          source,
          kind: "field_update",
          holderId: next.id,
          holderName: next.displayName,
          shares: null,
          field,
          beforeValue: before,
          afterValue: after,
          counterpartyId: null,
          counterpartyName: null,
          groupId: null,
          note: `${field} updated`,
        })
      );
    }
  }

  const register = composeRegister(
    holders.map((h) => (h.id === next.id ? next : h)),
    meta
  );
  await persistRegister(db, registerId, register, actor, now);
  for (const event of events) await insertEvent(db, registerId, event);
  return { ok: true, register, events: [] };
}

function parseIncomingHolder(
  body: Record<string, unknown>
): Omit<Shareholder, "rank" | "pct" | "cumPct" | "stakeText"> | { error: string } {
  const raw = (body.holder && typeof body.holder === "object" ? body.holder : body) as Record<string, unknown>;
  const name = asText(raw.name).trim();
  const shares = Math.round(Number(String(raw.shares ?? "").replace(/[^0-9.-]/g, "")));
  if (!name) return { error: "Shareholder name is required." };
  if (!Number.isFinite(shares) || shares <= 0) return { error: "A positive share count is required." };
  const firstName = asText(raw.firstName).trim();
  const investorId = asText(raw.investorId).trim() || "—";
  const kind = inferHolderKind(name, investorId, raw.holderKind as ShareholderKind | undefined);
  const id = asText(raw.createdId || raw.id) || newHolderId(name);
  return {
    id,
    kind,
    name,
    firstName,
    displayName: displayHolderName(name, firstName, kind),
    investorId,
    orgNr: kind === "company" ? investorId : null,
    contact: kind === "company" && firstName ? firstName : null,
    address: asText(raw.address).trim(),
    address2: asText(raw.address2).trim(),
    postalCode: asText(raw.postalCode).trim(),
    city: asText(raw.city).trim() || "OSLO",
    country: asText(raw.country).trim() || "Norway",
    email: asText(raw.email).trim(),
    activity: parseYesNo(raw.activity) === true,
    shares,
    openingShares: shares,
    transfers: {},
  };
}

async function writeAdd(
  meta: RegisterMeta,
  db: PoolClient,
  registerId: string,
  actor: string,
  source: RegisterEventSource,
  body: Record<string, unknown>
): Promise<RegisterWriteResult> {
  const parsed = parseIncomingHolder(body);
  if ("error" in parsed) return { ok: false, error: parsed.error };
  const fromId = asText(body.fromId);
  if (!fromId) {
    return {
      ok: false,
      error: "Pick whose shares to deduct. Total share capital stays fixed — new holders receive a transfer, not new shares.",
    };
  }
  return writeTransfer(meta, db, registerId, actor, source, {
    shares: parsed.shares,
    fromId,
    toName: parsed.name,
    toEmail: parsed.email,
    toFirstName: parsed.firstName,
    toInvestorId: parsed.investorId,
    toAddress: parsed.address,
    toCity: parsed.city,
    toCountry: parsed.country,
    toPostalCode: parsed.postalCode,
    toActivity: parsed.activity,
  });
}

async function writeTransfer(
  meta: RegisterMeta,
  db: PoolClient,
  registerId: string,
  actor: string,
  source: RegisterEventSource,
  body: Record<string, unknown>
): Promise<RegisterWriteResult> {
  const shares = Math.round(Number(body.shares));
  const fromId = asText(body.fromId);
  const toId = body.toId ? asText(body.toId) : "";
  const toName = asText(body.toName).trim();
  const toEmail = asText(body.toEmail).trim();
  const toEmailKey = toEmail.toLowerCase();
  if (!Number.isInteger(shares) || shares <= 0) return { ok: false, error: "Share transfer amount must be a positive integer." };

  await db.query("SELECT id FROM shareholders WHERE register_id = $1 AND id = ANY($2::text[]) FOR UPDATE", [
    registerId,
    [fromId, toId].filter(Boolean),
  ]);
  const holders = await loadHolders(db, registerId);
  const sender = holders.find((h) => h.id === fromId);
  if (!sender) return { ok: false, error: "Sender not found in the persisted register." };
  if (sender.shares < shares) return { ok: false, error: "Insufficient sender balance for this transfer." };

  let recipient: Shareholder | undefined;
  if (toEmailKey) {
    recipient =
      holders.find((h) => h.email.trim().toLowerCase() === toEmailKey && h.kind === "person") ??
      holders.find((h) => h.email.trim().toLowerCase() === toEmailKey);
  } else if (toId) {
    recipient = holders.find((h) => h.id === toId);
  } else if (toName) {
    recipient = holders.find((h) => h.displayName.toLowerCase() === toName.toLowerCase());
  }
  const created = !recipient;
  if (!recipient) {
    if (!toName) return { ok: false, error: "Recipient name is required for a new holder." };
    const firstName = asText(body.toFirstName).trim();
    const investorId = asText(body.toInvestorId).trim() || "—";
    const kind = inferHolderKind(toName, investorId);
    recipient = {
      id: newHolderId(toEmail || toName),
      rank: holders.length + 1,
      kind,
      name: toName,
      firstName,
      displayName: displayHolderName(toName, firstName, kind),
      investorId,
      orgNr: kind === "company" ? investorId : null,
      contact: kind === "company" && firstName ? firstName : null,
      address: asText(body.toAddress).trim(),
      address2: "",
      postalCode: asText(body.toPostalCode).trim(),
      city: asText(body.toCity).trim() || "OSLO",
      country: asText(body.toCountry).trim() || "Norway",
      email: toEmail,
      activity: parseYesNo(body.toActivity) === true,
      shares: 0,
      openingShares: 0,
      stakeText: "0.00%",
      pct: 0,
      cumPct: 0,
      transfers: {},
    };
  }
  if (recipient.id === sender.id) return { ok: false, error: "Sender and recipient cannot be the same shareholder." };

  const fromBefore = sender.shares;
  const fromAfter = fromBefore - shares;
  const toBefore = recipient.shares;
  const toAfter = toBefore + shares;
  if (fromBefore - shares !== fromAfter || toBefore + shares !== toAfter) {
    return { ok: false, error: "Transfer conservation check failed." };
  }

  const nextHolders = holders.map((h) => {
    if (h.id === sender.id) return { ...h, shares: fromAfter };
    if (h.id === recipient.id) return { ...h, shares: toAfter };
    return h;
  });
  if (created) nextHolders.push({ ...recipient, shares: toAfter });

  const now = new Date().toISOString();
  const register = composeRegister(nextHolders, meta);
  await persistRegister(db, registerId, register, actor, now);
  const groupId = `tx-${sender.id}-${recipient.id}-${Date.now()}`;
  if (created) {
    await insertEvent(
      db,
      registerId,
      stampEvent({
        actor,
        source,
        kind: "add",
        holderId: recipient.id,
        holderName: recipient.displayName,
        shares: toAfter,
        field: "shares",
        beforeValue: "0",
        afterValue: String(toAfter),
        counterpartyId: sender.id,
        counterpartyName: sender.displayName,
        groupId,
        note: `Created ${recipient.displayName} as transfer recipient`,
      })
    );
  }
  await insertEvent(
    db,
    registerId,
    stampEvent({
      actor,
      source,
      kind: "debit",
      holderId: sender.id,
      holderName: sender.displayName,
      shares,
      field: "shares",
      beforeValue: String(fromBefore),
      afterValue: String(fromAfter),
      counterpartyId: recipient.id,
      counterpartyName: recipient.displayName,
      groupId,
      note: `Debit ${shares} shares to ${recipient.displayName}`,
    })
  );
  await insertEvent(
    db,
    registerId,
    stampEvent({
      actor,
      source,
      kind: "credit",
      holderId: recipient.id,
      holderName: recipient.displayName,
      shares,
      field: "shares",
      beforeValue: String(toBefore),
      afterValue: String(toAfter),
      counterpartyId: sender.id,
      counterpartyName: sender.displayName,
      groupId,
      note: `Credit ${shares} shares from ${sender.displayName}`,
    })
  );
  return { ok: true, register, events: [] };
}

async function writeRevert(
  meta: RegisterMeta,
  db: PoolClient,
  registerId: string,
  actor: string,
  body: Record<string, unknown>
): Promise<RegisterWriteResult> {
  const target = (body.target && typeof body.target === "object" ? body.target : body) as Record<string, unknown>;
  const kind = asText(target.kind);
  const holders = await loadHolders(db, registerId);
  const now = new Date().toISOString();

  if (kind === "transfer") {
    const shares = Math.round(Number(target.shares));
    const fromId = asText(target.fromId);
    const toId = target.toId ? asText(target.toId) : "";
    const sender = holders.find((h) => h.id === fromId);
    const recipient = toId
      ? holders.find((h) => h.id === toId)
      : holders.find((h) => h.displayName === asText(target.toName));
    if (!sender || !recipient) return { ok: false, error: "Cannot revert — counterparties no longer exist." };
    if (recipient.shares < shares) return { ok: false, error: "Cannot revert — recipient no longer holds those shares." };
    const next = holders
      .map((h) => {
        if (h.id === sender.id) return { ...h, shares: h.shares + shares };
        if (h.id === recipient.id) return { ...h, shares: h.shares - shares };
        return h;
      })
      .filter((h) => !(asText(target.toId) === "" && h.id === recipient.id && h.shares === 0 && h.openingShares === 0));
    const register = composeRegister(next, meta);
    await persistRegister(db, registerId, register, actor, now);
    await insertEvent(
      db,
      registerId,
      stampEvent({
        actor,
        source: "revert",
        kind: "revert",
        holderId: sender.id,
        holderName: sender.displayName,
        shares,
        field: "shares",
        beforeValue: String(sender.shares),
        afterValue: String(sender.shares + shares),
        counterpartyId: recipient.id,
        counterpartyName: recipient.displayName,
        groupId: `rev-${Date.now()}`,
        note: `Reverted transfer of ${shares} shares`,
      })
    );
    return { ok: true, register, events: [] };
  }

  if (kind === "add_holder") {
    const id = asText(target.createdId || target.id);
    const register = composeRegister(
      holders.filter((h) => h.id !== id),
      meta
    );
    await persistRegister(db, registerId, register, actor, now);
    await insertEvent(
      db,
      registerId,
      stampEvent({
        actor,
        source: "revert",
        kind: "remove",
        holderId: id,
        holderName: asText(target.name),
        shares: Number(target.shares) || 0,
        field: "shares",
        beforeValue: asText(target.shares),
        afterValue: "0",
        counterpartyId: null,
        counterpartyName: null,
        groupId: `rev-${id}`,
        note: `Removed ${asText(target.name)} after revert`,
      })
    );
    return { ok: true, register, events: [] };
  }

  if (kind === "update_field") {
    return writeCell(meta, db, registerId, actor, "revert", {
      id: target.holderId,
      columnKey: target.field,
      value: target.beforeValue,
    });
  }

  return { ok: false, error: "Cannot revert this action." };
}
