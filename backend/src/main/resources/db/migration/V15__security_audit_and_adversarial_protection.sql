-- ==============================================================================
-- NIRIKSHAN V15: Extension 02 — Security Audit Events for Adversarial Inputs,
-- Prompt Injection Detection, Tool Authorization Denials, and PII Protection.
--
-- NON-DESTRUCTIVE: Strictly additive. Preserves all V1-V14 tables and data.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS security_audit_events (
    event_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    attack_category VARCHAR(128) NOT NULL,
    severity VARCHAR(24) NOT NULL,
    source_channel VARCHAR(64) NOT NULL,
    detection_outcome VARCHAR(32) NOT NULL,
    grievance_reference VARCHAR(64),
    attempted_action VARCHAR(128),
    authorization_decision VARCHAR(32) NOT NULL,
    principal_id VARCHAR(120) NOT NULL DEFAULT 'ANONYMOUS',
    principal_role VARCHAR(64) NOT NULL DEFAULT 'ROLE_GUEST',
    sanitized_explanation TEXT NOT NULL,
    evidence_hash VARCHAR(64)
);

CREATE INDEX IF NOT EXISTS idx_security_audit_created_at
    ON security_audit_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_audit_outcome_sev
    ON security_audit_events (detection_outcome, severity);

CREATE INDEX IF NOT EXISTS idx_security_audit_grievance_ref
    ON security_audit_events (grievance_reference);
