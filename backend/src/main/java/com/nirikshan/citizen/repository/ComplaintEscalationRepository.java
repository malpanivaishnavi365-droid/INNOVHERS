package com.nirikshan.citizen.repository;

import com.nirikshan.citizen.entity.ComplaintEscalation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ComplaintEscalationRepository extends JpaRepository<ComplaintEscalation, UUID> {
    boolean existsByIdempotencyKey(String idempotencyKey);
    List<ComplaintEscalation> findByRequestIdOrderByEscalatedAtDesc(UUID requestId);
}
