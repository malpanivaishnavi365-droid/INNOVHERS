-- Extension 07: Reopening and Escalating Missed Deadlines
-- Additive migration only. Preserves V1-V19 and all existing grievance records.

ALTER TABLE citizen_development_requests
    ADD COLUMN IF NOT EXISTS current_escalation_tier VARCHAR(48) NOT NULL DEFAULT 'DUTY_OFFICER',
    ADD COLUMN IF NOT EXISTS escalation_owner_ref VARCHAR(128),
    ADD COLUMN IF NOT EXISTS escalation_owner_role VARCHAR(64),
    ADD COLUMN IF NOT EXISTS human_intervention_reason TEXT;

CREATE TABLE IF NOT EXISTS grievance_escalation_events (
    id UUID PRIMARY KEY,
    request_id UUID NOT NULL REFERENCES citizen_development_requests(id) ON DELETE CASCADE,
    reference_id VARCHAR(64) NOT NULL,
    previous_owner VARCHAR(128),
    new_owner VARCHAR(128) NOT NULL,
    previous_level VARCHAR(48) NOT NULL,
    new_level VARCHAR(48) NOT NULL,
    trigger_type VARCHAR(32) NOT NULL,
    trigger_reason TEXT NOT NULL,
    previous_deadline TIMESTAMPTZ,
    new_deadline TIMESTAMPTZ,
    triggered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actor VARCHAR(128) NOT NULL,
    notification_status VARCHAR(48) NOT NULL DEFAULT 'DISPATCHED',
    human_review_status VARCHAR(48) NOT NULL DEFAULT 'NOT_REQUIRED',
    idempotency_key VARCHAR(180) NOT NULL UNIQUE
);

CREATE INDEX IF NOT EXISTS idx_gee_request_triggered
    ON grievance_escalation_events (request_id, triggered_at ASC);

CREATE INDEX IF NOT EXISTS idx_gee_ref_triggered
    ON grievance_escalation_events (reference_id, triggered_at ASC);
