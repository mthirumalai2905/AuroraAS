import { Pool, type PoolClient, type QueryResultRow } from "pg";

export type Db = Pool | PoolClient;

const globalForPg = globalThis as { __auroraPg?: Pool; __auroraPgSchema?: Promise<void> };

export function databaseUrl() {
  // Prefer the direct Neon URL: schema DDL, advisory locks, and session GUCs
  // are unreliable on the pooled (PgBouncer) endpoint.
  const url = (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL)?.trim();
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Add Neon connection strings to .env.local (neon init)."
    );
  }
  return url;
}

function isRetryablePg(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? String((error as { code: string }).code) : "";
  return code === "40001" || code === "40P01" || code === "40003" || code === "57P01" || code === "ECONNRESET";
}

function createPool() {
  const pool = new Pool({
    connectionString: databaseUrl(),
    max: 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    allowExitOnIdle: true,
    options: "-c statement_timeout=15s -c lock_timeout=8s -c idle_in_transaction_session_timeout=30s -c application_name=aurora-as",
  });
  pool.on("error", () => {
    globalForPg.__auroraPg = undefined;
  });
  return pool;
}

export function getPool() {
  if (!globalForPg.__auroraPg) globalForPg.__auroraPg = createPool();
  return globalForPg.__auroraPg;
}

/** Serializes all writes for one shareholder book without blocking other registers. */
export async function lockRegister(db: Db, registerId: string) {
  await db.query("SELECT pg_advisory_xact_lock(17, hashtext($1::text))", [registerId]);
}

function splitSql(sql: string): string[] {
  const statements: string[] = [];
  let buf = "";
  let inDollar = false;
  for (let i = 0; i < sql.length; i++) {
    if (sql.startsWith("$$", i)) {
      inDollar = !inDollar;
      buf += "$$";
      i += 1;
      continue;
    }
    if (!inDollar && sql[i] === ";") {
      const stmt = buf.trim();
      if (stmt) statements.push(stmt);
      buf = "";
      continue;
    }
    buf += sql[i];
  }
  const tail = buf.trim();
  if (tail) statements.push(tail);
  return statements;
}

