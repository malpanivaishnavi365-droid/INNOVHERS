package com.nirikshan.batch;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GrievanceBatchItemRepository extends JpaRepository<GrievanceBatchItem, UUID> {
    boolean existsByRequestId(UUID requestId);
    Optional<GrievanceBatchItem> findByRequestId(UUID requestId);
    List<GrievanceBatchItem> findByBatchIdOrderByIncludedAtAsc(UUID batchId);
    long countByBatchId(UUID batchId);
}
