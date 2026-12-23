-- Unfold — Predictive Process Intelligence
-- Phase 3: Reusable SQL analytics and leakage-safe ML feature views for GA4 data

BEGIN;

-- 1. GA4 stage-level sequential funnel view (preserves stage_order, stage_name, entry_count)
CREATE OR REPLACE VIEW vw_ga4_stage_funnel AS
SELECT
    process_id,
    process_key,
    process_name,
    stage_order,
    stage_name,
    entry_count,
    initial_entries,
    previous_stage_entries,
    completion_share_pct,
    transition_rate_pct,
    dropoff_rate_pct AS observed_funnel_loss_pct,
    avg_step_duration_seconds,
    median_step_duration_seconds
FROM vw_process_stage_funnel
WHERE process_key = 'ga4_real_ecommerce'
ORDER BY stage_order ASC;

-- 2. Device category comparison across sequential stages
CREATE OR REPLACE VIEW vw_ga4_funnel_by_device AS
WITH device_stage_counts AS (
    SELECT
        COALESCE(pi.device_category, 'unknown') AS device_category,
        ps.stage_order,
        ps.stage_name,
        COUNT(DISTINCT se.instance_id)::INTEGER AS entry_count,
        ROUND(AVG(se.duration_seconds)::NUMERIC, 2) AS avg_step_duration_seconds
    FROM process_stages ps
    JOIN processes p
        ON p.process_id = ps.process_id
    LEFT JOIN process_instances pi
        ON pi.process_id = p.process_id
    LEFT JOIN stage_events se
        ON se.instance_id = pi.instance_id
        AND se.stage_id = ps.stage_id
    WHERE p.process_key = 'ga4_real_ecommerce'
    GROUP BY COALESCE(pi.device_category, 'unknown'), ps.stage_order, ps.stage_name
),
windowed AS (
    SELECT
        device_category,
        stage_order,
        stage_name,
        entry_count,
        FIRST_VALUE(entry_count) OVER (
            PARTITION BY device_category
            ORDER BY stage_order ASC
        ) AS initial_entries,
        LAG(entry_count) OVER (
            PARTITION BY device_category
            ORDER BY stage_order ASC
        ) AS previous_stage_entries,
        avg_step_duration_seconds
    FROM device_stage_counts
)
SELECT
    device_category,
    stage_order,
    stage_name,
    entry_count,
    CASE
        WHEN initial_entries > 0 THEN ROUND((entry_count::NUMERIC / initial_entries) * 100, 2)
        ELSE NULL
    END AS completion_share_pct,
    CASE
        WHEN previous_stage_entries IS NULL OR previous_stage_entries = 0 THEN NULL
        ELSE ROUND((entry_count::NUMERIC / previous_stage_entries) * 100, 2)
    END AS transition_rate_pct,
    CASE
        WHEN previous_stage_entries IS NULL OR previous_stage_entries = 0 THEN NULL
        ELSE ROUND(((previous_stage_entries - entry_count)::NUMERIC / previous_stage_entries) * 100, 2)
    END AS observed_funnel_loss_pct,
    avg_step_duration_seconds
FROM windowed
ORDER BY device_category ASC, stage_order ASC;

-- 3. First-user acquisition source comparison across sequential stages
-- Note: first_user_source reflects initial user acquisition, not session-level attribution.
CREATE OR REPLACE VIEW vw_ga4_funnel_by_source AS
WITH source_stage_counts AS (
    SELECT
        COALESCE(pi.first_user_source, 'unknown') AS first_user_source,
        ps.stage_order,
        ps.stage_name,
        COUNT(DISTINCT se.instance_id)::INTEGER AS entry_count,
        ROUND(AVG(se.duration_seconds)::NUMERIC, 2) AS avg_step_duration_seconds
    FROM process_stages ps
    JOIN processes p
        ON p.process_id = ps.process_id
    LEFT JOIN process_instances pi
        ON pi.process_id = p.process_id
    LEFT JOIN stage_events se
        ON se.instance_id = pi.instance_id
        AND se.stage_id = ps.stage_id
    WHERE p.process_key = 'ga4_real_ecommerce'
    GROUP BY COALESCE(pi.first_user_source, 'unknown'), ps.stage_order, ps.stage_name
),
windowed AS (
    SELECT
        first_user_source,
        stage_order,
        stage_name,
        entry_count,
        FIRST_VALUE(entry_count) OVER (
            PARTITION BY first_user_source
            ORDER BY stage_order ASC
        ) AS initial_entries,
        LAG(entry_count) OVER (
            PARTITION BY first_user_source
            ORDER BY stage_order ASC
        ) AS previous_stage_entries,
        avg_step_duration_seconds
    FROM source_stage_counts
)
SELECT
    first_user_source,
    stage_order,
    stage_name,
    entry_count,
    CASE
        WHEN initial_entries > 0 THEN ROUND((entry_count::NUMERIC / initial_entries) * 100, 2)
        ELSE NULL
    END AS completion_share_pct,
    CASE
        WHEN previous_stage_entries IS NULL OR previous_stage_entries = 0 THEN NULL
        ELSE ROUND((entry_count::NUMERIC / previous_stage_entries) * 100, 2)
    END AS transition_rate_pct,
    CASE
        WHEN previous_stage_entries IS NULL OR previous_stage_entries = 0 THEN NULL
        ELSE ROUND(((previous_stage_entries - entry_count)::NUMERIC / previous_stage_entries) * 100, 2)
    END AS observed_funnel_loss_pct,
    avg_step_duration_seconds
