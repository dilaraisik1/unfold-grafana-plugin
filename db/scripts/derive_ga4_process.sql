-- Unfold — Predictive Process Intelligence
-- Idempotent derivation of GA4 — Real E-commerce Journey from raw_ga4_events
--
-- Timestamp Tie & Ordering Assumptions:
--   1. Primary sort key is event_time ASC.
--   2. Simultaneous events (event_time ties, e.g. page_view + session_start or
--      session_start + view_item at the exact same microsecond) are ordered by
--      canonical funnel stage order:
--        1: session_start -> 2: view_item -> 3: add_to_cart -> 4: begin_checkout -> 5: purchase
--   3. Strict sequential cohort progression requires stage k to occur at
--      event_time >= stage (k - 1) timestamp within the same case_id.
--      Sessions that skip intermediate stages or have out-of-order timestamps
--      do not advance into later sequential stages in stage_events; those
--      anomalies are preserved in raw_ga4_events and flagged in metadata.

BEGIN;

-- 1. Register real-world GA4 process (preserves existing synthetic processes)
INSERT INTO processes (process_key, process_name, description, domain_category)
VALUES (
    'ga4_real_ecommerce',
    'GA4 — Real E-commerce Journey',
    'Obfuscated real-world GA4 e-commerce session sample (December 2020) from Google Analytics BigQuery sample dataset.',
    'Digital Commerce'
)
ON CONFLICT (process_key) DO NOTHING;

-- 2. Register ordered stages for GA4 — Real E-commerce Journey
INSERT INTO process_stages (process_id, stage_order, stage_key, stage_name, is_terminal)
SELECT p.process_id, s.stage_order, s.stage_key, s.stage_name, s.is_terminal
FROM processes p
JOIN (
    VALUES
        (1, 'session_start', 'Session Start', FALSE),
        (2, 'view_item', 'Product View', FALSE),
        (3, 'add_to_cart', 'Add to Cart', FALSE),
        (4, 'begin_checkout', 'Checkout', FALSE),
        (5, 'purchase', 'Purchase', TRUE)
) AS s(stage_order, stage_key, stage_name, is_terminal)
    ON TRUE
WHERE p.process_key = 'ga4_real_ecommerce'
ON CONFLICT (process_id, stage_order) DO NOTHING;

