-- =========================================================================
-- NIRIKSHAN Flyway V8: Bulk AI Verification Jobs, Results, Findings & Routing
-- Preserves V1-V7 unchanged.
-- =========================================================================

CREATE TABLE IF NOT EXISTS bulk_verification_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_reference VARCHAR(64) NOT NULL UNIQUE,
    batch_id UUID REFERENCES source_import_batches(id),
    source_system VARCHAR(120) NOT NULL DEFAULT 'EXTERNAL_DATASET_UPLOAD',
    file_name VARCHAR(255) NOT NULL,
    file_format VARCHAR(16) NOT NULL,
    file_checksum VARCHAR(128),
    is_sandbox_demo BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
    total_records INT NOT NULL DEFAULT 0,
    eligible_records INT NOT NULL DEFAULT 0,
    processed_records INT NOT NULL DEFAULT 0,
    no_anomaly_count INT NOT NULL DEFAULT 0,
    anomaly_count INT NOT NULL DEFAULT 0,
    duplicate_group_count INT NOT NULL DEFAULT 0,
    delay_risk_count INT NOT NULL DEFAULT 0,
    progress_mismatch_count INT NOT NULL DEFAULT 0,
    visual_mismatch_count INT NOT NULL DEFAULT 0,
    insufficient_data_count INT NOT NULL DEFAULT 0,
    human_review_count INT NOT NULL DEFAULT 0,
    failed_records INT NOT NULL DEFAULT 0,
    created_by VARCHAR(128) NOT NULL,
    created_role VARCHAR(64) NOT NULL,
    error_summary TEXT,
    started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_bulk_jobs_status ON bulk_verification_jobs (status, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_bulk_jobs_checksum ON bulk_verification_jobs (file_checksum);

CREATE TABLE IF NOT EXISTS bulk_verification_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES bulk_verification_jobs(id) ON DELETE CASCADE,
    project_id UUID REFERENCES projects(id),
    work_code VARCHAR(120) NOT NULL,
    project_title VARCHAR(300) NOT NULL,
    district VARCHAR(100),
    state VARCHAR(100),
    work_category VARCHAR(64),
    verification_status VARCHAR(64) NOT NULL,
    verification_priority_score NUMERIC(6, 2),
    data_completeness_index NUMERIC(5, 4),
    findings_count INT NOT NULL DEFAULT 0,
    findings_json TEXT,
    engine_statuses_json TEXT,
    review_status VARCHAR(48) NOT NULL DEFAULT 'PENDING_REVIEW',
    reviewed_by VARCHAR(128),
    reviewer_remarks TEXT,
    assigned_inspector_ref VARCHAR(128),
    reviewed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bulk_results_job ON bulk_verification_results (job_id, verification_status);
CREATE INDEX IF NOT EXISTS idx_bulk_results_dist ON bulk_verification_results (district, state, review_status);

CREATE TABLE IF NOT EXISTS bulk_verification_findings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES bulk_verification_jobs(id) ON DELETE CASCADE,
    result_id UUID NOT NULL REFERENCES bulk_verification_results(id) ON DELETE CASCADE,
    work_code VARCHAR(120) NOT NULL,
    project_title VARCHAR(300) NOT NULL,
    district VARCHAR(100),
    state VARCHAR(100),
    work_category VARCHAR(64),
    engine_name VARCHAR(64) NOT NULL,
    finding_category VARCHAR(64) NOT NULL,
    explanation TEXT NOT NULL,
    supporting_inputs_json TEXT,
    evidence_refs TEXT,
    confidence NUMERIC(5, 4),
    missing_information TEXT,
    recommended_action TEXT,
    review_status VARCHAR(48) NOT NULL DEFAULT 'PENDING_REVIEW',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bulk_findings_job ON bulk_verification_findings (job_id, engine_name);
CREATE INDEX IF NOT EXISTS idx_bulk_findings_dist ON bulk_verification_findings (district, state, review_status);
