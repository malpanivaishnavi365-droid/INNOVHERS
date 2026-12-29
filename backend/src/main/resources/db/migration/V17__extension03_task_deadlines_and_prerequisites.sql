-- ==============================================================================
-- NIRIKSHAN V17: Extension 03 Completion — Per-Task Deadlines & Prerequisite
-- Blocking ("Road repairs must wait until Water Supply finishes the pipe"
-- while independent tasks like Electricity proceed in parallel).
--
-- NON-DESTRUCTIVE: Strictly additive. Preserves all V1-V16 tables and data.
-- ==============================================================================

ALTER TABLE grievance_department_dependencies
    ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS depends_on_department_code VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_grievance_dept_dep_prereq
    ON grievance_department_dependencies (request_id, depends_on_department_code);
