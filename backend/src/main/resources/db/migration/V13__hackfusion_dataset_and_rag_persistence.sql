-- ==============================================================================
-- NIRIKSHAN V13: HackFusion Citizen Portal Dataset Ingestion, Persistent Vector
-- RAG Storage (pgvector-free DOUBLE PRECISION[] fallback), and Simulated Dept
-- Notifications.
--
-- NON-DESTRUCTIVE: Strictly additive. Preserves all V1-V12 tables and data.
-- ==============================================================================

-- 1. Enrich departments with department_directory.csv metadata (additive only)
ALTER TABLE departments
    ADD COLUMN IF NOT EXISTS service_scope TEXT,
    ADD COLUMN IF NOT EXISTS jurisdiction_type VARCHAR(64),
    ADD COLUMN IF NOT EXISTS jurisdiction_mapping TEXT,
    ADD COLUMN IF NOT EXISTS contact_email_demo VARCHAR(150),
    ADD COLUMN IF NOT EXISTS contact_channel VARCHAR(64),
    ADD COLUMN IF NOT EXISTS mock_webhook_id VARCHAR(64),
    ADD COLUMN IF NOT EXISTS is_real_contact BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS notes TEXT;

-- 2. Historical grievance cases from mock_grievance_history.csv (SYNTHETIC_DEMO)
CREATE TABLE IF NOT EXISTS historical_grievance_cases (
    grievance_id VARCHAR(32) PRIMARY KEY,
    complaint_text TEXT NOT NULL,
    category_id VARCHAR(4) NOT NULL REFERENCES grievance_category_registry(category_id),
    category VARCHAR(64) NOT NULL,
    subcategory VARCHAR(255) NOT NULL,
    department_id VARCHAR(64) NOT NULL REFERENCES departments(code),
    broad_location_taluka VARCHAR(128),
    broad_location_locality VARCHAR(160),
    submission_date DATE,
    resolution_date DATE,
    status VARCHAR(32) NOT NULL,
    resolution_text TEXT,
    citizen_feedback VARCHAR(64),
    priority VARCHAR(32) NOT NULL,
    sla_days INTEGER NOT NULL,
    sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    identity_hiding BOOLEAN NOT NULL DEFAULT FALSE,
    resolution_actor VARCHAR(64),
    ai_auto_closed BOOLEAN NOT NULL DEFAULT FALSE,
    data_origin VARCHAR(32) NOT NULL DEFAULT 'SYNTHETIC_DEMO',
    embedding_384 DOUBLE PRECISION[],
    embedding_dim INTEGER NOT NULL DEFAULT 384,
    dataset_version VARCHAR(64) NOT NULL DEFAULT 'HACKFUSION_V1',
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hist_grievance_cat ON historical_grievance_cases (category_id, category);
CREATE INDEX IF NOT EXISTS idx_hist_grievance_dept ON historical_grievance_cases (department_id);
CREATE INDEX IF NOT EXISTS idx_hist_grievance_taluka ON historical_grievance_cases (broad_location_taluka);
CREATE INDEX IF NOT EXISTS idx_hist_grievance_origin ON historical_grievance_cases (data_origin);
CREATE INDEX IF NOT EXISTS idx_hist_grievance_ver ON historical_grievance_cases (dataset_version);

-- 3. Persistent 384d vector column on citizen_development_requests for DB-backed RAG
ALTER TABLE citizen_development_requests
    ADD COLUMN IF NOT EXISTS embedding_384 DOUBLE PRECISION[],
    ADD COLUMN IF NOT EXISTS embedding_dim INTEGER NOT NULL DEFAULT 384;

-- 4. Idempotent dataset ingestion audit log
CREATE TABLE IF NOT EXISTS dataset_ingestion_runs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dataset_name VARCHAR(64) NOT NULL,
    checksum_sha256 VARCHAR(64) NOT NULL,
    rows_total INTEGER NOT NULL DEFAULT 0,
    rows_inserted INTEGER NOT NULL DEFAULT 0,
    rows_updated INTEGER NOT NULL DEFAULT 0,
    rows_skipped INTEGER NOT NULL DEFAULT 0,
    rows_invalid INTEGER NOT NULL DEFAULT 0,
    validation_errors JSONB,
    status VARCHAR(32) NOT NULL,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dataset_ingest_name_time
    ON dataset_ingestion_runs (dataset_name, executed_at DESC);

-- 5. Simulated department notification dispatch log (never sends external emails/webhooks)
CREATE TABLE IF NOT EXISTS simulated_department_notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reference_id VARCHAR(64) NOT NULL,
    department_code VARCHAR(64) NOT NULL REFERENCES departments(code),
    mock_webhook_id VARCHAR(64),
    contact_channel VARCHAR(64),
    contact_email_demo VARCHAR(150),
    event_type VARCHAR(64) NOT NULL,
    payload_summary TEXT NOT NULL,
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sim_dept_notif_ref
    ON simulated_department_notifications (reference_id, created_at DESC);

-- 6. Safe Dataset Versioning, Staging, Archive & Rollback for future official HackFusion datasets
CREATE TABLE IF NOT EXISTS hackfusion_dataset_versions (
    version_id VARCHAR(64) PRIMARY KEY,
    data_origin VARCHAR(32) NOT NULL DEFAULT 'SYNTHETIC_DEMO',
    status VARCHAR(32) NOT NULL,
    dept_checksum VARCHAR(64),
    cat_checksum VARCHAR(64),
    hist_checksum VARCHAR(64),
    validation_report JSONB,
    created_by VARCHAR(120) NOT NULL DEFAULT 'SYSTEM',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    activated_at TIMESTAMPTZ,
    archived_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS hackfusion_dataset_staging (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    version_id VARCHAR(64) NOT NULL REFERENCES hackfusion_dataset_versions(version_id) ON DELETE CASCADE,
    dataset_type VARCHAR(32) NOT NULL,
    row_index INTEGER NOT NULL,
    payload JSONB NOT NULL,
    valid BOOLEAN NOT NULL DEFAULT TRUE,
    validation_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_hf_staging_ver_type
    ON hackfusion_dataset_staging (version_id, dataset_type);

CREATE TABLE IF NOT EXISTS historical_grievance_archive (
    archive_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dataset_version VARCHAR(64) NOT NULL,
    grievance_id VARCHAR(32) NOT NULL,
    complaint_text TEXT NOT NULL,
    category_id VARCHAR(4) NOT NULL,
    category VARCHAR(64) NOT NULL,
    subcategory VARCHAR(255) NOT NULL,
    department_id VARCHAR(64) NOT NULL,
    broad_location_taluka VARCHAR(128),
    broad_location_locality VARCHAR(160),
    submission_date DATE,
    resolution_date DATE,
    status VARCHAR(32) NOT NULL,
    resolution_text TEXT,
    citizen_feedback VARCHAR(64),
    priority VARCHAR(32) NOT NULL,
    sla_days INTEGER NOT NULL,
    sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    identity_hiding BOOLEAN NOT NULL DEFAULT FALSE,
    resolution_actor VARCHAR(64),
    ai_auto_closed BOOLEAN NOT NULL DEFAULT FALSE,
    data_origin VARCHAR(32) NOT NULL,
    embedding_384 DOUBLE PRECISION[],
    archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hist_archive_ver
    ON historical_grievance_archive (dataset_version, grievance_id);