export async function query<T extends QueryResultRow>(
  db: Db,
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const result = await db.query<T>(text, params);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow>(
  db: Db,
  text: string,
  params: unknown[] = []
): Promise<T | undefined> {
  const rows = await query<T>(db, text, params);
  return rows[0];
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const value = await fn(client);
      await client.query("COMMIT");
      return value;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        /* ignore */
      }
      lastError = error;
      if (!isRetryablePg(error) || attempt === 2) throw error;
    } finally {
      client.release();
    }
  }
  throw lastError;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS register_meta (
  register_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  org_nr TEXT NOT NULL,
  as_of TEXT NOT NULL,
  share_class TEXT NOT NULL,
  shares_outstanding INTEGER NOT NULL,
  holders INTEGER NOT NULL,
  companies INTEGER NOT NULL,
  persons INTEGER NOT NULL,
  company_shares_pct DOUBLE PRECISION NOT NULL,
  largest_id TEXT,
  largest_name TEXT,
  largest_pct DOUBLE PRECISION,
  top10_pct DOUBLE PRECISION NOT NULL,
  countries INTEGER NOT NULL,
  domestic_pct DOUBLE PRECISION NOT NULL,
  registered INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shareholders (
  register_id TEXT NOT NULL,
  id TEXT NOT NULL,
  rank INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  first_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  investor_id TEXT NOT NULL,
  org_nr TEXT,
  contact TEXT,
  address TEXT NOT NULL,
  address2 TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  city TEXT NOT NULL,
  country TEXT NOT NULL,
  email TEXT NOT NULL,
  activity BOOLEAN NOT NULL DEFAULT FALSE,
  shares INTEGER NOT NULL,
  opening_shares INTEGER,
  stake_text TEXT NOT NULL,
  pct DOUBLE PRECISION NOT NULL,
  cum_pct DOUBLE PRECISION NOT NULL,
  transfers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (register_id, id)
);

CREATE INDEX IF NOT EXISTS shareholders_register_rank ON shareholders (register_id, rank);

CREATE TABLE IF NOT EXISTS register_events (
  register_id TEXT NOT NULL,
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  source TEXT NOT NULL,
  kind TEXT NOT NULL,
  holder_id TEXT NOT NULL,
  holder_name TEXT NOT NULL,
  shares INTEGER,
  field TEXT,
  before_value TEXT,
  after_value TEXT,
  counterparty_id TEXT,
  counterparty_name TEXT,
  group_id TEXT,
  note TEXT,
  audit_hash TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS register_events_register_at ON register_events (register_id, at);

CREATE TABLE IF NOT EXISTS app_flags (
  register_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (register_id, key)
);

CREATE TABLE IF NOT EXISTS forum_offers (
  register_id TEXT NOT NULL,
  id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  shares INTEGER NOT NULL,
  seller_email TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  seller_holder_id TEXT NOT NULL,
  seller_holder_name TEXT NOT NULL,
  seller_vote TEXT NOT NULL,
  buyer_email TEXT,
  buyer_name TEXT,
  buyer_holder_id TEXT,
  buyer_holder_name TEXT,
  buyer_vote TEXT NOT NULL,
  status TEXT NOT NULL,
  settled_at TEXT,
  settlement_group_id TEXT,
  PRIMARY KEY (register_id, id)
);

CREATE INDEX IF NOT EXISTS forum_offers_register ON forum_offers (register_id, created_at);

CREATE TABLE IF NOT EXISTS forum_messages (
  register_id TEXT NOT NULL,
  id TEXT NOT NULL,
  at TEXT NOT NULL,
  author_email TEXT NOT NULL,
  author_name TEXT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  offer_id TEXT,
  PRIMARY KEY (register_id, id)
);

CREATE INDEX IF NOT EXISTS forum_messages_register ON forum_messages (register_id, at);

-- Audit: the event log and forum messages are append-only. Postgres itself
-- rejects any UPDATE, DELETE or TRUNCATE, whatever the application does.
CREATE OR REPLACE FUNCTION audit_reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only for auditing: % is not allowed', TG_TABLE_NAME, TG_OP;
END $$;

DROP TRIGGER IF EXISTS register_events_append_only ON register_events;
CREATE TRIGGER register_events_append_only BEFORE UPDATE OR DELETE ON register_events
  FOR EACH ROW EXECUTE FUNCTION audit_reject_change();
DROP TRIGGER IF EXISTS register_events_no_truncate ON register_events;
CREATE TRIGGER register_events_no_truncate BEFORE TRUNCATE ON register_events
  FOR EACH STATEMENT EXECUTE FUNCTION audit_reject_change();

DROP TRIGGER IF EXISTS forum_messages_append_only ON forum_messages;
CREATE TRIGGER forum_messages_append_only BEFORE UPDATE OR DELETE ON forum_messages
  FOR EACH ROW EXECUTE FUNCTION audit_reject_change();
DROP TRIGGER IF EXISTS forum_messages_no_truncate ON forum_messages;
CREATE TRIGGER forum_messages_no_truncate BEFORE TRUNCATE ON forum_messages
  FOR EACH STATEMENT EXECUTE FUNCTION audit_reject_change();

-- Audit: every version of every forum offer, and every change to a
-- shareholder row, is kept in an append-only history table.
CREATE TABLE IF NOT EXISTS forum_offers_history (
  history_id BIGSERIAL PRIMARY KEY,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  op TEXT NOT NULL,
  register_id TEXT NOT NULL,
  offer_id TEXT NOT NULL,
  row_data JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS forum_offers_history_offer ON forum_offers_history (register_id, offer_id, recorded_at);

CREATE TABLE IF NOT EXISTS shareholders_history (
  history_id BIGSERIAL PRIMARY KEY,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  op TEXT NOT NULL,
  register_id TEXT NOT NULL,
  holder_id TEXT NOT NULL,
  row_data JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS shareholders_history_holder ON shareholders_history (register_id, holder_id, recorded_at);

CREATE OR REPLACE FUNCTION audit_forum_offers() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r forum_offers;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  INSERT INTO forum_offers_history (op, register_id, offer_id, row_data)
  VALUES (TG_OP, r.register_id, r.id, to_jsonb(r));
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS forum_offers_audit ON forum_offers;
CREATE TRIGGER forum_offers_audit AFTER INSERT OR UPDATE OR DELETE ON forum_offers
  FOR EACH ROW EXECUTE FUNCTION audit_forum_offers();

CREATE OR REPLACE FUNCTION audit_shareholders() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r shareholders;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  INSERT INTO shareholders_history (op, register_id, holder_id, row_data)
  VALUES (TG_OP, r.register_id, r.id, to_jsonb(r));
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS shareholders_audit ON shareholders;
CREATE TRIGGER shareholders_audit AFTER INSERT OR UPDATE OR DELETE ON shareholders
  FOR EACH ROW EXECUTE FUNCTION audit_shareholders();

DROP TRIGGER IF EXISTS forum_offers_history_append_only ON forum_offers_history;
CREATE TRIGGER forum_offers_history_append_only BEFORE UPDATE OR DELETE ON forum_offers_history
  FOR EACH ROW EXECUTE FUNCTION audit_reject_change();
DROP TRIGGER IF EXISTS shareholders_history_append_only ON shareholders_history;
CREATE TRIGGER shareholders_history_append_only BEFORE UPDATE OR DELETE ON shareholders_history
  FOR EACH ROW EXECUTE FUNCTION audit_reject_change();
`;

const INTEGRITY = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$ BEGIN
  ALTER TABLE shareholders ADD CONSTRAINT shareholders_shares_nonneg CHECK (shares >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE shareholders ADD CONSTRAINT shareholders_opening_nonneg CHECK (opening_shares IS NULL OR opening_shares >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE register_meta ADD CONSTRAINT register_meta_outstanding_nonneg CHECK (shares_outstanding >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE forum_offers ADD CONSTRAINT forum_offers_shares_pos CHECK (shares > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE forum_offers ADD CONSTRAINT forum_offers_status_ck
    CHECK (status IN ('open','matched','settled','declined','cancelled'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE forum_offers ADD CONSTRAINT forum_offers_seller_vote_ck
    CHECK (seller_vote IN ('pending','yes','no'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE forum_offers ADD CONSTRAINT forum_offers_buyer_vote_ck
    CHECK (buyer_vote IN ('pending','yes','no'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS forum_offers_open_idx
  ON forum_offers (register_id, status) WHERE status IN ('open','matched');
CREATE INDEX IF NOT EXISTS shareholders_email_idx ON shareholders (register_id, email);
CREATE INDEX IF NOT EXISTS register_events_group_idx ON register_events (register_id, group_id);

ALTER TABLE shareholders ADD COLUMN IF NOT EXISTS activity BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS trade_listings (
  register_id TEXT NOT NULL,
  id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  holder_id TEXT NOT NULL,
  holder_name TEXT NOT NULL,
  author_email TEXT NOT NULL,
  author_name TEXT NOT NULL,
  side TEXT NOT NULL,
  shares INTEGER NOT NULL,
  note TEXT NOT NULL,
  active BOOLEAN NOT NULL,
  forum_message_id TEXT,
  PRIMARY KEY (register_id, id)
);
CREATE INDEX IF NOT EXISTS trade_listings_register ON trade_listings (register_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS trade_listings_holder ON trade_listings (register_id, holder_id);

CREATE TABLE IF NOT EXISTS trade_threads (
  register_id TEXT NOT NULL,
  id TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  poster_email TEXT NOT NULL,
  counterparty_email TEXT NOT NULL,
  counterparty_name TEXT NOT NULL,
  counterparty_holder_id TEXT,
  status TEXT NOT NULL,
  PRIMARY KEY (register_id, id)
);
CREATE INDEX IF NOT EXISTS trade_threads_listing ON trade_threads (register_id, listing_id);
CREATE UNIQUE INDEX IF NOT EXISTS trade_threads_parties
  ON trade_threads (register_id, listing_id, counterparty_email);

CREATE TABLE IF NOT EXISTS trade_thread_messages (
  register_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  id TEXT NOT NULL,
  at TEXT NOT NULL,
  author_email TEXT NOT NULL,
  author_name TEXT NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (register_id, id)
);
CREATE INDEX IF NOT EXISTS trade_thread_messages_thread ON trade_thread_messages (register_id, thread_id, at);

ALTER TABLE trade_listings ADD COLUMN IF NOT EXISTS price TEXT NOT NULL DEFAULT '';
ALTER TABLE trade_threads ADD COLUMN IF NOT EXISTS poster_name TEXT NOT NULL DEFAULT '';

DO $$ BEGIN
  ALTER TABLE trade_listings ADD CONSTRAINT trade_listings_side_ck CHECK (side IN ('sell','buy'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE trade_listings ADD CONSTRAINT trade_listings_shares_pos CHECK (shares > 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE trade_threads ADD CONSTRAINT trade_threads_status_ck CHECK (status IN ('open','closed'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS forum_channels (
  register_id TEXT NOT NULL,
  id TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  created_by_email TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  PRIMARY KEY (register_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS forum_channels_slug ON forum_channels (register_id, slug);

CREATE TABLE IF NOT EXISTS forum_posts (
  register_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  id TEXT NOT NULL,
  parent_id TEXT,
  at TEXT NOT NULL,
  author_email TEXT NOT NULL,
  author_name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  PRIMARY KEY (register_id, id)
);
CREATE INDEX IF NOT EXISTS forum_posts_channel ON forum_posts (register_id, channel_id, at DESC);
CREATE INDEX IF NOT EXISTS forum_posts_parent ON forum_posts (register_id, parent_id, at ASC);
`;

export function ensureSchema() {
  if (!globalForPg.__auroraPgSchema) {
    globalForPg.__auroraPgSchema = (async () => {
      const db = getPool();
      for (const statement of [...splitSql(SCHEMA), ...splitSql(INTEGRITY)]) {
        await db.query(statement);
      }
    })().catch((error) => {
      globalForPg.__auroraPgSchema = undefined;
      throw error;
    });
  }
  return globalForPg.__auroraPgSchema;
}
