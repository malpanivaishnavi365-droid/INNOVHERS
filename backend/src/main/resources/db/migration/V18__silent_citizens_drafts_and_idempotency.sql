-- Extension 05: Silent Citizens and Poor Connectivity
-- Additive migration only. Preserves V1-V17 and all existing grievance data.

ALTER TABLE citizen_development_requests
    ADD COLUMN IF NOT EXISTS client_submission_id VARCHAR(128),
    ADD COLUMN IF NOT EXISTS followup_attention_required BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS followup_attention_reason TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_cdr_client_submission_id
    ON citizen_development_requests (client_submission_id)
    WHERE client_submission_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS citizen_complaint_drafts (
    id UUID PRIMARY KEY,
    citizen_account_id UUID NOT NULL REFERENCES citizen_accounts(id) ON DELETE CASCADE,
    title VARCHAR(300),
    category VARCHAR(64),
    category_id VARCHAR(16),
    subcategory VARCHAR(255),
    state VARCHAR(100),
    district VARCHAR(100),
    block_taluka VARCHAR(100),
    gram_panchayat VARCHAR(150),
    village_locality VARCHAR(150),
    description TEXT,
    reason_for_need TEXT,
    estimated_people_affected INTEGER,
    latitude NUMERIC(9, 6),
    longitude NUMERIC(9, 6),
    answers_json TEXT,
    attachment_meta_json TEXT,
    draft_status VARCHAR(32) NOT NULL DEFAULT 'DRAFT',
    client_submission_id VARCHAR(128),
    last_saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ccd_citizen_updated
    ON citizen_complaint_drafts (citizen_account_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS citizen_followup_requests (
    id UUID PRIMARY KEY,
    request_id UUID NOT NULL REFERENCES citizen_development_requests(id) ON DELETE CASCADE,
    reference_id VARCHAR(64) NOT NULL,
    requested_by_actor VARCHAR(128) NOT NULL,
    requested_by_role VARCHAR(64) NOT NULL,
    reason TEXT NOT NULL,
    request_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reminder_due_at TIMESTAMPTZ NOT NULL,
    response_deadline_at TIMESTAMPTZ NOT NULL,
    reminder_sent_at TIMESTAMPTZ,
    reminder_count INTEGER NOT NULL DEFAULT 0,
    response_status VARCHAR(48) NOT NULL DEFAULT 'AWAITING_CITIZEN_RESPONSE',
    citizen_response_text TEXT,
    citizen_responded_at TIMESTAMPTZ,
    escalated_for_attention BOOLEAN NOT NULL DEFAULT FALSE,
    escalation_reason TEXT,
    escalated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cfr_request_created
    ON citizen_followup_requests (request_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cfr_status_deadlines
    ON citizen_followup_requests (response_status, reminder_due_at, response_deadline_at);
