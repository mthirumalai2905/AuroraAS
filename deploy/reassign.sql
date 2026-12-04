ALTER DATABASE aurora OWNER TO aurora;

ALTER TABLE register_meta OWNER TO aurora;
ALTER TABLE shareholders OWNER TO aurora;
ALTER TABLE register_events OWNER TO aurora;
ALTER TABLE app_flags OWNER TO aurora;
ALTER TABLE forum_offers OWNER TO aurora;
ALTER TABLE forum_messages OWNER TO aurora;
ALTER TABLE forum_offers_history OWNER TO aurora;
ALTER TABLE shareholders_history OWNER TO aurora;

ALTER SEQUENCE forum_offers_history_history_id_seq OWNER TO aurora;
ALTER SEQUENCE shareholders_history_history_id_seq OWNER TO aurora;

ALTER FUNCTION audit_reject_change() OWNER TO aurora;
ALTER FUNCTION audit_forum_offers() OWNER TO aurora;
ALTER FUNCTION audit_shareholders() OWNER TO aurora;

GRANT ALL ON SCHEMA public TO aurora;
GRANT ALL ON ALL TABLES IN SCHEMA public TO aurora;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO aurora;
