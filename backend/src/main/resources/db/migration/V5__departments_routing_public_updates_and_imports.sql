-- V5: Departments, Inspector Routing, Public Project Updates, Import Mappings/Errors, Engine Reviewer Decisions
-- Strictly additive migration; V1-V4 remain untouched.

-- =========================================================================
-- 1. DEPARTMENTS & SPECIALIZATIONS
-- =========================================================================
CREATE TABLE IF NOT EXISTS departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(64) NOT NULL UNIQUE,
    name VARCHAR(128) NOT NULL,
    description TEXT,
    sla_hours INT NOT NULL DEFAULT 72,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO departments (id, code, name, description, sla_hours, active)
VALUES
    ('10000000-0000-0000-0000-000000000001', 'WATER', 'Water', 'Drinking water, tube wells, handpumps, piped water supply and drainage.', 48, TRUE),
    ('10000000-0000-0000-0000-000000000002', 'HEALTH', 'Health Infrastructure', 'Primary health centres, sub-centres, medical gas piping and health equipment.', 36, TRUE),
    ('10000000-0000-0000-0000-000000000003', 'ROADS_CIVIL', 'Roads and Civil Works', 'CC roads, rural link roads, culverts, drains and civil engineering works.', 72, TRUE),
    ('10000000-0000-0000-0000-000000000004', 'EDUCATION', 'Education Infrastructure', 'Schools, additional classrooms, libraries and educational facilities.', 72, TRUE),
    ('10000000-0000-0000-0000-000000000005', 'ELECTRICAL', 'Electrical Infrastructure', 'Solar high-mast street lights, transformers, micro-grids and electrical works.', 48, TRUE),
    ('10000000-0000-0000-0000-000000000006', 'COMMUNITY_BUILDINGS', 'Community Buildings', 'Panchayat bhavans, community halls, skill centres and public buildings.', 96, TRUE)
ON CONFLICT (code) DO NOTHING;

-- =========================================================================
-- 2. SPECIALIZED FIELD INSPECTOR PROFILES
-- =========================================================================
CREATE TABLE IF NOT EXISTS inspector_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_ref VARCHAR(128) NOT NULL UNIQUE,
    full_name VARCHAR(160) NOT NULL,
    department_id UUID NOT NULL REFERENCES departments(id),
    specialization VARCHAR(64) NOT NULL,
    state VARCHAR(64) NOT NULL,
    district VARCHAR(64) NOT NULL,
    block_tehsil VARCHAR(128),
    village_town VARCHAR(128),
    available BOOLEAN NOT NULL DEFAULT TRUE,
    active_workload INT NOT NULL DEFAULT 0,
    max_workload INT NOT NULL DEFAULT 10,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_inspector_workload_non_negative CHECK (active_workload >= 0),
    CONSTRAINT chk_inspector_max_workload_positive CHECK (max_workload > 0)
);

CREATE INDEX IF NOT EXISTS idx_inspector_routing_lookup
    ON inspector_profiles (specialization, district, state, available, active_workload);

