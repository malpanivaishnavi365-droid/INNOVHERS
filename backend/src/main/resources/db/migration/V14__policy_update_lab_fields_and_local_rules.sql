-- ==============================================================================
-- V14: HackFusion 4.0 Live Policy Update Lab
-- Supports V2/V3/V4 local_rules.csv, fields.csv, evidence_mode, escalation_hours,
-- and immutable policy version audit logging. Preserves V1 history rows.
-- ==============================================================================

ALTER TABLE grievance_category_registry
    ADD COLUMN IF NOT EXISTS required_fields TEXT,
    ADD COLUMN IF NOT EXISTS evidence_mode VARCHAR(32) NOT NULL DEFAULT 'original_rules',
    ADD COLUMN IF NOT EXISTS escalation_hours VARCHAR(32) NOT NULL DEFAULT '24|12';

CREATE TABLE IF NOT EXISTS policy_local_rules (
    id              UUID PRIMARY KEY,
    version_id      VARCHAR(64) NOT NULL,
    category_id     VARCHAR(16) NOT NULL,
    taluka          VARCHAR(120) NOT NULL,
    department_id   VARCHAR(16) NOT NULL,
    sla_days        INT NOT NULL CHECK (sla_days > 0),
    require_review  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_policy_local_rule UNIQUE (version_id, category_id, taluka)
);

CREATE INDEX IF NOT EXISTS idx_policy_local_rules_lookup
    ON policy_local_rules (category_id, taluka);

CREATE TABLE IF NOT EXISTS policy_field_definitions (
    id              UUID PRIMARY KEY,
    version_id      VARCHAR(64) NOT NULL,
    field_id        VARCHAR(64) NOT NULL,
    prompt          TEXT NOT NULL,
    field_type      VARCHAR(24) NOT NULL,
    constraint_expr TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_policy_field_def UNIQUE (version_id, field_id)
);

CREATE TABLE IF NOT EXISTS policy_version_audit_log (
    id                   UUID PRIMARY KEY,
    version_id           VARCHAR(64) NOT NULL,
    event_type           VARCHAR(32) NOT NULL,
    actor_id             VARCHAR(120) NOT NULL,
    active_version_after VARCHAR(64),
    checksum             VARCHAR(64),
    error_count          INT NOT NULL DEFAULT 0,
    errors_json          JSONB,
    message              TEXT NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
