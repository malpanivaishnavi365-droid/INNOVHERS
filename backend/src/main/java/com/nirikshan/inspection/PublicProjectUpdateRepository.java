package com.nirikshan.inspection;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface PublicProjectUpdateRepository extends JpaRepository<PublicProjectUpdate, UUID> {
    Optional<PublicProjectUpdate> findByOfflineDraftId(String offlineDraftId);
    List<PublicProjectUpdate> findByReviewStatusOrderByServerReceivedAtDesc(String reviewStatus);
    List<PublicProjectUpdate> findByProjectDistrictIgnoreCaseAndReviewStatusOrderByServerReceivedAtDesc(
            String district, String reviewStatus);
    Optional<PublicProjectUpdate> findFirstByProjectIdAndPublishedToPublicTrueOrderByReviewedAtDesc(UUID projectId);
}
