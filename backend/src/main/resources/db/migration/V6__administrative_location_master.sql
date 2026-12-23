-- V6: Authoritative Administrative Location Master (Village / Block / Tehsil / District / State)
-- Supports reusable Excel/CSV import with batch provenance and rollback without altering V1-V5.

CREATE TABLE IF NOT EXISTS administrative_locations (
    id UUID PRIMARY KEY,
    state_name VARCHAR(120) NOT NULL,
    district_name VARCHAR(120) NOT NULL,
    tehsil_name VARCHAR(120),
    block_name VARCHAR(120),
    village_name VARCHAR(160) NOT NULL,
    aliases TEXT,
    import_batch_id UUID REFERENCES source_import_batches(id),
    source_row_number INTEGER,
    provenance VARCHAR(64) NOT NULL DEFAULT 'IMPORTED_MASTER',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_loc_village_lower
    ON administrative_locations (LOWER(village_name));

CREATE INDEX IF NOT EXISTS idx_admin_loc_district_lower
    ON administrative_locations (LOWER(district_name));

CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_loc_hierarchy
    ON administrative_locations (
        LOWER(state_name),
        LOWER(district_name),
        LOWER(COALESCE(block_name, '')),
        LOWER(village_name)
    );
