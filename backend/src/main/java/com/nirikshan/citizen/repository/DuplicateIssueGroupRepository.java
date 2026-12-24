package com.nirikshan.citizen.repository;

import com.nirikshan.citizen.entity.DuplicateIssueGroup;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface DuplicateIssueGroupRepository extends JpaRepository<DuplicateIssueGroup, UUID> {
    Optional<DuplicateIssueGroup> findByGroupCode(String groupCode);
}
