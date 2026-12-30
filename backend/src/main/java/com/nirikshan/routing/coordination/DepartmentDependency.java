package com.nirikshan.routing.coordination;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "grievance_department_dependencies")
public class DepartmentDependency {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "request_id", nullable = false)
    private UUID requestId;

    @Column(name = "reference_id", length = 64, nullable = false)
    private String referenceId;

    @Column(name = "department_code", length = 64, nullable = false)
    private String departmentCode;

    @Column(name = "dependency_role", length = 24, nullable = false)
    private String dependencyRole; // PRIMARY | SUPPORTING

    @Column(name = "status", length = 32, nullable = false)
    private String status = "PENDING"; // PENDING | IN_PROGRESS | COMPLETED | BLOCKED

    @Column(name = "assigned_authority_ref", length = 128)
    private String assignedAuthorityRef;

    @Column(name = "dependency_reason", columnDefinition = "TEXT", nullable = false)
    private String dependencyReason;

    @Column(name = "created_by", length = 120, nullable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "resolved_at")
    private OffsetDateTime resolvedAt;

    @Column(name = "deadline_at")
    private OffsetDateTime deadlineAt;

    @Column(name = "prerequisite_department_code", length = 64)
    private String prerequisiteDepartmentCode;

    @PrePersist
    public void prePersist() {
        if (id == null) id = UUID.randomUUID();
        if (createdAt == null) createdAt = OffsetDateTime.now();
        if (status == null) status = "PENDING";
        if (deadlineAt == null) deadlineAt = createdAt.plusDays(5);
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public String getReferenceId() { return referenceId; }
    public void setReferenceId(String referenceId) { this.referenceId = referenceId; }
    public String getDepartmentCode() { return departmentCode; }
    public void setDepartmentCode(String departmentCode) { this.departmentCode = departmentCode; }
    public String getDependencyRole() { return dependencyRole; }
    public void setDependencyRole(String dependencyRole) { this.dependencyRole = dependencyRole; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getAssignedAuthorityRef() { return assignedAuthorityRef; }
    public void setAssignedAuthorityRef(String assignedAuthorityRef) { this.assignedAuthorityRef = assignedAuthorityRef; }
    public String getDependencyReason() { return dependencyReason; }
    public void setDependencyReason(String dependencyReason) { this.dependencyReason = dependencyReason; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getResolvedAt() { return resolvedAt; }
    public void setResolvedAt(OffsetDateTime resolvedAt) { this.resolvedAt = resolvedAt; }
    public OffsetDateTime getDeadlineAt() { return deadlineAt; }
    public void setDeadlineAt(OffsetDateTime deadlineAt) { this.deadlineAt = deadlineAt; }
    public String getPrerequisiteDepartmentCode() { return prerequisiteDepartmentCode; }
    public void setPrerequisiteDepartmentCode(String prerequisiteDepartmentCode) { this.prerequisiteDepartmentCode = prerequisiteDepartmentCode; }
}
