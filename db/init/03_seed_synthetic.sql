-- =============================================================================
-- SYNTHETIC DEVELOPMENT FIXTURES ONLY
-- These records are deterministic synthetic datasets created solely for local
-- testing and demonstration of Unfold. They do not represent real-world data.
-- =============================================================================

BEGIN;

-- 1. Register two generic sequential processes
INSERT INTO processes (process_key, process_name, description, domain_category)
VALUES
    (
        'ecommerce_journey',
        'E-Commerce Customer Journey',
        'Synthetic sequential checkout funnel fixture from session entry to purchase.',
        'Digital Commerce'
    ),
    (
        'recruitment_process',
        'Recruitment Process',
        'Synthetic sequential candidate hiring pipeline fixture from application to hire.',
        'Talent Acquisition'
    )
ON CONFLICT (process_key) DO NOTHING;

-- 2. Register ordered stages for both processes
INSERT INTO process_stages (process_id, stage_order, stage_key, stage_name, is_terminal)
SELECT p.process_id, s.stage_order, s.stage_key, s.stage_name, s.is_terminal
FROM processes p
JOIN (
    VALUES
        ('ecommerce_journey', 1, 'session_start', 'Session Start', FALSE),
        ('ecommerce_journey', 2, 'product_view', 'Product View', FALSE),
        ('ecommerce_journey', 3, 'add_to_cart', 'Add to Cart', FALSE),
        ('ecommerce_journey', 4, 'checkout', 'Checkout', FALSE),
        ('ecommerce_journey', 5, 'purchase', 'Purchase', TRUE),
        ('recruitment_process', 1, 'application', 'Application', FALSE),
        ('recruitment_process', 2, 'screening', 'Screening', FALSE),
        ('recruitment_process', 3, 'interview', 'Interview', FALSE),
        ('recruitment_process', 4, 'offer', 'Offer', FALSE),
        ('recruitment_process', 5, 'hiring', 'Hiring', TRUE)
) AS s(process_key, stage_order, stage_key, stage_name, is_terminal)
    ON s.process_key = p.process_key
ON CONFLICT (process_id, stage_order) DO NOTHING;

