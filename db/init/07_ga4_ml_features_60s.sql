-- Phase 4. Use a versioned view because existing installations can have a
-- different column layout on vw_ga4_ml_case_features. Keep that view intact.
CREATE OR REPLACE VIEW vw_ga4_ml_case_features_60s AS
WITH session_events AS (
    SELECT
        pi.instance_id,
        pi.case_key AS case_id,
        pi.user_id,
        MIN(re.event_time) FILTER (WHERE re.event_name = 'session_start') AS cohort_started_at,
        MIN(re.event_time) FILTER (WHERE re.event_name = 'purchase') AS first_purchase_at
    FROM process_instances pi
    JOIN processes p ON p.process_id = pi.process_id
    JOIN raw_ga4_events re ON re.case_id = pi.case_key
    WHERE p.process_key = 'ga4_real_ecommerce'
    GROUP BY pi.instance_id, pi.case_key, pi.user_id
),
eligible_sessions AS (
    SELECT
        *,
        cohort_started_at + INTERVAL '60 seconds' AS prediction_cutoff_at,
        cohort_started_at + INTERVAL '24 hours' AS observation_window_end_at
    FROM session_events
    -- The latest recorded event is a conservative proxy for the extract end.
    WHERE cohort_started_at + INTERVAL '24 hours' <= (SELECT MAX(event_time) FROM raw_ga4_events)
      AND (first_purchase_at IS NULL OR first_purchase_at > cohort_started_at + INTERVAL '60 seconds')
),
pre_cutoff_events AS (
    SELECT
        es.case_id,
        COUNT(re.raw_event_id)::INTEGER AS total_event_count,
        COUNT(*) FILTER (WHERE re.event_name = 'page_view')::INTEGER AS page_view_count,
        COUNT(*) FILTER (WHERE re.event_name = 'view_item')::INTEGER AS product_view_count,
        COUNT(*) FILTER (WHERE re.event_name = 'add_to_cart')::INTEGER AS add_to_cart_count,
        COUNT(*) FILTER (WHERE re.event_name = 'begin_checkout')::INTEGER AS checkout_event_count
    FROM eligible_sessions es
    LEFT JOIN raw_ga4_events re
        ON re.case_id = es.case_id
       AND re.event_time BETWEEN es.cohort_started_at AND es.prediction_cutoff_at
       AND re.event_name <> 'purchase'
    GROUP BY es.case_id
),
pre_cutoff_sequential_stage AS (
    SELECT
        es.case_id,
        COALESCE(MAX(ps.stage_order), 0)::INTEGER AS highest_sequential_stage
    FROM eligible_sessions es
    LEFT JOIN stage_events se
        ON se.instance_id = es.instance_id
       AND se.event_timestamp BETWEEN es.cohort_started_at AND es.prediction_cutoff_at
    LEFT JOIN process_stages ps ON ps.stage_id = se.stage_id AND ps.stage_order < 5
    GROUP BY es.case_id
)
SELECT
    es.case_id,
    es.user_id,
    es.cohort_started_at,
    pce.page_view_count,
    pce.product_view_count,
    pce.add_to_cart_count,
    pce.checkout_event_count,
    pce.total_event_count,
    pcss.highest_sequential_stage,
    CASE WHEN es.first_purchase_at <= es.observation_window_end_at THEN 1 ELSE 0 END AS target_subsequent_purchase
FROM eligible_sessions es
JOIN pre_cutoff_events pce ON pce.case_id = es.case_id
JOIN pre_cutoff_sequential_stage pcss ON pcss.case_id = es.case_id;
