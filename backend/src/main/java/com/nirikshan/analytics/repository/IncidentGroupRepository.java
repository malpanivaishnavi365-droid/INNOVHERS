package com.nirikshan.analytics.repository;

import com.nirikshan.analytics.entity.IncidentGroup;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface IncidentGroupRepository extends JpaRepository<IncidentGroup, UUID> {
    Optional<IncidentGroup> findByIncidentKey(String incidentKey);
    List<IncidentGroup> findByDistrictIgnoreCaseOrderByLastReportedAtDesc(String district);
    List<IncidentGroup> findAllByOrderByLastReportedAtDesc();
}
