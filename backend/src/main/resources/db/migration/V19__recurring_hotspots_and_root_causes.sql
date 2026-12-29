-- Extension 06: Recurring Hotspots and Possible Root Causes
-- Additive migration only. Preserves V1-V18 and all existing grievance records.

CREATE TABLE IF NOT EXISTS incident_groups (
    id UUID PRIMARY KEY,
    incident_key VARCHAR(160) NOT NULL UNIQUE,
    category VARCHAR(64) NOT NULL,
    state VARCHAR(100) NOT NULL,
    district VARCHAR(100) NOT NULL,
    block_taluka VARCHAR(100),
    village_locality VARCHAR(150) NOT NULL,
    latitude NUMERIC(9, 6),
    longitude NUMERIC(9, 6),
    geo_confidence VARCHAR(32) NOT NULL DEFAULT 'LOCALITY_HIERARCHY',
    first_reported_at TIMESTAMPTZ NOT NULL,
    last_reported_at TIMESTAMPTZ NOT NULL,
    report_count INTEGER NOT NULL DEFAULT 1,
    grievance_refs_json TEXT NOT NULL,
    repair_recorded BOOLEAN NOT NULL DEFAULT FALSE,
    latest_repair_at TIMESTAMPTZ,
    field_verification_status VARCHAR(64),
    evidence_assessment_summary TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ig_locality_cat
    ON incident_groups (state, district, village_locality, category);

CREATE TABLE IF NOT EXISTS recurring_hotspot_assessments (
    id UUID PRIMARY KEY,
    hotspot_key VARCHAR(160) NOT NULL UNIQUE,
    state VARCHAR(100) NOT NULL,
    district VARCHAR(100) NOT NULL,
    block_taluka VARCHAR(100),
    village_locality VARCHAR(150) NOT NULL,
    category VARCHAR(64) NOT NULL,
    latitude NUMERIC(9, 6),
    longitude NUMERIC(9, 6),
    geo_confidence VARCHAR(32) NOT NULL DEFAULT 'LOCALITY_HIERARCHY',
    distinct_incident_count INTEGER NOT NULL DEFAULT 0,
    total_report_count INTEGER NOT NULL DEFAULT 0,
    incident_ids_json TEXT NOT NULL,
    supporting_grievance_refs_json TEXT NOT NULL,
    incident_dates_json TEXT NOT NULL,
    earlier_repair_dates_json TEXT,
    field_verification_statuses_json TEXT,
    pattern_summary TEXT NOT NULL,
    root_cause_hypothesis TEXT NOT NULL,
    supporting_evidence_summary TEXT NOT NULL,
    missing_info_uncertainty TEXT NOT NULL,
    evidence_strength VARCHAR(24) NOT NULL DEFAULT 'MODERATE',
    recommended_inspection TEXT NOT NULL,
    recommendation_reason TEXT NOT NULL,
    review_status VARCHAR(48) NOT NULL DEFAULT 'PENDING_REVIEW',
    reviewed_by_actor VARCHAR(128),
    reviewed_by_role VARCHAR(64),
    reviewer_notes TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rha_district_review
    ON recurring_hotspot_assessments (district, review_status, updated_at DESC);
