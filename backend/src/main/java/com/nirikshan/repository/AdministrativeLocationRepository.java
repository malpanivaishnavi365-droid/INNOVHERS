package com.nirikshan.repository;

import com.nirikshan.entity.AdministrativeLocation;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface AdministrativeLocationRepository extends JpaRepository<AdministrativeLocation, UUID> {
    List<AdministrativeLocation> findByVillageNameIgnoreCase(String villageName);
    List<AdministrativeLocation> findByDistrictNameIgnoreCase(String districtName);
    boolean existsByStateNameIgnoreCaseAndDistrictNameIgnoreCaseAndBlockNameIgnoreCaseAndVillageNameIgnoreCase(
            String stateName, String districtName, String blockName, String villageName);
    void deleteByImportBatchId(UUID importBatchId);
}