-- =========================================================================
-- 3. DEPARTMENT-SPECIFIC CASE ASSIGNMENTS & HISTORY
-- =========================================================================
CREATE TABLE IF NOT EXISTS case_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_type VARCHAR(32) NOT NULL,
    target_id UUID NOT NULL,
    work_code_or_ref VARCHAR(64),
    category VARCHAR(64) NOT NULL,
    department_id UUID REFERENCES departments(id),
    inspector_id UUID REFERENCES inspector_profiles(id),
    inspector_actor_ref VARCHAR(128),
    district VARCHAR(64) NOT NULL,
    state VARCHAR(64) NOT NULL,
    block_tehsil VARCHAR(128),
    village_town VARCHAR(128),
    priority VARCHAR(24) NOT NULL DEFAULT 'MEDIUM',
    status VARCHAR(32) NOT NULL,
    routing_reason TEXT NOT NULL,
    assigned_by_actor VARCHAR(128) NOT NULL,
    actor_provenance VARCHAR(32) NOT NULL DEFAULT 'SYSTEM',
    assigned_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_case_assignments_target ON case_assignments (target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_case_assignments_inspector ON case_assignments (inspector_actor_ref, status);
CREATE INDEX IF NOT EXISTS idx_case_assignments_queue ON case_assignments (district, status, priority);

CREATE TABLE IF NOT EXISTS case_assignment_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID NOT NULL REFERENCES case_assignments(id) ON DELETE CASCADE,
    previous_status VARCHAR(32),
    new_status VARCHAR(32) NOT NULL,
    previous_inspector_ref VARCHAR(128),
    new_inspector_ref VARCHAR(128),
    reason TEXT NOT NULL,
    changed_by_actor VARCHAR(128) NOT NULL,
    changed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_case_assignment_history_assign ON case_assignment_history (assignment_id, changed_at DESC);

-- =========================================================================
-- 4. PUBLIC-SAFE PROJECT UPDATES & REVIEWER APPROVAL WORKFLOW
-- =========================================================================
CREATE TABLE IF NOT EXISTS public_project_updates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    inspection_report_id UUID REFERENCES field_inspection_reports(id),
    reported_by_actor VARCHAR(128) NOT NULL,
    reported_stage VARCHAR(32) NOT NULL,
    reported_progress_pct NUMERIC(5, 2) NOT NULL,
    reported_remarks TEXT,
    gps_latitude DOUBLE PRECISION,
    gps_longitude DOUBLE PRECISION,
    gps_accuracy_meters DOUBLE PRECISION,
    offline_draft_id VARCHAR(128) UNIQUE,
    client_captured_at TIMESTAMP WITH TIME ZONE,
    server_received_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    review_status VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
    reviewed_by_actor VARCHAR(128),
    reviewed_at TIMESTAMP WITH TIME ZONE,
    reviewer_remarks_private TEXT,
    public_summary TEXT,
    public_evidence_refs TEXT,
    published_to_public BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_public_updates_project ON public_project_updates (project_id, review_status, published_to_public);

-- =========================================================================
-- 5. EXCEL/CSV IMPORT MAPPINGS, ROW ERRORS & REPEAT-IMPORT PROTECTION
-- =========================================================================
ALTER TABLE source_import_batches
    ADD COLUMN IF NOT EXISTS file_checksum VARCHAR(128),
    ADD COLUMN IF NOT EXISTS file_format VARCHAR(16),
    ADD COLUMN IF NOT EXISTS rolled_back_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS rolled_back_by VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS idx_source_import_active_checksum
    ON source_import_batches (file_checksum)
    WHERE file_checksum IS NOT NULL AND status <> 'ROLLED_BACK';

CREATE TABLE IF NOT EXISTS import_batch_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES source_import_batches(id) ON DELETE CASCADE,
    source_column VARCHAR(128) NOT NULL,
    target_field VARCHAR(128) NOT NULL,
    required BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_import_batch_mappings_batch ON import_batch_mappings (batch_id);

CREATE TABLE IF NOT EXISTS import_row_errors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id UUID NOT NULL REFERENCES source_import_batches(id) ON DELETE CASCADE,
    row_number INT NOT NULL,
    field_name VARCHAR(128),
    error_code VARCHAR(64) NOT NULL,
    error_message TEXT NOT NULL,
    raw_row_preview TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_import_row_errors_batch ON import_row_errors (batch_id, row_number);

-- =========================================================================
-- 6. ENGINE REVIEWER DECISIONS
-- =========================================================================
CREATE TABLE IF NOT EXISTS engine_reviewer_decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    engine_result_id UUID NOT NULL REFERENCES engine_assessment_results(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    decision VARCHAR(32) NOT NULL,
    reviewer_actor VARCHAR(128) NOT NULL,
    reviewer_role VARCHAR(64) NOT NULL,
    district VARCHAR(64),
    state VARCHAR(64),
    rationale TEXT NOT NULL,
    decided_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_engine_decisions_project ON engine_reviewer_decisions (project_id, decided_at DESC);
