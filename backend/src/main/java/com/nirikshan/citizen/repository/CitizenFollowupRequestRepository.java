package com.nirikshan.citizen.repository;

import com.nirikshan.citizen.entity.CitizenFollowupRequest;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CitizenFollowupRequestRepository extends JpaRepository<CitizenFollowupRequest, UUID> {
    List<CitizenFollowupRequest> findByRequestIdOrderByCreatedAtDesc(UUID requestId);
    List<CitizenFollowupRequest> findByReferenceIdOrderByCreatedAtDesc(String referenceId);
    Optional<CitizenFollowupRequest> findFirstByRequestIdOrderByCreatedAtDesc(UUID requestId);

    List<CitizenFollowupRequest> findByResponseStatusInAndReminderCountAndReminderDueAtBefore(
            Collection<String> statuses, int reminderCount, OffsetDateTime cutoff);

    List<CitizenFollowupRequest> findByResponseStatusInAndResponseDeadlineAtBefore(
            Collection<String> statuses, OffsetDateTime cutoff);
}