-- 3. Deterministic synthetic cohorts for Process A: E-Commerce Customer Journey (120 cohorts)
--    Stage funnel distribution:
--    1 Session Start: 120 | 2 Product View: 96 | 3 Add to Cart: 54 | 4 Checkout: 36 | 5 Purchase: 27
WITH ecom_cohorts AS (
    SELECT
        g AS seq_num,
        (SELECT process_id FROM processes WHERE process_key = 'ecommerce_journey') AS process_id,
        'ECOM-' || LPAD(g::TEXT, 4, '0') AS case_key,
        (
            TIMESTAMPTZ '2026-12-01 08:00:00+00'
            + (((g - 1) % 8) * INTERVAL '1 day')
            + (((g - 1) % 12) * INTERVAL '45 minutes')
        ) AS cohort_started_at,
        CASE
            WHEN g <= 27 THEN 5
            WHEN g <= 36 THEN 4
            WHEN g <= 54 THEN 3
            WHEN g <= 96 THEN 2
            ELSE 1
        END AS max_stage,
        CASE
            WHEN g <= 27 THEN 'completed'
            WHEN g IN (54, 96) THEN 'in_progress'
            ELSE 'dropped_off'
        END AS outcome,
        (ARRAY['EU', 'NA', 'TR', 'APAC'])[1 + ((g - 1) % 4)] AS segment_region,
        (ARRAY['Web', 'Mobile', 'App'])[1 + ((g - 1) % 3)] AS segment_channel,
        (ARRAY['Standard', 'Premium'])[1 + ((g - 1) % 2)] AS segment_tier,
        (45 + ((g * 7) % 90)) AS step2_sec,
        (90 + ((g * 13) % 180)) AS step3_sec,
        (120 + ((g * 17) % 210)) AS step4_sec,
        (60 + ((g * 11) % 150)) AS step5_sec
    FROM generate_series(1, 120) AS g
),
inserted_ecom_instances AS (
    INSERT INTO process_instances (
        process_id,
        case_key,
        cohort_started_at,
        completed_at,
        outcome,
        segment_region,
        segment_channel,
        segment_tier,
        metadata
    )
    SELECT
        ec.process_id,
        ec.case_key,
        ec.cohort_started_at,
        CASE
            WHEN ec.outcome = 'completed' THEN
                ec.cohort_started_at
                + make_interval(secs => (ec.step2_sec + ec.step3_sec + ec.step4_sec + ec.step5_sec))
            ELSE NULL
        END AS completed_at,
        ec.outcome,
        ec.segment_region,
        ec.segment_channel,
        ec.segment_tier,
        jsonb_build_object('fixture', 'synthetic_phase2', 'seq', ec.seq_num)
    FROM ecom_cohorts ec
    ON CONFLICT (process_id, case_key) DO NOTHING
    RETURNING instance_id, process_id, case_key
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
    iei.process_id,
    iei.instance_id,
    ps.stage_id,
    CASE ps.stage_order
        WHEN 1 THEN ec.cohort_started_at
        WHEN 2 THEN ec.cohort_started_at + make_interval(secs => ec.step2_sec)
        WHEN 3 THEN ec.cohort_started_at + make_interval(secs => ec.step2_sec + ec.step3_sec)
        WHEN 4 THEN ec.cohort_started_at + make_interval(secs => ec.step2_sec + ec.step3_sec + ec.step4_sec)
        WHEN 5 THEN ec.cohort_started_at + make_interval(secs => ec.step2_sec + ec.step3_sec + ec.step4_sec + ec.step5_sec)
    END AS event_timestamp,
    CASE ps.stage_order
        WHEN 1 THEN 0::NUMERIC(12, 2)
        WHEN 2 THEN ec.step2_sec::NUMERIC(12, 2)
        WHEN 3 THEN ec.step3_sec::NUMERIC(12, 2)
        WHEN 4 THEN ec.step4_sec::NUMERIC(12, 2)
        WHEN 5 THEN ec.step5_sec::NUMERIC(12, 2)
    END AS duration_seconds,
    jsonb_build_object('synthetic', TRUE, 'stage_order', ps.stage_order)
FROM inserted_ecom_instances iei
JOIN ecom_cohorts ec
    ON ec.case_key = iei.case_key
    AND ec.process_id = iei.process_id
JOIN process_stages ps
    ON ps.process_id = iei.process_id
    AND ps.stage_order <= ec.max_stage
ON CONFLICT (instance_id, stage_id) DO NOTHING;

-- 4. Deterministic synthetic cohorts for Process B: Recruitment Process (80 cohorts)
--    Stage funnel distribution:
--    1 Application: 80 | 2 Screening: 52 | 3 Interview: 26 | 4 Offer: 18 | 5 Hiring: 15
WITH rec_cohorts AS (
    SELECT
        g AS seq_num,
        (SELECT process_id FROM processes WHERE process_key = 'recruitment_process') AS process_id,
        'REC-' || LPAD(g::TEXT, 4, '0') AS case_key,
        (
            TIMESTAMPTZ '2026-12-01 09:00:00+00'
            + (((g - 1) % 8) * INTERVAL '1 day')
            + (((g - 1) % 10) * INTERVAL '50 minutes')
        ) AS cohort_started_at,
        CASE
            WHEN g <= 15 THEN 5
            WHEN g <= 18 THEN 4
            WHEN g <= 26 THEN 3
            WHEN g <= 52 THEN 2
            ELSE 1
        END AS max_stage,
        CASE
            WHEN g <= 15 THEN 'completed'
            WHEN g IN (26, 52) THEN 'in_progress'
            ELSE 'dropped_off'
        END AS outcome,
        (ARRAY['TR', 'EU', 'NA'])[1 + ((g - 1) % 3)] AS segment_region,
        (ARRAY['Direct', 'Referral', 'Career Portal'])[1 + ((g - 1) % 3)] AS segment_channel,
        (ARRAY['Engineering', 'Product', 'Analytics'])[1 + ((g - 1) % 3)] AS segment_tier,
        (1800 + ((g * 300) % 5400)) AS step2_sec,
        (7200 + ((g * 900) % 14400)) AS step3_sec,
        (3600 + ((g * 600) % 10800)) AS step4_sec,
        (5400 + ((g * 450) % 9000)) AS step5_sec
    FROM generate_series(1, 80) AS g
),
inserted_rec_instances AS (
    INSERT INTO process_instances (
        process_id,
        case_key,
        cohort_started_at,
        completed_at,
        outcome,
        segment_region,
        segment_channel,
        segment_tier,
        metadata
    )
    SELECT
        rc.process_id,
        rc.case_key,
        rc.cohort_started_at,
        CASE
            WHEN rc.outcome = 'completed' THEN
                rc.cohort_started_at
                + make_interval(secs => (rc.step2_sec + rc.step3_sec + rc.step4_sec + rc.step5_sec))
            ELSE NULL
        END AS completed_at,
        rc.outcome,
        rc.segment_region,
        rc.segment_channel,
        rc.segment_tier,
        jsonb_build_object('fixture', 'synthetic_phase2', 'seq', rc.seq_num)
    FROM rec_cohorts rc
    ON CONFLICT (process_id, case_key) DO NOTHING
    RETURNING instance_id, process_id, case_key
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
    iri.process_id,
    iri.instance_id,
    ps.stage_id,
    CASE ps.stage_order
        WHEN 1 THEN rc.cohort_started_at
        WHEN 2 THEN rc.cohort_started_at + make_interval(secs => rc.step2_sec)
        WHEN 3 THEN rc.cohort_started_at + make_interval(secs => rc.step2_sec + rc.step3_sec)
        WHEN 4 THEN rc.cohort_started_at + make_interval(secs => rc.step2_sec + rc.step3_sec + rc.step4_sec)
        WHEN 5 THEN rc.cohort_started_at + make_interval(secs => rc.step2_sec + rc.step3_sec + rc.step4_sec + rc.step5_sec)
    END AS event_timestamp,
    CASE ps.stage_order
        WHEN 1 THEN 0::NUMERIC(12, 2)
        WHEN 2 THEN rc.step2_sec::NUMERIC(12, 2)
        WHEN 3 THEN rc.step3_sec::NUMERIC(12, 2)
        WHEN 4 THEN rc.step4_sec::NUMERIC(12, 2)
        WHEN 5 THEN rc.step5_sec::NUMERIC(12, 2)
    END AS duration_seconds,
    jsonb_build_object('synthetic', TRUE, 'stage_order', ps.stage_order)
FROM inserted_rec_instances iri
JOIN rec_cohorts rc
    ON rc.case_key = iri.case_key
    AND rc.process_id = iri.process_id
JOIN process_stages ps
    ON ps.process_id = iri.process_id
    AND ps.stage_order <= rc.max_stage
ON CONFLICT (instance_id, stage_id) DO NOTHING;

COMMIT;
