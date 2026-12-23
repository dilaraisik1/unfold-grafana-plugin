-- Unfold — Predictive Process Intelligence
-- Phase 2: Reusable relational SQL analytics views

BEGIN;

-- 1. Case-level stage progression with window functions for step and cumulative elapsed durations
CREATE OR REPLACE VIEW vw_case_stage_progression AS
WITH ordered_events AS (
    SELECT
        p.process_id,
        p.process_key,
        p.process_name,
        pi.instance_id,
        pi.case_key,
        pi.cohort_started_at,
        pi.completed_at,
        pi.outcome,
        pi.segment_region,
        pi.segment_channel,
        pi.segment_tier,
        ps.stage_id,
        ps.stage_order,
        ps.stage_name,
        se.event_timestamp,
        se.duration_seconds,
        LAG(se.event_timestamp) OVER (
            PARTITION BY pi.instance_id
            ORDER BY ps.stage_order ASC
        ) AS previous_event_timestamp,
        FIRST_VALUE(se.event_timestamp) OVER (
            PARTITION BY pi.instance_id
            ORDER BY ps.stage_order ASC
        ) AS first_event_timestamp
    FROM stage_events se
    JOIN process_instances pi
        ON pi.instance_id = se.instance_id
        AND pi.process_id = se.process_id
    JOIN process_stages ps
        ON ps.stage_id = se.stage_id
        AND ps.process_id = se.process_id
    JOIN processes p
        ON p.process_id = se.process_id
)
SELECT
    process_id,
    process_key,
    process_name,
    instance_id,
    case_key,
    cohort_started_at,
    completed_at,
    outcome,
    segment_region,
    segment_channel,
    segment_tier,
    stage_id,
    stage_order,
    stage_name,
    event_timestamp,
    duration_seconds,
    CASE
        WHEN previous_event_timestamp IS NULL THEN 0::NUMERIC(12, 2)
        ELSE ROUND(EXTRACT(EPOCH FROM (event_timestamp - previous_event_timestamp))::NUMERIC, 2)
    END AS step_elapsed_seconds,
    ROUND(EXTRACT(EPOCH FROM (event_timestamp - first_event_timestamp))::NUMERIC, 2) AS cumulative_elapsed_seconds
FROM ordered_events;

-- 2. Stage-level sequential funnel view matching Unfold's data contract (stage_order, stage_name, entry_count)
--    plus transition rates, drop-off rates, completion share, and stage durations
CREATE OR REPLACE VIEW vw_process_stage_funnel AS
WITH stage_counts AS (
    SELECT
        p.process_id,
        p.process_key,
        p.process_name,
        ps.stage_id,
        ps.stage_order,
        ps.stage_name,
        COUNT(DISTINCT csp.instance_id)::INTEGER AS entry_count,
        ROUND(AVG(csp.step_elapsed_seconds)::NUMERIC, 2) AS avg_step_duration_seconds,
        ROUND(
            (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY csp.step_elapsed_seconds))::NUMERIC,
            2
        ) AS median_step_duration_seconds
    FROM process_stages ps
    JOIN processes p
        ON p.process_id = ps.process_id
    LEFT JOIN vw_case_stage_progression csp
        ON csp.process_id = ps.process_id
        AND csp.stage_id = ps.stage_id
    GROUP BY
        p.process_id,
        p.process_key,
        p.process_name,
        ps.stage_id,
        ps.stage_order,
        ps.stage_name
),
funnel_windows AS (
    SELECT
        *,
        FIRST_VALUE(entry_count) OVER (
            PARTITION BY process_id
            ORDER BY stage_order ASC
        ) AS initial_entries,
        LAG(entry_count) OVER (
            PARTITION BY process_id
            ORDER BY stage_order ASC
        ) AS previous_stage_entries
    FROM stage_counts
)
SELECT
    process_id,
    process_key,
    process_name,
    stage_order,
    stage_name,
    entry_count,
    initial_entries,
    previous_stage_entries,
    CASE
        WHEN initial_entries > 0 THEN ROUND((entry_count::NUMERIC / initial_entries) * 100, 2)
        ELSE NULL
    END AS completion_share_pct,
    CASE
        WHEN previous_stage_entries IS NULL THEN NULL
        WHEN previous_stage_entries > 0 THEN ROUND((entry_count::NUMERIC / previous_stage_entries) * 100, 2)
        ELSE NULL
    END AS transition_rate_pct,
    CASE
        WHEN previous_stage_entries IS NULL THEN NULL
        WHEN previous_stage_entries > 0 THEN ROUND(((previous_stage_entries - entry_count)::NUMERIC / previous_stage_entries) * 100, 2)
        ELSE NULL
    END AS dropoff_rate_pct,
    avg_step_duration_seconds,
    median_step_duration_seconds
