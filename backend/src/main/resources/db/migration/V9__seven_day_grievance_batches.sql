-- =========================================================================
-- NIRIKSHAN Flyway V9: Automatic 7-Day Grievance Batching & AI Processing
-- Adds grievance_batches and grievance_batch_items without modifying V1-V8.
-- Guarantees single-batch inclusion per complaint, private file metadata,
-- retry/recovery state, and AI + inspector routing outcomes.
-- =========================================================================

CREATE TABLE IF NOT EXISTS grievance_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_number INT NOT NULL UNIQUE,
    batch_code VARCHAR(32) NOT NULL UNIQUE,
    period_start TIMESTAMP WITH TIME ZONE NOT NULL,
    period_end TIMESTAMP WITH TIME ZONE NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'COLLECTING',
    record_count INT NOT NULL DEFAULT 0,
    processed_count INT NOT NULL DEFAULT 0,
    retry_count INT NOT NULL DEFAULT 0,
    file_format VARCHAR(16) NOT NULL DEFAULT 'CSV',
    temp_file_path VARCHAR(512),
    file_checksum VARCHAR(64),
    closed_at TIMESTAMP WITH TIME ZONE,
    processed_at TIMESTAMP WITH TIME ZONE,
    last_error TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_grievance_batches_status_end
    ON grievance_batches (status, period_end);

CREATE TABLE IF NOT EXISTS grievance_batch_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES grievance_batches(id) ON DELETE CASCADE,
    request_id UUID NOT NULL UNIQUE REFERENCES citizen_development_requests(id) ON DELETE CASCADE,
    reference_id VARCHAR(64) NOT NULL,
    included_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ai_processed BOOLEAN NOT NULL DEFAULT FALSE,
    ai_category VARCHAR(64),
    ai_validation_status VARCHAR(48),
    ai_priority VARCHAR(24),
    ai_sensitivity_flag BOOLEAN NOT NULL DEFAULT FALSE,
    ai_duplicate_group_code VARCHAR(64),
    ai_recommended_department VARCHAR(64),
    ai_summary TEXT,
    routed_inspector_ref VARCHAR(128),
    routing_status VARCHAR(48),
    routing_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_grievance_batch_items_batch
    ON grievance_batch_items (batch_id, ai_processed);

ALTER TABLE citizen_development_requests
    ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES grievance_batches(id),
    ADD COLUMN IF NOT EXISTS ai_verification_summary TEXT,
    ADD COLUMN IF NOT EXISTS routed_inspector_ref VARCHAR(128);

CREATE INDEX IF NOT EXISTS idx_cdr_batch_id
    ON citizen_development_requests (batch_id);
