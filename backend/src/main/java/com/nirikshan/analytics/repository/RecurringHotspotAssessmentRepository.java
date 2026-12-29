package com.nirikshan.analytics.repository;

import com.nirikshan.analytics.entity.RecurringHotspotAssessment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RecurringHotspotAssessmentRepository extends JpaRepository<RecurringHotspotAssessment, UUID> {
    Optional<RecurringHotspotAssessment> findByHotspotKey(String hotspotKey);
    List<RecurringHotspotAssessment> findByDistrictIgnoreCaseOrderByUpdatedAtDesc(String district);
    List<RecurringHotspotAssessment> findAllByOrderByUpdatedAtDesc();
}
