package com.nirikshan.citizen.repository;

import com.nirikshan.citizen.entity.CitizenComplaintDraft;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CitizenComplaintDraftRepository extends JpaRepository<CitizenComplaintDraft, UUID> {
    List<CitizenComplaintDraft> findByCitizenAccountIdOrderByUpdatedAtDesc(UUID citizenAccountId);
    Optional<CitizenComplaintDraft> findByIdAndCitizenAccountId(UUID id, UUID citizenAccountId);
}