FROM windowed
ORDER BY first_user_source ASC, stage_order ASC;

-- 4. Daily process performance (distinguishing sequential completions, observed purchases,
--    and observed non-completion)
CREATE OR REPLACE VIEW vw_ga4_daily_performance AS
WITH session_metrics AS (
    SELECT
        pi.instance_id,
        DATE_TRUNC('day', pi.cohort_started_at AT TIME ZONE 'UTC') AS cohort_day,
        pi.outcome,
        pi.outcome_detail,
        EXTRACT(EPOCH FROM (pi.completed_at - pi.cohort_started_at)) AS completion_seconds,
        MAX(ps.stage_order) AS max_sequential_stage
    FROM process_instances pi
    JOIN processes p
        ON p.process_id = pi.process_id
    LEFT JOIN stage_events se
        ON se.instance_id = pi.instance_id
    LEFT JOIN process_stages ps
        ON ps.stage_id = se.stage_id
    WHERE p.process_key = 'ga4_real_ecommerce'
    GROUP BY pi.instance_id, cohort_day, pi.outcome, pi.outcome_detail, pi.completed_at, pi.cohort_started_at
)
SELECT
    cohort_day,
    COUNT(*)::INTEGER AS total_sessions,
    COUNT(*) FILTER (WHERE max_sequential_stage = 5)::INTEGER AS sequential_completions,
    COUNT(*) FILTER (WHERE outcome = 'completed')::INTEGER AS observed_purchase_sessions,
    COUNT(*) FILTER (WHERE outcome = 'observed_non_completion')::INTEGER AS observed_non_completion_sessions,
    ROUND((COUNT(*) FILTER (WHERE max_sequential_stage = 5)::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 2) AS sequential_completion_rate_pct,
    ROUND((COUNT(*) FILTER (WHERE outcome = 'completed')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 2) AS observed_purchase_rate_pct,
    ROUND((COUNT(*) FILTER (WHERE outcome = 'observed_non_completion')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 2) AS observed_non_completion_rate_pct,
    ROUND(AVG(completion_seconds) FILTER (WHERE outcome = 'completed')::NUMERIC, 2) AS avg_completion_seconds
FROM session_metrics
GROUP BY cohort_day
ORDER BY cohort_day ASC;

-- 5. Data quality diagnostics view over raw_ga4_events and derived process records
CREATE OR REPLACE VIEW vw_ga4_data_quality_diagnostics AS
WITH raw_summary AS (
    SELECT
        COUNT(*)::INTEGER AS total_raw_events,
        COUNT(DISTINCT case_id)::INTEGER AS unique_sessions,
        COUNT(DISTINCT user_id)::INTEGER AS unique_users,
        MIN(event_time) AS earliest_event_time,
        MAX(event_time) AS latest_event_time,
        COUNT(*) FILTER (WHERE NULLIF(TRIM(user_id), '') IS NULL OR NULLIF(TRIM(case_id), '') IS NULL OR NULLIF(TRIM(event_name), '') IS NULL)::INTEGER AS rows_with_missing_values
    FROM raw_ga4_events
),
session_ties AS (
    SELECT
        case_id,
        COUNT(*) AS total_events_in_session,
        COUNT(DISTINCT event_time) AS distinct_timestamps_in_session
    FROM raw_ga4_events
    GROUP BY case_id
),
stage_anomalies AS (
    SELECT
        COUNT(*) FILTER (WHERE outcome = 'completed')::INTEGER AS sessions_with_observed_purchase,
        COUNT(*) FILTER (WHERE outcome_detail = 'sequential_purchase')::INTEGER AS sequential_purchase_sessions,
        COUNT(*) FILTER (WHERE outcome_detail = 'non_sequential_purchase')::INTEGER AS non_sequential_purchase_sessions,
        COUNT(*) FILTER (WHERE outcome = 'observed_non_completion')::INTEGER AS observed_non_completion_sessions,
        COUNT(*) FILTER (WHERE COALESCE((metadata->>'has_skipped_stage')::BOOLEAN, FALSE))::INTEGER AS sessions_with_skipped_stage,
        COUNT(*) FILTER (WHERE COALESCE((metadata->>'has_out_of_order_stage')::BOOLEAN, FALSE))::INTEGER AS sessions_with_out_of_order_stage,
        COUNT(*) FILTER (WHERE COALESCE((metadata->>'has_funnel_stage_tie')::BOOLEAN, FALSE))::INTEGER AS sessions_with_funnel_stage_tie
    FROM process_instances pi
    JOIN processes p ON p.process_id = pi.process_id
    WHERE p.process_key = 'ga4_real_ecommerce'
)
SELECT
    rs.total_raw_events,
    rs.unique_sessions,
    rs.unique_users,
    rs.earliest_event_time,
    rs.latest_event_time,
    rs.rows_with_missing_values,
    (SELECT COUNT(*)::INTEGER FROM session_ties WHERE total_events_in_session > distinct_timestamps_in_session) AS sessions_with_any_timestamp_tie,
    sa.sessions_with_funnel_stage_tie,
    sa.sessions_with_observed_purchase,
    sa.sequential_purchase_sessions,
    sa.non_sequential_purchase_sessions,
    sa.observed_non_completion_sessions,
    sa.sessions_with_skipped_stage,
    sa.sessions_with_out_of_order_stage
FROM raw_summary rs
CROSS JOIN stage_anomalies sa;

-- 6. Leakage-safe case-level ML feature view (60s prediction point, 24h observation window)
-- Leakage prevention rules:
--   * Sessions where purchase occurred at or before prediction_cutoff_at (60s) are excluded.
--   * Only raw events strictly at or before prediction_cutoff_at (excluding purchase) are aggregated.
--   * Target outcome represents subsequent purchase after 60s and within 24h of cohort start.
CREATE OR REPLACE VIEW vw_ga4_ml_case_features AS
WITH session_bounds AS (
    SELECT
        pi.instance_id,
        pi.case_key AS case_id,
        pi.user_id,
        pi.device_category,
        pi.first_user_source,
        pi.cohort_started_at,
        pi.cohort_started_at + INTERVAL '60 seconds' AS prediction_cutoff_at,
        pi.cohort_started_at + INTERVAL '24 hours' AS observation_window_end_at,
        MAX(re.event_time) AS session_last_event_at,
        MIN(re.event_time) FILTER (WHERE re.event_name = 'purchase') AS first_purchase_at
    FROM process_instances pi
    JOIN processes p
        ON p.process_id = pi.process_id
    JOIN raw_ga4_events re
        ON re.case_id = pi.case_key
    WHERE p.process_key = 'ga4_real_ecommerce'
    GROUP BY
        pi.instance_id,
        pi.case_key,
        pi.user_id,
        pi.device_category,
        pi.first_user_source,
        pi.cohort_started_at
),
eligible_sessions AS (
    SELECT *
    FROM session_bounds
    WHERE first_purchase_at IS NULL
       OR first_purchase_at > prediction_cutoff_at
),
pre_cutoff_events AS (
    SELECT
        es.case_id,
        COUNT(re.raw_event_id)::INTEGER AS total_event_count,
        COUNT(re.raw_event_id) FILTER (WHERE re.event_name = 'page_view')::INTEGER AS page_view_count,
        COUNT(re.raw_event_id) FILTER (WHERE re.event_name = 'view_item')::INTEGER AS product_view_count,
        COUNT(re.raw_event_id) FILTER (WHERE re.event_name = 'add_to_cart')::INTEGER AS add_to_cart_count,
        COUNT(re.raw_event_id) FILTER (WHERE re.event_name = 'begin_checkout')::INTEGER AS checkout_event_count,
        ROUND(
            COALESCE(EXTRACT(EPOCH FROM (MAX(re.event_time) - es.cohort_started_at)), 0)::NUMERIC,
            2
        ) AS elapsed_seconds_before_prediction
    FROM eligible_sessions es
    LEFT JOIN raw_ga4_events re
        ON re.case_id = es.case_id
       AND re.event_time <= es.prediction_cutoff_at
       AND re.event_name <> 'purchase'
    GROUP BY es.case_id, es.cohort_started_at
),
pre_cutoff_sequential_stage AS (
    SELECT
        es.case_id,
        COALESCE(MAX(ps.stage_order), 0)::INTEGER AS highest_sequential_stage
    FROM eligible_sessions es
    LEFT JOIN stage_events se
        ON se.instance_id = es.instance_id
       AND se.event_timestamp <= es.prediction_cutoff_at
    LEFT JOIN process_stages ps
        ON ps.stage_id = se.stage_id
       AND ps.stage_order < 5
    GROUP BY es.case_id
)
SELECT
    es.case_id,
    es.user_id,
    es.cohort_started_at,
    es.device_category,
    pce.page_view_count,
    pce.product_view_count,
    pce.add_to_cart_count,
    pce.checkout_event_count,
    pce.total_event_count,
    pcss.highest_sequential_stage,
    CASE
        WHEN es.first_purchase_at IS NOT NULL
         AND es.first_purchase_at > es.prediction_cutoff_at
         AND es.first_purchase_at <= es.observation_window_end_at
        THEN 1
        ELSE 0
    END AS target_subsequent_purchase
FROM eligible_sessions es
JOIN pre_cutoff_events pce
    ON pce.case_id = es.case_id
JOIN pre_cutoff_sequential_stage pcss
    ON pcss.case_id = es.case_id;

COMMIT;
