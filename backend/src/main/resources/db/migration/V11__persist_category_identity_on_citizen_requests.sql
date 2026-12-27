-- Additive category identity fields for registry-validated agentic requests.
-- Nullable columns preserve all existing citizen records and legacy API behavior.
ALTER TABLE citizen_development_requests
    ADD COLUMN category_id VARCHAR(4),
    ADD COLUMN subcategory VARCHAR(255);

ALTER TABLE citizen_development_requests
    ADD CONSTRAINT fk_citizen_request_category_registry
        FOREIGN KEY (category_id)
        REFERENCES grievance_category_registry(category_id);

CREATE INDEX idx_citizen_request_category_id
    ON citizen_development_requests(category_id);
