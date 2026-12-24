package com.nirikshan.bulk;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BulkVerificationJobRepository extends JpaRepository<BulkVerificationJob, UUID> {
    List<BulkVerificationJob> findBySandboxDemoFalseOrderByStartedAtDesc();
    Optional<BulkVerificationJob> findFirstByFileChecksumAndSandboxDemoFalseOrderByStartedAtDesc(String fileChecksum);
}
