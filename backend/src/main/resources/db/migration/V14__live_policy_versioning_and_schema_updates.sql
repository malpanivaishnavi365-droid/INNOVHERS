-- ==============================================================================
-- NIRIKSHAN V14: Extension 1 — Live Policy Versioning, Schema Snapshots,
-- Local Rules, Intake Field Definitions, Policy Audit Trail, and Grievance
-- Policy Pinning.
--
-- NON-DESTRUCTIVE: Strictly additive. Preserves all V1-V13 tables and data.
-- ==============================================================================

-- 1. Versioned Policy Registry
CREATE TABLE IF NOT EXISTS policy_versions (
    version_id VARCHAR(64) PRIMARY KEY,
    version_number INTEGER NOT NULL UNIQUE,
    status VARCHAR(32) NOT NULL,
    source_origin VARCHAR(64) NOT NULL DEFAULT 'ADMIN_UI',
    checksum_sha256 VARCHAR(64) NOT NULL,
    departments_count INTEGER NOT NULL DEFAULT 0,
    categories_count INTEGER NOT NULL DEFAULT 0,
    local_rules_count INTEGER NOT NULL DEFAULT 0,
    fields_count INTEGER NOT NULL DEFAULT 0,
    validation_report JSONB,
    notes TEXT,
    created_by VARCHAR(120) NOT NULL DEFAULT 'SYSTEM',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    validated_at TIMESTAMPTZ,
    published_by VARCHAR(120),
    published_at TIMESTAMPTZ,
    superseded_at TIMESTAMPTZ,
    rolled_back_from_version VARCHAR(64)
);

-- Enforce at most ONE PUBLISHED policy version at any time
CREATE UNIQUE INDEX IF NOT EXISTS uq_policy_versions_single_published
    ON policy_versions ((1))
    WHERE status = 'PUBLISHED';

CREATE INDEX IF NOT EXISTS idx_policy_versions_status_num
    ON policy_versions (status, version_number DESC);

-- 2. Per-version Department Snapshots
CREATE TABLE IF NOT EXISTS policy_department_snapshots (
    version_id VARCHAR(64) NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
    department_id VARCHAR(64) NOT NULL,
    department_name VARCHAR(200) NOT NULL,
    service_scope TEXT,
    jurisdiction_type VARCHAR(64),
    jurisdiction_mapping TEXT,
    contact_email_demo VARCHAR(150),
    contact_channel VARCHAR(64),
    mock_webhook_id VARCHAR(64),
    is_real_contact BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT,
    PRIMARY KEY (version_id, department_id)
);

-- 3. Per-version Grievance Category Master Snapshots
CREATE TABLE IF NOT EXISTS policy_category_snapshots (
    version_id VARCHAR(64) NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
    category_id VARCHAR(16) NOT NULL,
    category_name VARCHAR(128) NOT NULL,
    subcategory VARCHAR(255) NOT NULL,
    responsible_department_id VARCHAR(64) NOT NULL,
    responsible_department VARCHAR(200),
    default_assignee VARCHAR(160),
    sla_days INTEGER NOT NULL,
    sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    identity_hiding BOOLEAN NOT NULL DEFAULT FALSE,
    default_priority VARCHAR(24) NOT NULL,
    auto_resolution_allowed BOOLEAN NOT NULL DEFAULT FALSE,
    policy_note TEXT,
    required_fields TEXT,
    evidence_mode VARCHAR(32),
    escalation_hours VARCHAR(32),
    PRIMARY KEY (version_id, category_id)
);

-- 4. Per-version Taluka Local Rule Snapshots
CREATE TABLE IF NOT EXISTS policy_local_rule_snapshots (
    version_id VARCHAR(64) NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
    category_id VARCHAR(16) NOT NULL,
    taluka VARCHAR(128) NOT NULL,
    department_id VARCHAR(64) NOT NULL,
    sla_days INTEGER NOT NULL,
    require_review BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (version_id, category_id, taluka)
);

-- 5. Per-version Dynamic Intake Field Snapshots
CREATE TABLE IF NOT EXISTS policy_field_snapshots (
    version_id VARCHAR(64) NOT NULL REFERENCES policy_versions(version_id) ON DELETE CASCADE,
    field_id VARCHAR(64) NOT NULL,
    prompt VARCHAR(255) NOT NULL,
    field_type VARCHAR(32) NOT NULL,
    constraint_expr VARCHAR(255),
    PRIMARY KEY (version_id, field_id)
);

-- 6. Policy Change & Activation Audit Trail
CREATE TABLE IF NOT EXISTS policy_audit_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    version_id VARCHAR(64) NOT NULL,
    action VARCHAR(64) NOT NULL,
    actor_id VARCHAR(120) NOT NULL,
    actor_role VARCHAR(64) NOT NULL,
    previous_active_version VARCHAR(64),
    new_active_version VARCHAR(64),
    details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_policy_audit_version_time
    ON policy_audit_events (version_id, created_at DESC);

-- 7. Pin active policy version & dynamic policy metadata on grievances (additive only)
ALTER TABLE citizen_development_requests
    ADD COLUMN IF NOT EXISTS policy_version_id VARCHAR(64),
    ADD COLUMN IF NOT EXISTS intake_answers_json JSONB,
    ADD COLUMN IF NOT EXISTS missing_or_invalid_fields TEXT,
    ADD COLUMN IF NOT EXISTS evidence_mode VARCHAR(32),
    ADD COLUMN IF NOT EXISTS escalation_hours_spec VARCHAR(32),
    ADD COLUMN IF NOT EXISTS escalation_level INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS escalation_timer_started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS escalation_deadline_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS human_intervention_flagged BOOLEAN NOT NULL DEFAULT FALSE;

-- 8. Additive policy metadata columns on active category registry
ALTER TABLE grievance_category_registry
    ADD COLUMN IF NOT EXISTS required_fields TEXT,
    ADD COLUMN IF NOT EXISTS evidence_mode VARCHAR(32),
    ADD COLUMN IF NOT EXISTS escalation_hours VARCHAR(32);
