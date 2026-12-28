-- DBOPT-13 (Reconstructed Phase R3F, 2026-12-28)
-- Additive migration: narrowly scoped least-privilege NOLOGIN NOINHERIT roles
-- for catalogue usage evidence reading, usage recording, and alert acknowledgment.
-- Preserves service_role compatibility; grants NO direct table access to custom roles,
-- anon, or authenticated.
--
-- IMPORTANT: Custom-role JWT issuance is NOT claimed production-ready and requires
-- separate Supabase Auth / authenticator verification before live use.
-- NOT applied to live Supabase in this recovery phase.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'catalogue_usage_reader') THEN
    CREATE ROLE catalogue_usage_reader NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'catalogue_usage_recorder') THEN
    CREATE ROLE catalogue_usage_recorder NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'catalogue_usage_alert_acker') THEN
    CREATE ROLE catalogue_usage_alert_acker NOLOGIN NOINHERIT;
  END IF;
END;
$$;

-- Minimum required schema usage and function-level EXECUTE grants only.
GRANT USAGE ON SCHEMA public TO catalogue_usage_reader, catalogue_usage_recorder, catalogue_usage_alert_acker;

-- Explicitly revoke any direct table access from custom least-privilege roles.
REVOKE ALL ON TABLE public.catalogue_usage_events, public.catalogue_usage_totals, public.catalogue_usage_endpoint_totals, public.catalogue_usage_alert_claims
  FROM catalogue_usage_reader, catalogue_usage_recorder, catalogue_usage_alert_acker;

-- Grant strictly scoped RPC execution per role.
REVOKE ALL ON FUNCTION public.get_catalogue_usage_evidence(text, bigint, bigint, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_catalogue_usage_evidence(text, bigint, bigint, integer) TO catalogue_usage_reader, service_role;

REVOKE ALL ON FUNCTION public.record_catalogue_usage(text, timestamptz, text, bigint, boolean, bigint, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_catalogue_usage(text, timestamptz, text, bigint, boolean, bigint, bigint) TO catalogue_usage_recorder, service_role;

REVOKE ALL ON FUNCTION public.ack_catalogue_usage_alert(text, smallint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ack_catalogue_usage_alert(text, smallint) TO catalogue_usage_alert_acker, service_role;

NOTIFY pgrst, 'reload schema';
