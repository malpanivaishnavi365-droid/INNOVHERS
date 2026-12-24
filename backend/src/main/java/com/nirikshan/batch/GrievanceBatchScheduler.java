package com.nirikshan.batch;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.OffsetDateTime;
import java.util.List;

/**
 * Reliable backend scheduler and startup recovery for continuous 7-day grievance batching.
 * Never depends on a browser session being open.
 */
@Component
public class GrievanceBatchScheduler {

    private static final Logger log = LoggerFactory.getLogger(GrievanceBatchScheduler.class);
    private final GrievanceBatchRepository batchRepository;
    private final GrievanceBatchService batchService;

    public GrievanceBatchScheduler(GrievanceBatchRepository batchRepository, GrievanceBatchService batchService) {
        this.batchRepository = batchRepository;
        this.batchService = batchService;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void recoverOnStartup() {
        try {
            batchService.getOrCreateActiveBatch();
            runScheduledBatchLifecycle();
        } catch (Exception e) {
            log.warn("Grievance batch startup recovery deferred: {}", e.getMessage());
        }
    }

    @Scheduled(fixedDelayString = "${nirikshan.batch.poll-interval-ms:300000}")
    public void runScheduledBatchLifecycle() {
        OffsetDateTime now = OffsetDateTime.now();

        // 1. Close any 7-day collecting batches whose period has elapsed and immediately start the next batch
        List<GrievanceBatch> expired = batchRepository.findByStatusAndPeriodEndBefore("COLLECTING", now);
        for (GrievanceBatch b : expired) {
            log.info("Closing expired 7-day batch {} and starting next batch.", b.getBatchCode());
            batchService.closeBatchAndStartNext(b.getId());
        }

        // 2. Retry any failed or interrupted processing batches (max 5 retries)
        List<GrievanceBatch> pendingRetry = batchRepository.findByStatusIn(List.of("PROCESSING", "FAILED_RETRY_PENDING"));
        for (GrievanceBatch b : pendingRetry) {
            if (b.getRetryCount() < 5) {
                log.info("Retrying AI batch processing for {} (attempt {}).", b.getBatchCode(), b.getRetryCount() + 1);
                batchService.processClosedBatch(b.getId());
            }
        }
    }
}
