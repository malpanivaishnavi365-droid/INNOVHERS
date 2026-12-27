-- Fail closed if legacy data already contains multiple open disputes for one target.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM citizen_dispute_records
        WHERE status = 'OPEN_REOPENED'
        GROUP BY target_type, target_reference_id
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Cannot create dispute uniqueness rule: duplicate OPEN_REOPENED disputes already exist';
    END IF;
END $$;

CREATE UNIQUE INDEX uq_citizen_dispute_one_open_target
    ON citizen_dispute_records (target_type, target_reference_id)
    WHERE status = 'OPEN_REOPENED';

ALTER TABLE citizen_observations
    ADD COLUMN tracking_token_hash VARCHAR(64);