-- 3. Derive case-level instances and strict sequential stage events
WITH target_process AS (
    SELECT process_id
    FROM processes
    WHERE process_key = 'ga4_real_ecommerce'
),
mapped_raw AS (
    SELECT
        r.raw_event_id,
        r.user_id,
        r.case_id,
        r.event_time,
        r.event_name,
        r.device_category,
        r.first_user_source,
        CASE r.event_name
            WHEN 'session_start' THEN 1
            WHEN 'view_item' THEN 2
            WHEN 'add_to_cart' THEN 3
            WHEN 'begin_checkout' THEN 4
            WHEN 'purchase' THEN 5
            ELSE NULL
        END AS mapped_stage_order
    FROM raw_ga4_events r
),
session_summary AS (
    SELECT
        case_id,
        MIN(user_id) AS user_id,
        MIN(device_category) AS device_category,
        MIN(first_user_source) AS first_user_source,
        MIN(event_time) AS cohort_started_at,
        MIN(event_time) FILTER (WHERE event_name = 'purchase') AS first_purchase_at,
        COUNT(*) AS total_event_count,
        COUNT(*) FILTER (WHERE event_name = 'page_view') AS page_view_count,
        COUNT(DISTINCT event_time) FILTER (WHERE mapped_stage_order IS NOT NULL) AS distinct_funnel_ts,
        COUNT(*) FILTER (WHERE mapped_stage_order IS NOT NULL) AS total_funnel_events,
        MAX(mapped_stage_order) AS max_raw_stage_order,
        BOOL_OR(mapped_stage_order = 1) AS has_s1,
        BOOL_OR(mapped_stage_order = 2) AS has_s2,
        BOOL_OR(mapped_stage_order = 3) AS has_s3,
        BOOL_OR(mapped_stage_order = 4) AS has_s4,
        BOOL_OR(mapped_stage_order = 5) AS has_s5,
        MIN(event_time) FILTER (WHERE mapped_stage_order = 1) AS raw_ts1,
        MIN(event_time) FILTER (WHERE mapped_stage_order = 2) AS raw_ts2,
        MIN(event_time) FILTER (WHERE mapped_stage_order = 3) AS raw_ts3,
        MIN(event_time) FILTER (WHERE mapped_stage_order = 4) AS raw_ts4,
        MIN(event_time) FILTER (WHERE mapped_stage_order = 5) AS raw_ts5
    FROM mapped_raw
    GROUP BY case_id
),
-- Strict sequential cohort progression with canonical tie handling (>=)
seq_s1 AS (
    SELECT case_id, MIN(event_time) AS ts1
    FROM mapped_raw
    WHERE mapped_stage_order = 1
    GROUP BY case_id
),
seq_s2 AS (
    SELECT s1.case_id, MIN(mr.event_time) AS ts2
    FROM seq_s1 s1
    JOIN mapped_raw mr
        ON mr.case_id = s1.case_id
       AND mr.mapped_stage_order = 2
       AND mr.event_time >= s1.ts1
    GROUP BY s1.case_id
),
seq_s3 AS (
    SELECT s2.case_id, MIN(mr.event_time) AS ts3
    FROM seq_s2 s2
    JOIN mapped_raw mr
        ON mr.case_id = s2.case_id
       AND mr.mapped_stage_order = 3
       AND mr.event_time >= s2.ts2
    GROUP BY s2.case_id
),
seq_s4 AS (
    SELECT s3.case_id, MIN(mr.event_time) AS ts4
    FROM seq_s3 s3
    JOIN mapped_raw mr
        ON mr.case_id = s3.case_id
       AND mr.mapped_stage_order = 4
       AND mr.event_time >= s3.ts3
    GROUP BY s3.case_id
),
seq_s5 AS (
    SELECT s4.case_id, MIN(mr.event_time) AS ts5
    FROM seq_s4 s4
    JOIN mapped_raw mr
        ON mr.case_id = s4.case_id
       AND mr.mapped_stage_order = 5
       AND mr.event_time >= s4.ts4
    GROUP BY s4.case_id
),
session_flags AS (
    SELECT
        ss.*,
        s1.ts1,
        s2.ts2,
        s3.ts3,
        s4.ts4,
        s5.ts5,
        (
            (ss.max_raw_stage_order >= 2 AND NOT ss.has_s1)
            OR (ss.max_raw_stage_order >= 3 AND NOT ss.has_s2)
            OR (ss.max_raw_stage_order >= 4 AND NOT ss.has_s3)
            OR (ss.max_raw_stage_order >= 5 AND NOT ss.has_s4)
        ) AS has_skipped_stage,
        (
            (ss.raw_ts2 IS NOT NULL AND ss.raw_ts1 IS NOT NULL AND ss.raw_ts2 < ss.raw_ts1)
            OR (ss.raw_ts3 IS NOT NULL AND (
                (ss.raw_ts1 IS NOT NULL AND ss.raw_ts3 < ss.raw_ts1)
                OR (ss.raw_ts2 IS NOT NULL AND ss.raw_ts3 < ss.raw_ts2)
            ))
            OR (ss.raw_ts4 IS NOT NULL AND (
                (ss.raw_ts1 IS NOT NULL AND ss.raw_ts4 < ss.raw_ts1)
                OR (ss.raw_ts2 IS NOT NULL AND ss.raw_ts4 < ss.raw_ts2)
                OR (ss.raw_ts3 IS NOT NULL AND ss.raw_ts4 < ss.raw_ts3)
            ))
            OR (ss.raw_ts5 IS NOT NULL AND (
                (ss.raw_ts1 IS NOT NULL AND ss.raw_ts5 < ss.raw_ts1)
                OR (ss.raw_ts2 IS NOT NULL AND ss.raw_ts5 < ss.raw_ts2)
                OR (ss.raw_ts3 IS NOT NULL AND ss.raw_ts5 < ss.raw_ts3)
                OR (ss.raw_ts4 IS NOT NULL AND ss.raw_ts5 < ss.raw_ts4)
            ))
        ) AS has_out_of_order_stage,
        (ss.total_funnel_events > ss.distinct_funnel_ts) AS has_funnel_stage_tie
    FROM session_summary ss
    LEFT JOIN seq_s1 s1 ON s1.case_id = ss.case_id
    LEFT JOIN seq_s2 s2 ON s2.case_id = ss.case_id
    LEFT JOIN seq_s3 s3 ON s3.case_id = ss.case_id
    LEFT JOIN seq_s4 s4 ON s4.case_id = ss.case_id
    LEFT JOIN seq_s5 s5 ON s5.case_id = ss.case_id
),
upserted_instances AS (
    INSERT INTO process_instances (
        process_id,
        case_key,
        user_id,
        cohort_started_at,
        completed_at,
        outcome,
        outcome_detail,
        device_category,
        first_user_source,
        segment_channel,
        metadata
    )
    SELECT
        tp.process_id,
        sf.case_id,
        sf.user_id,
        sf.cohort_started_at,
        sf.first_purchase_at,
        CASE
            WHEN sf.first_purchase_at IS NOT NULL THEN 'completed'
            ELSE 'observed_non_completion'
        END AS outcome,
        CASE
            WHEN sf.ts5 IS NOT NULL THEN 'sequential_purchase'
            WHEN sf.first_purchase_at IS NOT NULL THEN 'non_sequential_purchase'
            ELSE 'observed_non_completion'
        END AS outcome_detail,
        sf.device_category,
        sf.first_user_source,
        sf.device_category,
        jsonb_build_object(
            'source', 'ga4_obfuscated_sample_2020_12',
            'total_event_count', sf.total_event_count,
            'page_view_count', sf.page_view_count,
            'has_skipped_stage', sf.has_skipped_stage,
            'has_out_of_order_stage', sf.has_out_of_order_stage,
            'has_funnel_stage_tie', sf.has_funnel_stage_tie
        )
    FROM session_flags sf
    CROSS JOIN target_process tp
    ON CONFLICT (process_id, case_key) DO NOTHING
    RETURNING instance_id, process_id, case_key
),
all_ga4_instances AS (
    SELECT pi.instance_id, pi.process_id, pi.case_key
    FROM process_instances pi
    JOIN target_process tp ON tp.process_id = pi.process_id

    UNION ALL

    SELECT instance_id, process_id, case_key
    FROM upserted_instances
),
sequential_stage_rows AS (
    SELECT sf.case_id, 1 AS stage_order, sf.ts1 AS event_timestamp, 0::NUMERIC(12, 2) AS duration_seconds
    FROM session_flags sf WHERE sf.ts1 IS NOT NULL
    UNION ALL
    SELECT sf.case_id, 2, sf.ts2, ROUND(EXTRACT(EPOCH FROM (sf.ts2 - sf.ts1))::NUMERIC, 2)
    FROM session_flags sf WHERE sf.ts2 IS NOT NULL
    UNION ALL
    SELECT sf.case_id, 3, sf.ts3, ROUND(EXTRACT(EPOCH FROM (sf.ts3 - sf.ts2))::NUMERIC, 2)
    FROM session_flags sf WHERE sf.ts3 IS NOT NULL
    UNION ALL
    SELECT sf.case_id, 4, sf.ts4, ROUND(EXTRACT(EPOCH FROM (sf.ts4 - sf.ts3))::NUMERIC, 2)
    FROM session_flags sf WHERE sf.ts4 IS NOT NULL
    UNION ALL
    SELECT sf.case_id, 5, sf.ts5, ROUND(EXTRACT(EPOCH FROM (sf.ts5 - sf.ts4))::NUMERIC, 2)
    FROM session_flags sf WHERE sf.ts5 IS NOT NULL
)
INSERT INTO stage_events (
    process_id,
    instance_id,
    stage_id,
    event_timestamp,
    duration_seconds,
    attributes
)
SELECT
    inst.process_id,
    inst.instance_id,
    ps.stage_id,
    ssr.event_timestamp,
    ssr.duration_seconds,
    jsonb_build_object('source', 'ga4_derived_sequential', 'stage_order', ssr.stage_order)
FROM sequential_stage_rows ssr
JOIN all_ga4_instances inst
    ON inst.case_key = ssr.case_id
JOIN process_stages ps
    ON ps.process_id = inst.process_id
   AND ps.stage_order = ssr.stage_order
ON CONFLICT (instance_id, stage_id) DO NOTHING;

COMMIT;
