package com.nirikshan.routing.coordination;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DepartmentDependencyRepository extends JpaRepository<DepartmentDependency, UUID> {
    List<DepartmentDependency> findByRequestIdOrderByCreatedAtAsc(UUID requestId);
    Optional<DepartmentDependency> findByRequestIdAndDepartmentCodeIgnoreCase(UUID requestId, String departmentCode);
}
