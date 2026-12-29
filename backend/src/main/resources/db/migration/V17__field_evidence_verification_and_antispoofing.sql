-- ==============================================================================
-- NIRIKSHAN V17: Extension 04 — Field Verification, Before/After Evidence
-- Comparison, Anti-Spoofing Metadata, and Human Evidence Review.
--
-- NON-DESTRUCTIVE: Strictly additive. Preserves all V1-V16 tables and data.
-- ==============================================================================

ALTER TABLE citizen_complaint_photos
    ADD COLUMN IF NOT EXISTS evidence_phase VARCHAR(24) NOT NULL DEFAULT 'BEFORE',
    ADD COLUMN IF NOT EXISTS perceptual_hash VARCHAR(32),
    ADD COLUMN IF NOT EXISTS crop_signature VARCHAR(128),
    ADD COLUMN IF NOT EXISTS blur_score DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS brightness_score DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS image_width INTEGER,
    ADD COLUMN IF NOT EXISTS image_height INTEGER,
    ADD COLUMN IF NOT EXISTS exif_timestamp_present BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_citizen_photos_phase_hash
    ON citizen_complaint_photos (request_id, evidence_phase, sha256_checksum);

CREATE TABLE IF NOT EXISTS field_evidence_assessments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    request_id UUID NOT NULL REFERENCES citizen_development_requests(id) ON DELETE CASCADE,
    reference_id VARCHAR(64) NOT NULL,
    before_photo_id UUID REFERENCES citizen_complaint_photos(id),
    after_photo_id UUID REFERENCES citizen_complaint_photos(id),
    overall_status VARCHAR(32) NOT NULL, -- MATCHED | POSSIBLE_MATCH | INCONSISTENT | INSUFFICIENT_EVIDENCE | HUMAN_REVIEW_REQUIRED
    visual_comparison_status VARCHAR(48) NOT NULL,
    duplicate_reuse_status VARCHAR(48) NOT NULL,
    cropped_copy_status VARCHAR(48) NOT NULL,
    location_consistency_status VARCHAR(48) NOT NULL,
    timestamp_consistency_status VARCHAR(48) NOT NULL,
    image_quality_status VARCHAR(48) NOT NULL,
    visual_change_summary TEXT NOT NULL,
    matched_checks JSONB NOT NULL DEFAULT '[]'::jsonb,
    concern_checks JSONB NOT NULL DEFAULT '[]'::jsonb,
    missing_metadata JSONB NOT NULL DEFAULT '[]'::jsonb,
    explanation TEXT NOT NULL,
    additional_evidence_requested BOOLEAN NOT NULL DEFAULT FALSE,
    human_review_required BOOLEAN NOT NULL DEFAULT TRUE,
    reviewer_decision VARCHAR(32) NOT NULL DEFAULT 'PENDING', -- PENDING | APPROVED | REJECTED | ADDITIONAL_EVIDENCE_REQUESTED
    reviewer_actor VARCHAR(120),
    reviewer_notes TEXT,
    reviewed_at TIMESTAMPTZ,
    created_by VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_field_evidence_req_time
    ON field_evidence_assessments (request_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_field_evidence_ref
    ON field_evidence_assessments (reference_id, reviewer_decision);
