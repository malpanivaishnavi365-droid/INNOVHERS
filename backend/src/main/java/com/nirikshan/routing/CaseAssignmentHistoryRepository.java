package com.nirikshan.routing;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface CaseAssignmentHistoryRepository extends JpaRepository<CaseAssignmentHistory, UUID> {
    List<CaseAssignmentHistory> findByAssignmentIdOrderByChangedAtDesc(UUID assignmentId);
}
