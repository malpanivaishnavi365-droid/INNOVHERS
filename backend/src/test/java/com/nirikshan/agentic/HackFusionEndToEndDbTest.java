package com.nirikshan.agentic;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.agentic.service.HackFusionDatasetIngestionService;
import com.nirikshan.agentic.service.HackFusionDatasetVersionService;
import com.nirikshan.agentic.service.RagVectorPersistenceService;
import com.nirikshan.agentic.service.SimulatedDepartmentNotificationService;
import org.junit.jupiter.api.Test;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class HackFusionEndToEndDbTest {

    private static JdbcTemplate createTestJdbc() {
        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("org.postgresql.Driver");
        ds.setUrl("jdbc:postgresql://localhost:5432/nirikshan_test_db");
        ds.setUsername("nirikshan_test_admin");
        ds.setPassword("nirikshan_test_secret");
        return new JdbcTemplate(ds);
    }

    @Test
    void verifiesPersistentEmbeddingsSimulatedNotificationsAndDatasetVersioningRollback() {
        JdbcTemplate jdbc = createTestJdbc();
        ObjectMapper mapper = new ObjectMapper();
        HackFusionDatasetIngestionService ingestionService =
                new HackFusionDatasetIngestionService(jdbc, mapper, "");
        RagVectorPersistenceService ragService =
                new RagVectorPersistenceService(jdbc, RestClient.builder(), "http://127.0.0.1:8000");
        HackFusionDatasetVersionService versionService =
                new HackFusionDatasetVersionService(jdbc, mapper, ragService);
        SimulatedDepartmentNotificationService notifService =
                new SimulatedDepartmentNotificationService(jdbc);

        // 1. Ensure baseline 800 SYNTHETIC_DEMO rows & backfill persistent 384d embeddings
        ingestionService.ingestAll();
        Map<String, Object> ragStats = ragService.backfillHistoricalEmbeddings();
        assertThat(ragStats.get("vectorStorageMode")).isEqualTo("POSTGRES_DOUBLE_PRECISION_ARRAY_384D");
        assertThat(((Number) ragStats.get("historicalTotal")).longValue()).isEqualTo(800L);
        assertThat(((Number) ragStats.get("historicalWithEmbeddings")).longValue()).isEqualTo(800L);

        // 2. Verify persistent RAG cases payload contains 384d embeddings
        Map<String, Object> persistedCases = ragService.getPersistedCasesForRag(5);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> cases = (List<Map<String, Object>>) persistedCases.get("cases");
        assertThat(cases).isNotEmpty();
        assertThat((List<?>) cases.get(0).get("embedding384")).hasSize(384);

        // 3. Simulated department notification dispatch (never external)
        Map<String, Object> sim = notifService.dispatchSimulatedNotification(
                "GRV-TEST-SIM-001", "D001", "NEW_COMPLAINT_ASSIGNED", "Routine water supply test");
        assertThat(sim.get("isSimulated")).isEqualTo(true);
        assertThat(sim.get("mockWebhookId")).isEqualTo("MOCK-WEBHOOK-D001");
        jdbc.update("DELETE FROM simulated_department_notifications WHERE reference_id = 'GRV-TEST-SIM-001'");

        // 4. Dataset Versioning: failed schema validation must NOT activate
        Map<String, Object> failedStage = versionService.stageAndValidate(
                "department_id,department_name\nD999,Test Dept",
                "category_id,category\nC999,Test",
                "grievance_id,complaint_text\nGRV-X,Bad",
                "OFFICIAL_HACKFUSION",
                "test-admin"
        );
        assertThat(failedStage.get("status")).isEqualTo("VALIDATION_FAILED");
        String failedVer = String.valueOf(failedStage.get("versionId"));
        assertThatThrownBy(() -> versionService.activateVersion(failedVer, true, "test-admin"))
                .isInstanceOf(IllegalStateException.class);

        // 5. Dataset Versioning: valid stage -> require confirm=true -> atomic activate -> rollback restores 800 rows
        String validDeptCsv = "department_id,department_name,service_scope,jurisdiction_type,jurisdiction_mapping,contact_email_demo,contact_channel,mock_webhook_id,is_real_contact,notes\n"
                + "D001,Water Supply Department,Water,District,All 16 sample talukas,water-demo@nirikshan.local,SIMULATED_WEBHOOK,MOCK-WEBHOOK-D001,False,Official test\n";
        String validCatCsv = "category_id,category,subcategory,responsible_department_id,responsible_department,default_assignee,sla_days,sensitive,identity_hiding,default_priority,auto_resolution_allowed,policy_note\n"
                + "C001,WATER_SUPPLY,No Drinking Water,D001,Water Supply Department,Water AE,3,False,False,HIGH,False,Test\n";
        String validHistCsv = "grievance_id,complaint_text,category_id,category,subcategory,department_id,broad_location_taluka,broad_location_locality,submission_date,resolution_date,status,resolution_text,citizen_feedback,priority,sla_days,sensitive,identity_hiding,resolution_actor,ai_auto_closed,data_origin\n"
                + "GRV-OFF-1,Official HackFusion water test complaint,C001,WATER_SUPPLY,No Drinking Water,D001,Nanded,CIDCO,2026-12-20,,OPEN,,,HIGH,3,False,False,,False,OFFICIAL_HACKFUSION\n";

        Map<String, Object> validStage = versionService.stageAndValidate(
                validDeptCsv, validCatCsv, validHistCsv, "OFFICIAL_HACKFUSION", "test-admin");
        assertThat(validStage.get("status")).isEqualTo("STAGED");
        String newVer = String.valueOf(validStage.get("versionId"));

        // Repeated identical upload must be idempotently skipped (DUPLICATE_SKIPPED)
        Map<String, Object> duplicateStage = versionService.stageAndValidate(
                validDeptCsv, validCatCsv, validHistCsv, "OFFICIAL_HACKFUSION", "test-admin");
        assertThat(duplicateStage.get("status")).isEqualTo("DUPLICATE_SKIPPED");

        assertThatThrownBy(() -> versionService.activateVersion(newVer, false, "test-admin"))
                .isInstanceOf(IllegalArgumentException.class);

        Map<String, Object> activated = versionService.activateVersion(newVer, true, "test-admin");
        assertThat(activated.get("status")).isEqualTo("ACTIVE");
        assertThat(((Number) activated.get("activatedHistoryCount")).intValue()).isEqualTo(1);
        String prevVer = String.valueOf(activated.get("previousVersionArchived"));

        // Rollback back to previous 800-row dataset
        Map<String, Object> rolledBack = versionService.rollbackToVersion(prevVer, true, "test-admin");
        assertThat(((Number) rolledBack.get("restoredHistoryCount")).longValue()).isEqualTo(800L);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM historical_grievance_cases", Long.class)).isEqualTo(800L);
    }
}
