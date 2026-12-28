-- DBOPT-12 (Reconstructed Phase R3E, 2026-12-28)
-- Additive migration: allow digits 0-9 in catalogue usage action names (e.g. day1_manual).
-- Preserves exact signature, return type, SECURITY DEFINER, search_path, idempotency,
-- transactional accounting, and service_role-only execution boundary.
-- Does NOT modify historical rows or retroactively relabel 'other' events.
-- NOT applied to live Supabase in this recovery phase.

CREATE OR REPLACE FUNCTION public.record_catalogue_usage(
  p_request_id text,
  p_at timestamptz,
  p_action text,
  p_rows_read bigint,
  p_partial boolean,
  p_baseline bigint,
  p_cap bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id text;
  v_month text;
  v_rows bigint;
  v_incomplete boolean;
  v_day date;
  v_claim smallint;
  v_claims jsonb := '[]';
  v_top jsonb;
  v_prior public.catalogue_usage_events%ROWTYPE;
BEGIN
  IF p_request_id !~ '^[a-zA-Z0-9_-]{8,100}$'
     OR p_action !~ '^[a-z0-9_/-]{1,80}$'
     OR p_rows_read < 0
     OR p_baseline < 0
     OR p_cap <= 0
     OR p_at IS NULL THEN
    RAISE EXCEPTION 'INVALID_USAGE_EVENT';
  END IF;

  v_month := to_char(timezone('UTC', p_at), 'YYYY-MM');

  INSERT INTO catalogue_usage_events(request_id, month, action, rows_read, partial, at)
  VALUES(p_request_id, v_month, p_action, p_rows_read, p_partial, p_at)
  ON CONFLICT DO NOTHING
  RETURNING request_id INTO v_id;

  IF v_id IS NOT NULL THEN
    INSERT INTO catalogue_usage_totals(month, rows_read, incomplete)
    VALUES(v_month, p_rows_read, p_partial)
    ON CONFLICT(month) DO UPDATE
      SET rows_read = catalogue_usage_totals.rows_read + excluded.rows_read,
          incomplete = catalogue_usage_totals.incomplete OR excluded.incomplete,
          updated_at = now();

    INSERT INTO catalogue_usage_endpoint_totals(month, action, rows_read)
    VALUES(v_month, p_action, p_rows_read)
    ON CONFLICT(month, action) DO UPDATE
      SET rows_read = catalogue_usage_endpoint_totals.rows_read + excluded.rows_read;
  ELSE
    SELECT * INTO v_prior FROM catalogue_usage_events WHERE request_id = p_request_id;
    IF v_prior.month <> v_month
       OR v_prior.action <> p_action
       OR v_prior.rows_read <> p_rows_read
       OR v_prior.partial <> p_partial THEN
      RAISE EXCEPTION 'USAGE_ID_CONFLICT';
    END IF;
  END IF;

  SELECT rows_read, incomplete, last_pruned_day
    INTO v_rows, v_incomplete, v_day
    FROM catalogue_usage_totals
   WHERE month = v_month
     FOR UPDATE;

  IF v_day IS DISTINCT FROM (now() AT TIME ZONE 'UTC')::date THEN
    DELETE FROM catalogue_usage_events
     WHERE month < to_char((now() AT TIME ZONE 'UTC') - interval '1 month', 'YYYY-MM');
    UPDATE catalogue_usage_totals
       SET last_pruned_day = (now() AT TIME ZONE 'UTC')::date
     WHERE month = v_month;
  END IF;

  IF v_incomplete THEN
    INSERT INTO catalogue_usage_alert_claims(month, threshold)
    VALUES(v_month, 0)
    ON CONFLICT DO NOTHING
    RETURNING threshold INTO v_claim;
    IF FOUND THEN
      v_claims := v_claims || jsonb_build_array(0);
    END IF;
  ELSE
    FOREACH v_claim IN ARRAY ARRAY[50, 80, 95]::smallint[] LOOP
      IF (v_rows + p_baseline) * 100 >= p_cap * v_claim THEN
        INSERT INTO catalogue_usage_alert_claims(month, threshold)
        VALUES(v_month, v_claim)
        ON CONFLICT DO NOTHING;
        IF FOUND THEN
          v_claims := v_claims || jsonb_build_array(v_claim);
        END IF;
      END IF;
    END LOOP;
  END IF;

  SELECT coalesce(
    jsonb_agg(jsonb_build_object('endpoint', q.action, 'rowsRead', q.rows_read)),
    '[]'
  )
    INTO v_top
    FROM (
      SELECT action, rows_read
        FROM catalogue_usage_endpoint_totals
       WHERE month = v_month
      UNION ALL
      SELECT 'before_ledger', p_baseline
       WHERE p_baseline > 0
       ORDER BY rows_read DESC
       LIMIT 3
    ) q;

  RETURN jsonb_build_object(
    'month', v_month,
    'rowsRead', v_rows + p_baseline,
    'cap', p_cap,
    'percentage', (v_rows + p_baseline) * 100.0 / p_cap,
    'topEndpoints', v_top,
    'incomplete', v_incomplete,
    'duplicate', v_id IS NULL,
    'claims', v_claims
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_catalogue_usage(text, timestamptz, text, bigint, boolean, bigint, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_catalogue_usage(text, timestamptz, text, bigint, boolean, bigint, bigint) TO service_role;

NOTIFY pgrst, 'reload schema';