FROM funnel_windows;

-- 3. Process-level overview KPI summary
CREATE OR REPLACE VIEW vw_process_overview_summary AS
SELECT
    p.process_id,
    p.process_key,
    p.process_name,
    COUNT(DISTINCT pi.instance_id)::INTEGER AS total_cohorts,
    COUNT(DISTINCT pi.instance_id) FILTER (WHERE pi.outcome = 'completed')::INTEGER AS completed_cohorts,
    COUNT(DISTINCT pi.instance_id) FILTER (WHERE pi.outcome = 'dropped_off')::INTEGER AS dropped_cohorts,
    COUNT(DISTINCT pi.instance_id) FILTER (WHERE pi.outcome = 'in_progress')::INTEGER AS in_progress_cohorts,
    CASE
        WHEN COUNT(DISTINCT pi.instance_id) > 0 THEN
            ROUND(
                (COUNT(DISTINCT pi.instance_id) FILTER (WHERE pi.outcome = 'completed')::NUMERIC
                 / COUNT(DISTINCT pi.instance_id)) * 100,
                2
            )
        ELSE NULL
    END AS completion_rate_pct,
    ROUND(
        AVG(EXTRACT(EPOCH FROM (pi.completed_at - pi.cohort_started_at)))
        FILTER (WHERE pi.outcome = 'completed')::NUMERIC,
        2
    ) AS avg_completion_seconds
FROM processes p
LEFT JOIN process_instances pi
    ON pi.process_id = p.process_id
GROUP BY p.process_id, p.process_key, p.process_name;

-- 4. Case-level feature-extraction preparation view (for future Phase 3 ML; no ML implemented here)
CREATE OR REPLACE VIEW vw_case_ml_features AS
SELECT
    pi.instance_id,
    p.process_key,
    p.process_name,
    pi.case_key,
    pi.cohort_started_at,
    pi.completed_at,
    pi.outcome,
    CASE WHEN pi.outcome = 'completed' THEN 1 ELSE 0 END AS is_completed,
    pi.segment_region,
    pi.segment_channel,
    pi.segment_tier,
    COUNT(se.event_id)::INTEGER AS stages_reached_count,
    COALESCE(MAX(ps.stage_order), 0)::INTEGER AS max_stage_order_reached,
    ROUND(
        COALESCE(EXTRACT(EPOCH FROM (MAX(se.event_timestamp) - MIN(se.event_timestamp))), 0)::NUMERIC,
        2
    ) AS observed_span_seconds,
    ROUND(COALESCE(AVG(se.duration_seconds), 0)::NUMERIC, 2) AS avg_recorded_stage_duration_seconds
FROM process_instances pi
JOIN processes p
    ON p.process_id = pi.process_id
LEFT JOIN stage_events se
    ON se.instance_id = pi.instance_id
    AND se.process_id = pi.process_id
LEFT JOIN process_stages ps
    ON ps.stage_id = se.stage_id
    AND ps.process_id = se.process_id
GROUP BY
    pi.instance_id,
    p.process_key,
    p.process_name,
    pi.case_key,
    pi.cohort_started_at,
    pi.completed_at,
    pi.outcome,
    pi.segment_region,
    pi.segment_channel,
    pi.segment_tier;

COMMIT;
