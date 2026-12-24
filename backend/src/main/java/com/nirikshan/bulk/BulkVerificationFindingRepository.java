package com.nirikshan.bulk;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BulkVerificationFindingRepository extends JpaRepository<BulkVerificationFinding, UUID> {
    List<BulkVerificationFinding> findByJobIdOrderByCreatedAtDesc(UUID jobId);
    List<BulkVerificationFinding> findByJobIdAndDistrictIgnoreCaseOrderByCreatedAtDesc(UUID jobId, String district);
    List<BulkVerificationFinding> findByJobIdAndStateIgnoreCaseOrderByCreatedAtDesc(UUID jobId, String state);
}
