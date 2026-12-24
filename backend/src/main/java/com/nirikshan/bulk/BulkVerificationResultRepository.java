package com.nirikshan.bulk;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BulkVerificationResultRepository extends JpaRepository<BulkVerificationResult, UUID> {
    List<BulkVerificationResult> findByJobIdOrderByVerificationPriorityScoreDesc(UUID jobId);
    List<BulkVerificationResult> findByJobIdAndDistrictIgnoreCaseOrderByVerificationPriorityScoreDesc(UUID jobId, String district);
    List<BulkVerificationResult> findByJobIdAndStateIgnoreCaseOrderByVerificationPriorityScoreDesc(UUID jobId, String state);
}
