package com.nirikshan.agentic;

import com.nirikshan.agentic.service.HackFusionDatasetIngestionService;
import com.nirikshan.agentic.service.HackFusionDatasetIngestionService.IngestionReport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
class HackFusionDatasetIngestionIntegrationTest {

    @Autowired
    private HackFusionDatasetIngestionService ingestionService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void ingestsAllThreeHackFusionCsvDatasetsIdempotentlyIntoNiriskhanTestDb() {
        IngestionReport firstRun = ingestionService.ingestAll();

        assertThat(firstRun.pgvectorAvailable()).isFalse();
        assertThat(firstRun.vectorStorageMode()).isEqualTo("POSTGRES_DOUBLE_PRECISION_ARRAY_384D");
        assertThat(firstRun.departmentsCount()).isGreaterThanOrEqualTo(20);
        assertThat(firstRun.categoryMasterCount()).isEqualTo(30);
        assertThat(firstRun.historicalGrievanceCount()).isEqualTo(800);
        assertThat(firstRun.syntheticDemoCount()).isEqualTo(800);
        assertThat(firstRun.runs()).hasSize(3);
        assertThat(firstRun.runs()).allSatisfy(run -> {
            assertThat(run.rowsInvalid()).isZero();
            assertThat(run.status()).isEqualTo("COMPLETED");
        });

        // Verify idempotency on second run: zero duplicates, zero invalid rows
        IngestionReport secondRun = ingestionService.ingestAll();
        assertThat(secondRun.historicalGrievanceCount()).isEqualTo(800);
        assertThat(secondRun.runs().get(2).datasetName()).isEqualTo("mock_grievance_history.csv");
        assertThat(secondRun.runs().get(2).rowsInserted()).isZero();
        assertThat(secondRun.runs().get(2).rowsSkipped()).isEqualTo(800);

        // Verify department_directory metadata enrichment (mock_webhook_id)
        String mockWebhook = jdbcTemplate.queryForObject(
                "SELECT mock_webhook_id FROM departments WHERE code = 'D001'", String.class);
        assertThat(mockWebhook).isEqualTo("MOCK-WEBHOOK-D001");
    }
}
