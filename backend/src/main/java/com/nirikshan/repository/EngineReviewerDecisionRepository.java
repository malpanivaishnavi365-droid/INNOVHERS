package com.nirikshan.repository;

import com.nirikshan.entity.EngineReviewerDecision;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface EngineReviewerDecisionRepository extends JpaRepository<EngineReviewerDecision, UUID> {
    List<EngineReviewerDecision> findByProjectIdOrderByDecidedAtDesc(UUID projectId);
    List<EngineReviewerDecision> findByEngineResultIdOrderByDecidedAtDesc(UUID engineResultId);
}
