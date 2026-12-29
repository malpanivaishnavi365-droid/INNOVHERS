package com.nirikshan.agentic;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.agentic.service.HackFusionDatasetIngestionService;
import com.nirikshan.agentic.service.HackFusionDatasetIngestionService.IngestionReport;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import static org.assertj.core.api.Assertions.assertThat;

class HackFusionDatasetIngestionDbTest {

    @Test
    void ingestsAllThreeHackFusionCsvDatasetsIdempotentlyIntoNiriskhanTestDb() {
        DriverManagerDataSource ds = new DriverManagerDataSource();
        ds.setDriverClassName("org.postgresql.Driver");
        ds.setUrl("jdbc:postgresql://localhost:5432/nirikshan_test_db");
        ds.setUsername("nirikshan_test_admin");
        ds.setPassword("nirikshan_test_secret");

        JdbcTemplate jdbcTemplate = new JdbcTemplate(ds);
        HackFusionDatasetIngestionService ingestionService =
                new HackFusionDatasetIngestionService(jdbcTemplate, new ObjectMapper(), "");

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

        IngestionReport secondRun = ingestionService.ingestAll();
        assertThat(secondRun.historicalGrievanceCount()).isEqualTo(800);
        assertThat(secondRun.runs().get(2).datasetName()).isEqualTo("mock_grievance_history.csv");
        assertThat(secondRun.runs().get(2).rowsInserted()).isZero();
        assertThat(secondRun.runs().get(2).rowsSkipped()).isEqualTo(800);

        String mockWebhook = jdbcTemplate.queryForObject(
                "SELECT mock_webhook_id FROM departments WHERE code = 'D001'", String.class);
        assertThat(mockWebhook).isEqualTo("MOCK-WEBHOOK-D001");
    }
}
