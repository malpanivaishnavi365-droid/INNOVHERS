package com.nirikshan.migration;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

class FlywayV5MigrationSyntaxTest {

    @Test
    @DisplayName("Flyway V5 migration defines all required tables and 6 canonical departments")
    void testV5MigrationContainsRequiredSchema() throws Exception {
        ClassPathResource res = new ClassPathResource("db/migration/V5__departments_routing_public_updates_and_imports.sql");
        assertTrue(res.exists(), "V5 migration script must exist on classpath");

        String sql = res.getContentAsString(StandardCharsets.UTF_8);
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS departments"));
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS inspector_profiles"));
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS case_assignments"));
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS case_assignment_history"));
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS public_project_updates"));
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS import_batch_mappings"));
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS import_row_errors"));
        assertTrue(sql.contains("CREATE TABLE IF NOT EXISTS engine_reviewer_decisions"));

        for (String code : new String[]{"WATER", "HEALTH", "ROADS_CIVIL", "EDUCATION", "ELECTRICAL", "COMMUNITY_BUILDINGS"}) {
            assertTrue(sql.contains("'" + code + "'"), "Missing department seed: " + code);
        }
    }
}
