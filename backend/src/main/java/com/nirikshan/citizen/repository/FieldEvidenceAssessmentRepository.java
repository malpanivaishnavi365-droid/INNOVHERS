package com.nirikshan.citizen.repository;

import com.nirikshan.citizen.entity.FieldEvidenceAssessment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface FieldEvidenceAssessmentRepository extends JpaRepository<FieldEvidenceAssessment, UUID> {
    List<FieldEvidenceAssessment> findByRequestIdOrderByCreatedAtDesc(UUID requestId);
    List<FieldEvidenceAssessment> findByReferenceIdOrderByCreatedAtDesc(String referenceId);
}
