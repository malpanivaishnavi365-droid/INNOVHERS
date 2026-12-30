-- ==============================================================================
-- NIRIKSHAN V21: Extension 03 Gap Closure — Per-Task Deadlines & Prerequisite
-- Blocking Support on grievance_department_dependencies.
--
-- NON-DESTRUCTIVE: Strictly additive. Preserves all V1-V20 tables and data.
-- ==============================================================================

ALTER TABLE grievance_department_dependencies
    ADD COLUMN IF NOT EXISTS deadline_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS prerequisite_department_code VARCHAR(64);

UPDATE grievance_department_dependencies d
SET deadline_at = COALESCE(
    (SELECT r.response_deadline_at FROM citizen_development_requests r WHERE r.id = d.request_id),
    d.created_at + INTERVAL '5 days'
)
WHERE d.deadline_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_grievance_dept_dep_prereq
    ON grievance_department_dependencies (request_id, prerequisite_department_code);
