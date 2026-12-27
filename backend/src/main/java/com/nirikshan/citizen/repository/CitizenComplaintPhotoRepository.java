package com.nirikshan.citizen.repository;

import com.nirikshan.citizen.entity.CitizenComplaintPhoto;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface CitizenComplaintPhotoRepository extends JpaRepository<CitizenComplaintPhoto, UUID> {
    List<CitizenComplaintPhoto> findByRequestIdOrderByCreatedAtDesc(UUID requestId);
    java.util.Optional<CitizenComplaintPhoto> findByIdAndRequestId(UUID id, UUID requestId);
}
