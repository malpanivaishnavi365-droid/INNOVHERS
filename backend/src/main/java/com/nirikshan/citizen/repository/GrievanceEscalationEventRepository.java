package com.nirikshan.citizen.repository;

import com.nirikshan.citizen.entity.GrievanceEscalationEvent;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface GrievanceEscalationEventRepository extends JpaRepository<GrievanceEscalationEvent, UUID> {
    boolean existsByIdempotencyKey(String idempotencyKey);
    List<GrievanceEscalationEvent> findByRequestIdOrderByTriggeredAtAsc(UUID requestId);
    List<GrievanceEscalationEvent> findByReferenceIdOrderByTriggeredAtAsc(String referenceId);
}
