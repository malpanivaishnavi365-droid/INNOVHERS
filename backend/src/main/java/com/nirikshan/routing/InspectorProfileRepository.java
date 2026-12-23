package com.nirikshan.routing;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface InspectorProfileRepository extends JpaRepository<InspectorProfile, UUID> {
    Optional<InspectorProfile> findByActorRef(String actorRef);
    List<InspectorProfile> findBySpecializationIgnoreCaseAndDistrictIgnoreCaseAndAvailableTrue(
            String specialization, String district);
    List<InspectorProfile> findByDistrictIgnoreCase(String district);
}
