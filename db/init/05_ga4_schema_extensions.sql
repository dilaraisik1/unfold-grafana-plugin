-- Unfold — Predictive Process Intelligence
-- Phase 3: Idempotent schema extensions for real-world GA4 event logs

BEGIN;

-- 1. Extend process_instances with user_id, device_category, first_user_source,
--    and observed non-completion outcome classification
ALTER TABLE process_instances
    ADD COLUMN IF NOT EXISTS user_id TEXT,
    ADD COLUMN IF NOT EXISTS device_category TEXT,
    ADD COLUMN IF NOT EXISTS first_user_source TEXT,
    ADD COLUMN IF NOT EXISTS outcome_detail TEXT;

-- Expand outcome CHECK constraint to distinguish observed non-completion from confirmed abandonment
ALTER TABLE process_instances
    DROP CONSTRAINT IF EXISTS process_instances_outcome_check;

ALTER TABLE process_instances
    ADD CONSTRAINT process_instances_outcome_check
    CHECK (outcome IN ('completed', 'dropped_off', 'in_progress', 'observed_non_completion'));

CREATE INDEX IF NOT EXISTS idx_process_instances_user
    ON process_instances (process_id, user_id);

CREATE INDEX IF NOT EXISTS idx_process_instances_device_source
    ON process_instances (process_id, device_category, first_user_source);

-- 2. Raw GA4 event storage kept separate from derived funnel records.
--    Preserves all observed events including page_view and timestamp ties.
CREATE TABLE IF NOT EXISTS raw_ga4_events (
    raw_event_id BIGSERIAL PRIMARY KEY,
    user_id TEXT NOT NULL,
    case_id TEXT NOT NULL,
    event_time TIMESTAMPTZ NOT NULL,
    event_name TEXT NOT NULL,
    device_category TEXT NOT NULL,
    first_user_source TEXT NOT NULL,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_raw_ga4_events_natural UNIQUE (case_id, event_time, event_name, user_id)
);

CREATE INDEX IF NOT EXISTS idx_raw_ga4_events_case_time
    ON raw_ga4_events (case_id, event_time, event_name);

CREATE INDEX IF NOT EXISTS idx_raw_ga4_events_event_time
    ON raw_ga4_events (event_name, event_time);

CREATE INDEX IF NOT EXISTS idx_raw_ga4_events_user_time
    ON raw_ga4_events (user_id, event_time);

COMMIT;
