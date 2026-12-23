-- Unfold — Predictive Process Intelligence
-- Phase 2: Relational schema for reusable sequential process analytics

BEGIN;

CREATE TABLE IF NOT EXISTS processes (
    process_id BIGSERIAL PRIMARY KEY,
    process_key TEXT NOT NULL UNIQUE,
    process_name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    domain_category TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS process_stages (
    stage_id BIGSERIAL PRIMARY KEY,
    process_id BIGINT NOT NULL REFERENCES processes(process_id) ON DELETE CASCADE,
    stage_order INTEGER NOT NULL CHECK (stage_order >= 1),
    stage_key TEXT NOT NULL,
    stage_name TEXT NOT NULL,
    is_terminal BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_process_stages_order UNIQUE (process_id, stage_order),
    CONSTRAINT uq_process_stages_key UNIQUE (process_id, stage_key),
    CONSTRAINT uq_process_stages_name UNIQUE (process_id, stage_name),
    CONSTRAINT uq_process_stages_process_stage UNIQUE (process_id, stage_id)
);

CREATE TABLE IF NOT EXISTS process_instances (
    instance_id BIGSERIAL PRIMARY KEY,
    process_id BIGINT NOT NULL REFERENCES processes(process_id) ON DELETE CASCADE,
    case_key TEXT NOT NULL,
    cohort_started_at TIMESTAMPTZ NOT NULL,
    completed_at TIMESTAMPTZ,
    outcome TEXT NOT NULL CHECK (outcome IN ('completed', 'dropped_off', 'in_progress')),
    segment_region TEXT,
    segment_channel TEXT,
    segment_tier TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_process_instances_case UNIQUE (process_id, case_key),
    CONSTRAINT uq_process_instances_process_instance UNIQUE (process_id, instance_id),
    CONSTRAINT chk_process_instances_completion_order CHECK (
        completed_at IS NULL OR completed_at >= cohort_started_at
    ),
    CONSTRAINT chk_process_instances_completed_ts CHECK (
        (outcome = 'completed' AND completed_at IS NOT NULL)
        OR (outcome <> 'completed' AND completed_at IS NULL)
    )
);

CREATE TABLE IF NOT EXISTS stage_events (
    event_id BIGSERIAL PRIMARY KEY,
    process_id BIGINT NOT NULL,
    instance_id BIGINT NOT NULL,
    stage_id BIGINT NOT NULL,
    event_timestamp TIMESTAMPTZ NOT NULL,
    duration_seconds NUMERIC(12, 2) CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT fk_stage_events_instance
        FOREIGN KEY (process_id, instance_id)
        REFERENCES process_instances(process_id, instance_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_stage_events_stage
        FOREIGN KEY (process_id, stage_id)
        REFERENCES process_stages(process_id, stage_id)
        ON DELETE RESTRICT,
    CONSTRAINT uq_stage_events_instance_stage UNIQUE (instance_id, stage_id)
);

CREATE INDEX IF NOT EXISTS idx_process_stages_process_order
    ON process_stages (process_id, stage_order);

CREATE INDEX IF NOT EXISTS idx_process_instances_process_cohort
    ON process_instances (process_id, cohort_started_at);

CREATE INDEX IF NOT EXISTS idx_process_instances_outcome
    ON process_instances (process_id, outcome);

CREATE INDEX IF NOT EXISTS idx_process_instances_segments
    ON process_instances (process_id, segment_channel, segment_region);

CREATE INDEX IF NOT EXISTS idx_stage_events_process_stage_time
    ON stage_events (process_id, stage_id, event_timestamp);

CREATE INDEX IF NOT EXISTS idx_stage_events_instance_time
    ON stage_events (instance_id, event_timestamp);

COMMIT;
