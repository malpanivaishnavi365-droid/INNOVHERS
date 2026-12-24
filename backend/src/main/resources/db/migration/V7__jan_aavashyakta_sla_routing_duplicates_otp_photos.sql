-- =========================================================================
-- NIRIKSHAN Flyway V7: Jan Aavashyakta Intelligent Grievance Lifecycle
-- Adds validation, structured priority, sensitivity, 7-day SLA timestamps,
-- escalation tracking, semantic duplicate groups, citizen OTP auth, and
-- citizen photo/GPS evidence metadata without altering V1-V6.
-- =========================================================================

-- 1. Duplicate Issue Groups (preserves individual citizen complaint IDs)
CREATE TABLE IF NOT EXISTS duplicate_issue_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_code VARCHAR(64) NOT NULL UNIQUE,
    category VARCHAR(64) NOT NULL,
    district VARCHAR(100) NOT NULL,
    village_locality VARCHAR(150),
    canonical_title VARCHAR(300) NOT NULL,
    member_count INT NOT NULL DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_dup_groups_cat_dist ON duplicate_issue_groups (category, district);

-- 2. Citizen Mobile OTP Authentication (local-dev mock OTP + interface-ready)
CREATE TABLE IF NOT EXISTS citizen_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mobile_number VARCHAR(20) NOT NULL UNIQUE,
    display_name VARCHAR(120),
    auth_provider VARCHAR(32) NOT NULL DEFAULT 'MOBILE_OTP',
    aadhaar_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS citizen_otp_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mobile_number VARCHAR(20) NOT NULL,
    otp_hash VARCHAR(128) NOT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    resend_count INT NOT NULL DEFAULT 0,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_citizen_otp_mobile ON citizen_otp_challenges (mobile_number, created_at DESC);

-- 3. Extend citizen_development_requests with full SLA, priority & validation lifecycle
ALTER TABLE citizen_development_requests
    ADD COLUMN IF NOT EXISTS validation_status VARCHAR(48) NOT NULL DEFAULT 'VALID',
    ADD COLUMN IF NOT EXISTS validation_reason TEXT,
    ADD COLUMN IF NOT EXISTS priority_level VARCHAR(24) NOT NULL DEFAULT 'NORMAL',
    ADD COLUMN IF NOT EXISTS priority_explanation TEXT,
    ADD COLUMN IF NOT EXISTS is_confidential BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS assigned_department_code VARCHAR(64),
    ADD COLUMN IF NOT EXISTS assigned_authority_ref VARCHAR(128),
    ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS accepted_or_rejected_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS response_deadline_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS resolution_target_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS government_response_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS government_response_text TEXT,
    ADD COLUMN IF NOT EXISTS inspector_verified_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS district_approved_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS citizen_verified_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS closed_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS reopened_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN IF NOT EXISTS citizen_verification_status VARCHAR(32),
    ADD COLUMN IF NOT EXISTS citizen_verification_remarks TEXT,
    ADD COLUMN IF NOT EXISTS duplicate_group_id UUID REFERENCES duplicate_issue_groups(id),
    ADD COLUMN IF NOT EXISTS citizen_account_id UUID REFERENCES citizen_accounts(id);

CREATE INDEX IF NOT EXISTS idx_cdr_priority_conf ON citizen_development_requests (priority_level, is_confidential, status);
CREATE INDEX IF NOT EXISTS idx_cdr_deadline ON citizen_development_requests (response_deadline_at, status);
CREATE INDEX IF NOT EXISTS idx_cdr_citizen_acct ON citizen_development_requests (citizen_account_id);
CREATE INDEX IF NOT EXISTS idx_cdr_dup_group ON citizen_development_requests (duplicate_group_id);

-- 4. Escalation Records (idempotent scheduled SLA monitoring)
CREATE TABLE IF NOT EXISTS complaint_escalations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL REFERENCES citizen_development_requests(id) ON DELETE CASCADE,
    escalation_level VARCHAR(48) NOT NULL,
    escalated_from_role VARCHAR(64) NOT NULL,
    escalated_to_role VARCHAR(64) NOT NULL,
    district VARCHAR(100),
    state VARCHAR(100),
    reason TEXT NOT NULL,
    idempotency_key VARCHAR(160) NOT NULL UNIQUE,
    escalated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_complaint_escalations_req ON complaint_escalations (request_id, escalated_at DESC);

-- 5. Citizen Photo & GPS Evidence
CREATE TABLE IF NOT EXISTS citizen_complaint_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL REFERENCES citizen_development_requests(id) ON DELETE CASCADE,
    uploaded_by VARCHAR(128) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(64) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    storage_path VARCHAR(512) NOT NULL,
    sha256_checksum VARCHAR(128) NOT NULL,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    gps_accuracy_meters DOUBLE PRECISION,
    gps_available BOOLEAN NOT NULL DEFAULT FALSE,
    captured_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_citizen_photos_req ON citizen_complaint_photos (request_id, created_at DESC);
