package com.nirikshan.agentic.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Safely and idempotently ingests the three HackFusion reference CSVs on startup
 * when historical_grievance_cases is empty, without overwriting existing data.
 */
@Component
@ConditionalOnProperty(name = "nirikshan.hackfusion.auto-ingest-on-startup", havingValue = "true")
public class HackFusionDatasetStartupRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(HackFusionDatasetStartupRunner.class);

    private final JdbcTemplate jdbcTemplate;
    private final HackFusionDatasetIngestionService ingestionService;
    private final RagVectorPersistenceService ragVectorService;

    public HackFusionDatasetStartupRunner(
            JdbcTemplate jdbcTemplate,
            HackFusionDatasetIngestionService ingestionService,
            RagVectorPersistenceService ragVectorService) {
        this.jdbcTemplate = jdbcTemplate;
        this.ingestionService = ingestionService;
        this.ragVectorService = ragVectorService;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            Long histCount = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM historical_grievance_cases", Long.class);
            if (histCount == null || histCount == 0L) {
                log.info("historical_grievance_cases is empty; running idempotent HackFusion CSV ingestion...");
                ingestionService.ingestAll();
            }
            Long missingVec = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM historical_grievance_cases WHERE embedding_384 IS NULL", Long.class);
            if (missingVec != null && missingVec > 0L) {
                log.info("Backfilling {} missing 384d embeddings in historical_grievance_cases...", missingVec);
                ragVectorService.backfillHistoricalEmbeddings();
            }
        } catch (Exception ex) {
            log.warn("HackFusion startup dataset check deferred: {}", ex.getMessage());
        }
    }
}
