-- ==============================================================================
-- NIRIKSHAN V16: Extension 03 — Department Dependencies, Controlled Hand-offs,
-- Hand-off Loop Detection, and Multi-Department Accountability.
--
-- NON-DESTRUCTIVE: Strictly additive. Preserves all V1-V15 tables and data.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS grievance_department_dependencies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    request_id UUID NOT NULL REFERENCES citizen_development_requests(id) ON DELETE CASCADE,
    reference_id VARCHAR(64) NOT NULL,
    department_code VARCHAR(64) NOT NULL,
    dependency_role VARCHAR(24) NOT NULL, -- PRIMARY | SUPPORTING
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING', -- PENDING | IN_PROGRESS | COMPLETED | BLOCKED
    assigned_authority_ref VARCHAR(128),
    dependency_reason TEXT NOT NULL,
    created_by VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ,
    CONSTRAINT uq_grievance_dept_dep UNIQUE (request_id, department_code)
);

CREATE INDEX IF NOT EXISTS idx_grievance_dept_dep_req
    ON grievance_department_dependencies (request_id, dependency_role);
CREATE INDEX IF NOT EXISTS idx_grievance_dept_dep_dept_status
    ON grievance_department_dependencies (department_code, status);

CREATE TABLE IF NOT EXISTS grievance_department_handoffs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    request_id UUID NOT NULL REFERENCES citizen_development_requests(id) ON DELETE CASCADE,
    reference_id VARCHAR(64) NOT NULL,
    hop_number INTEGER NOT NULL,
    from_department_code VARCHAR(64) NOT NULL,
    to_department_code VARCHAR(64) NOT NULL,
    reason TEXT NOT NULL,
    status VARCHAR(32) NOT NULL, -- REQUESTED | COMPLETED | REJECTED | LOOP_BLOCKED
    loop_detected BOOLEAN NOT NULL DEFAULT FALSE,
    initiated_by VARCHAR(120) NOT NULL,
    initiated_role VARCHAR(64) NOT NULL,
    approved_by VARCHAR(120),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_grievance_handoff_req_hop
    ON grievance_department_handoffs (request_id, hop_number ASC);
CREATE INDEX IF NOT EXISTS idx_grievance_handoff_loop
    ON grievance_department_handoffs (loop_detected, status);

ALTER TABLE citizen_development_requests
    ADD COLUMN IF NOT EXISTS handoff_count INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS handoff_loop_detected BOOLEAN NOT NULL DEFAULT FALSE;
