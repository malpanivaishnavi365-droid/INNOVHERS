package com.nirikshan.batch;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GrievanceBatchRepository extends JpaRepository<GrievanceBatch, UUID> {
    Optional<GrievanceBatch> findFirstByStatusOrderByBatchNumberDesc(String status);
    Optional<GrievanceBatch> findTopByOrderByBatchNumberDesc();
    List<GrievanceBatch> findAllByOrderByBatchNumberDesc();
    List<GrievanceBatch> findByStatusAndPeriodEndBefore(String status, OffsetDateTime cutoff);
    List<GrievanceBatch> findByStatusIn(List<String> statuses);
}
