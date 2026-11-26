-- Privileges of the application role (skinbarrier_app). Default privileges (db/init/01-roles.sh)
-- give it SELECT, INSERT, UPDATE, DELETE on new tables; this migration narrows that down.

-- Audit log: append only, enforced by privileges and by a trigger (defence in depth).
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM skinbarrier_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
--> statement-breakpoint

-- Consent evidence: never deleted by the app; only consent B (given later) and the withdrawal can change.
REVOKE UPDATE, DELETE, TRUNCATE ON consent_records FROM skinbarrier_app;
--> statement-breakpoint
GRANT UPDATE (consent_b, b_given_at, withdrawn_at) ON consent_records TO skinbarrier_app;
--> statement-breakpoint

-- Consent texts are written by the seed (migrator role); the app reads them.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON consent_versions FROM skinbarrier_app;
--> statement-breakpoint

-- AI usage is a cost ledger: insert and read only.
REVOKE UPDATE, DELETE, TRUNCATE ON ai_usage FROM skinbarrier_app;
--> statement-breakpoint

-- Results and analyses are written once; deletion happens through the consultation cascade.
REVOKE UPDATE ON photo_analyses FROM skinbarrier_app;
