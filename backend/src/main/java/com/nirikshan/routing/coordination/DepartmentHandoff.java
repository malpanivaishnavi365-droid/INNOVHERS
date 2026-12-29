package com.nirikshan.routing.coordination;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "grievance_department_handoffs")
public class DepartmentHandoff {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "request_id", nullable = false)
    private UUID requestId;

    @Column(name = "reference_id", length = 64, nullable = false)
    private String referenceId;

    @Column(name = "hop_number", nullable = false)
    private int hopNumber;

    @Column(name = "from_department_code", length = 64, nullable = false)
    private String fromDepartmentCode;

    @Column(name = "to_department_code", length = 64, nullable = false)
    private String toDepartmentCode;

    @Column(name = "reason", columnDefinition = "TEXT", nullable = false)
    private String reason;

    @Column(name = "status", length = 32, nullable = false)
    private String status; // REQUESTED | COMPLETED | REJECTED | LOOP_BLOCKED

    @Column(name = "loop_detected", nullable = false)
    private boolean loopDetected = false;

    @Column(name = "initiated_by", length = 120, nullable = false)
    private String initiatedBy;

    @Column(name = "initiated_role", length = 64, nullable = false)
    private String initiatedRole;

    @Column(name = "approved_by", length = 120)
    private String approvedBy;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "completed_at")
    private OffsetDateTime completedAt;

    @PrePersist
    public void prePersist() {
        if (id == null) id = UUID.randomUUID();
        if (createdAt == null) createdAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public String getReferenceId() { return referenceId; }
    public void setReferenceId(String referenceId) { this.referenceId = referenceId; }
    public int getHopNumber() { return hopNumber; }
    public void setHopNumber(int hopNumber) { this.hopNumber = hopNumber; }
    public String getFromDepartmentCode() { return fromDepartmentCode; }
    public void setFromDepartmentCode(String fromDepartmentCode) { this.fromDepartmentCode = fromDepartmentCode; }
    public String getToDepartmentCode() { return toDepartmentCode; }
    public void setToDepartmentCode(String toDepartmentCode) { this.toDepartmentCode = toDepartmentCode; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public boolean isLoopDetected() { return loopDetected; }
    public void setLoopDetected(boolean loopDetected) { this.loopDetected = loopDetected; }
    public String getInitiatedBy() { return initiatedBy; }
    public void setInitiatedBy(String initiatedBy) { this.initiatedBy = initiatedBy; }
    public String getInitiatedRole() { return initiatedRole; }
    public void setInitiatedRole(String initiatedRole) { this.initiatedRole = initiatedRole; }
    public String getApprovedBy() { return approvedBy; }
    public void setApprovedBy(String approvedBy) { this.approvedBy = approvedBy; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getCompletedAt() { return completedAt; }
    public void setCompletedAt(OffsetDateTime completedAt) { this.completedAt = completedAt; }
}
