package com.nirikshan.routing;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface GrievanceCategoryRegistryRepository
        extends JpaRepository<GrievanceCategoryRegistry, String> {

    Optional<GrievanceCategoryRegistry> findByCategoryIdAndActiveTrue(String categoryId);

    List<GrievanceCategoryRegistry> findByCategoryNameIgnoreCaseAndActiveTrueOrderBySubcategoryAsc(
            String categoryName);
}