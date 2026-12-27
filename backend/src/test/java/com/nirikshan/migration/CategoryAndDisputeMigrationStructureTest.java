package com.nirikshan.migration;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

class CategoryAndDisputeMigrationStructureTest {
    @Test
    void v11AddsNullableCategoryIdentityWithRegistryForeignKey() throws Exception {
        String sql = new ClassPathResource(
                "db/migration/V11__persist_category_identity_on_citizen_requests.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        assertTrue(sql.contains("ADD COLUMN category_id VARCHAR(4)"));
        assertTrue(sql.contains("ADD COLUMN subcategory VARCHAR(255)"));
        assertTrue(sql.contains("REFERENCES grievance_category_registry(category_id)"));
        assertTrue(sql.contains("idx_citizen_request_category_id"));
        assertFalse(sql.contains("NOT NULL"));
    }

    @Test
    void v12AddsRaceSafeOpenDisputeIndexAndObservationOwnershipHash() throws Exception {
        String sql = new ClassPathResource(
                "db/migration/V12__public_dispute_ownership_and_race_safety.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        assertTrue(sql.contains("CREATE UNIQUE INDEX uq_citizen_dispute_one_open_target"));
        assertTrue(sql.contains("WHERE status = 'OPEN_REOPENED'"));
        assertTrue(sql.contains("HAVING COUNT(*) > 1"));
        assertTrue(sql.contains("RAISE EXCEPTION"));
        assertTrue(sql.contains("ADD COLUMN tracking_token_hash VARCHAR(64)"));
    }
}
