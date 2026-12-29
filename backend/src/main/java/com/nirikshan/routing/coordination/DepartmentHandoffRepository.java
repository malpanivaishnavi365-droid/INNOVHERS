package com.nirikshan.routing.coordination;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface DepartmentHandoffRepository extends JpaRepository<DepartmentHandoff, UUID> {
    List<DepartmentHandoff> findByRequestIdOrderByHopNumberAscCreatedAtAsc(UUID requestId);
}
