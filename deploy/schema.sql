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
