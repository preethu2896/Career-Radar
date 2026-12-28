-- DBOPT-13 (Reconstructed Phase R3F, 2026-12-28)
-- Additive migration: read-only consistent snapshot RPC for catalogue usage evidence.
-- STABLE, SECURITY DEFINER, explicit safe search_path, bounded inputs.
-- No public/anon/authenticated access; no historical ledger mutations.
-- NOT applied to live Supabase in this recovery phase.

CREATE OR REPLACE FUNCTION public.get_catalogue_usage_evidence(
  p_month text,
  p_baseline bigint,
  p_cap bigint,
  p_limit integer DEFAULT 20
) RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH validated AS (
    SELECT
      CASE
        WHEN p_month IS NULL OR p_month !~ '^\d{4}-\d{2}$' THEN NULL
        WHEN p_baseline IS NULL OR p_baseline < 0 THEN NULL
        WHEN p_cap IS NULL OR p_cap <= 0 THEN NULL
        WHEN p_limit IS NULL OR p_limit < 1 OR p_limit > 50 THEN NULL
        ELSE p_month
      END AS month
  ),
  totals AS (
    SELECT
      coalesce(t.rows_read, 0) AS recorded_rows_read,
      coalesce(t.incomplete, false) AS incomplete
    FROM validated v
    LEFT JOIN public.catalogue_usage_totals t ON t.month = v.month
  ),
  partial_count AS (
    SELECT count(*)::bigint AS cnt
    FROM public.catalogue_usage_events e
    JOIN validated v ON e.month = v.month
    WHERE e.partial = true
  ),
  bounded_partials AS (
    SELECT
      e.request_id,
      e.action,
      e.rows_read,
      e.at
    FROM public.catalogue_usage_events e
    JOIN validated v ON e.month = v.month
    WHERE e.partial = true
    ORDER BY e.at ASC, e.request_id ASC
    LIMIT (SELECT greatest(1, least(50, coalesce(p_limit, 20))))
  )
  SELECT jsonb_build_object(
    'month', v.month,
    'rowsRead', CASE WHEN v.month IS NULL THEN NULL ELSE t.recorded_rows_read + p_baseline END,
    'cap', p_cap,
    'incomplete', t.incomplete,
    'partialEventCount', pc.cnt,
    'partialEvents', coalesce(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'requestId', bp.request_id,
            'action', bp.action,
            'rowsRead', bp.rows_read,
            'at', bp.at
          )
        )
        FROM bounded_partials bp
      ),
      '[]'::jsonb
    ),
    'truncated', pc.cnt > (SELECT greatest(1, least(50, coalesce(p_limit, 20))))
  )
  FROM validated v
  CROSS JOIN totals t
  CROSS JOIN partial_count pc;
$$;

REVOKE ALL ON FUNCTION public.get_catalogue_usage_evidence(text, bigint, bigint, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_catalogue_usage_evidence(text, bigint, bigint, integer) TO service_role;

NOTIFY pgrst, 'reload schema';
