package com.nirikshan.batch;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Authorized Government Portal endpoints for inspecting 7-day grievance batches.
 * Private temporary batch files on disk are never exposed via public URLs.
 */
@RestController
@RequestMapping("/grievance-batches")
@PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
public class GrievanceBatchController {

    public record BatchSummaryDto(
            UUID id,
            int batchNumber,
            String batchCode,
            String status,
            int recordCount,
            int processedCount,
            int retryCount,
            String fileFormat,
            String fileChecksum,
            String periodStart,
            String periodEnd,
            String closedAt,
            String processedAt,
            String lastError
    ) {}

    private final GrievanceBatchRepository batchRepository;
    private final GrievanceBatchItemRepository itemRepository;
    private final GrievanceBatchService batchService;

    public GrievanceBatchController(
            GrievanceBatchRepository batchRepository,
            GrievanceBatchItemRepository itemRepository,
            GrievanceBatchService batchService) {
        this.batchRepository = batchRepository;
        this.itemRepository = itemRepository;
        this.batchService = batchService;
    }

    @GetMapping
    public ResponseEntity<List<BatchSummaryDto>> listBatches() {
        List<BatchSummaryDto> out = batchRepository.findAllByOrderByBatchNumberDesc().stream()
                .map(this::toSummary)
                .toList();
        return ResponseEntity.ok(out);
    }

    @GetMapping("/{batchId}/items")
    public ResponseEntity<List<GrievanceBatchItem>> listBatchItems(@PathVariable UUID batchId) {
        return ResponseEntity.ok(itemRepository.findByBatchIdOrderByIncludedAtAsc(batchId));
    }

    @PostMapping("/{batchId}/close-and-process")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST')")
    public ResponseEntity<BatchSummaryDto> closeAndProcess(@PathVariable UUID batchId) {
        return ResponseEntity.ok(toSummary(batchService.closeBatchAndStartNext(batchId)));
    }

    @PostMapping("/{batchId}/retry")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST')")
    public ResponseEntity<BatchSummaryDto> retryBatch(@PathVariable UUID batchId) {
        return ResponseEntity.ok(toSummary(batchService.processClosedBatch(batchId)));
    }

    private BatchSummaryDto toSummary(GrievanceBatch b) {
        return new BatchSummaryDto(
                b.getId(),
                b.getBatchNumber(),
                b.getBatchCode(),
                b.getStatus(),
                b.getRecordCount(),
                b.getProcessedCount(),
                b.getRetryCount(),
                b.getFileFormat(),
                b.getFileChecksum(),
                b.getPeriodStart() != null ? b.getPeriodStart().toString() : null,
                b.getPeriodEnd() != null ? b.getPeriodEnd().toString() : null,
                b.getClosedAt() != null ? b.getClosedAt().toString() : null,
                b.getProcessedAt() != null ? b.getProcessedAt().toString() : null,
                b.getLastError()
        );
    }
}
