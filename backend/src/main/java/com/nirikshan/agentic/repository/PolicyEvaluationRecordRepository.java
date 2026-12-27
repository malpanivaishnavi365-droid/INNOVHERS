package com.nirikshan.agentic.repository;

import com.nirikshan.agentic.entity.PolicyEvaluationRecord;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;
import java.util.Optional;

public interface PolicyEvaluationRecordRepository extends JpaRepository<PolicyEvaluationRecord, UUID> {
    Optional<PolicyEvaluationRecord> findFirstByTargetEntityTypeAndTargetEntityIdOrderByEvaluatedAtDesc(
            String targetEntityType, UUID targetEntityId);
}
