-- Unfold — Predictive Process Intelligence
-- Reference analytical SQL queries (aligned with Grafana dashboard panels)

-- 1. Cohort-filtered sequential funnel query (Unfold Panel data contract)
-- Replace :process_key and time bounds when running outside Grafana.
WITH filtered_cohorts AS (
    SELECT
        pi.instance_id,
        pi.process_id
    FROM process_instances pi
    JOIN processes p
        ON p.process_id = pi.process_id
    WHERE p.process_key = 'ecommerce_journey'
      AND pi.cohort_started_at >= TIMESTAMPTZ '2026-12-01 00:00:00+00'
      AND pi.cohort_started_at <= TIMESTAMPTZ '2026-12-09 00:00:00+00'
)
SELECT
    ps.stage_order,
    ps.stage_name,
    COUNT(DISTINCT se.instance_id)::INTEGER AS entry_count
FROM process_stages ps
JOIN processes p
    ON p.process_id = ps.process_id
LEFT JOIN filtered_cohorts fc
    ON fc.process_id = ps.process_id
LEFT JOIN stage_events se
    ON se.instance_id = fc.instance_id
    AND se.stage_id = ps.stage_id
WHERE p.process_key = 'ecommerce_journey'
GROUP BY ps.stage_order, ps.stage_name
ORDER BY ps.stage_order ASC;

-- 2. Cohort-filtered transition rates and average step durations
WITH filtered_events AS (
    SELECT
        csp.process_id,
        csp.instance_id,
        csp.stage_id,
        csp.stage_order,
        csp.stage_name,
        csp.step_elapsed_seconds
    FROM vw_case_stage_progression csp
    WHERE csp.process_key = 'ecommerce_journey'
      AND csp.cohort_started_at >= TIMESTAMPTZ '2026-12-01 00:00:00+00'
      AND csp.cohort_started_at <= TIMESTAMPTZ '2026-12-09 00:00:00+00'
),
stage_agg AS (
    SELECT
        ps.stage_order,
        ps.stage_name,
        COUNT(DISTINCT fe.instance_id)::INTEGER AS entry_count,
        ROUND(AVG(fe.step_elapsed_seconds)::NUMERIC, 1) AS avg_step_duration_sec
    FROM process_stages ps
    JOIN processes p
        ON p.process_id = ps.process_id
    LEFT JOIN filtered_events fe
        ON fe.process_id = ps.process_id
        AND fe.stage_id = ps.stage_id
    WHERE p.process_key = 'ecommerce_journey'
    GROUP BY ps.stage_order, ps.stage_name
),
windowed AS (
    SELECT
        stage_order,
        stage_name,
        entry_count,
        LAG(entry_count) OVER (ORDER BY stage_order ASC) AS prev_entries,
        avg_step_duration_sec
    FROM stage_agg
)
SELECT
    stage_order,
    stage_name,
    entry_count,
    CASE
        WHEN prev_entries IS NULL OR prev_entries = 0 THEN NULL
        ELSE ROUND((entry_count::NUMERIC / prev_entries) * 100, 1)
    END AS transition_rate_pct,
    CASE
        WHEN prev_entries IS NULL OR prev_entries = 0 THEN NULL
        ELSE ROUND(((prev_entries - entry_count)::NUMERIC / prev_entries) * 100, 1)
    END AS dropoff_rate_pct,
    avg_step_duration_sec
FROM windowed
ORDER BY stage_order ASC;
