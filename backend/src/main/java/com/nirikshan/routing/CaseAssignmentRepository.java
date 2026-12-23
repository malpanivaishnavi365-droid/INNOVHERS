package com.nirikshan.routing;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CaseAssignmentRepository extends JpaRepository<CaseAssignment, UUID> {
    List<CaseAssignment> findByInspectorActorRefAndStatusInOrderByAssignedAtDesc(
            String inspectorActorRef, Collection<String> statuses);
    List<CaseAssignment> findByInspectorActorRefOrderByAssignedAtDesc(String inspectorActorRef);
    List<CaseAssignment> findByDistrictIgnoreCaseAndStatusOrderByAssignedAtDesc(String district, String status);
    List<CaseAssignment> findByStatusOrderByAssignedAtDesc(String status);
    Optional<CaseAssignment> findFirstByTargetTypeAndTargetIdAndInspectorActorRefAndStatusIn(
            String targetType, UUID targetId, String inspectorActorRef, Collection<String> statuses);
    List<CaseAssignment> findByTargetTypeAndTargetIdOrderByAssignedAtDesc(String targetType, UUID targetId);
}
