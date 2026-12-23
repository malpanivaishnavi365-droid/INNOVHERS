package com.nirikshan.routing;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "case_assignment_history")
public class CaseAssignmentHistory {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "assignment_id", nullable = false)
    private CaseAssignment assignment;

    @Column(name = "previous_status", length = 32)
    private String previousStatus;

    @Column(name = "new_status", length = 32, nullable = false)
    private String newStatus;

    @Column(name = "previous_inspector_ref", length = 128)
    private String previousInspectorRef;

    @Column(name = "new_inspector_ref", length = 128)
    private String newInspectorRef;

    @Column(name = "reason", columnDefinition = "TEXT", nullable = false)
    private String reason;

    @Column(name = "changed_by_actor", length = 128, nullable = false)
    private String changedByActor;

    @Column(name = "changed_at", nullable = false)
    private OffsetDateTime changedAt;

    public CaseAssignmentHistory() {}

    @PrePersist
    public void prePersist() {
        if (this.id == null) this.id = UUID.randomUUID();
        if (this.changedAt == null) this.changedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public CaseAssignment getAssignment() { return assignment; }
    public void setAssignment(CaseAssignment assignment) { this.assignment = assignment; }
    public String getPreviousStatus() { return previousStatus; }
    public void setPreviousStatus(String previousStatus) { this.previousStatus = previousStatus; }
    public String getNewStatus() { return newStatus; }
    public void setNewStatus(String newStatus) { this.newStatus = newStatus; }
    public String getPreviousInspectorRef() { return previousInspectorRef; }
    public void setPreviousInspectorRef(String previousInspectorRef) { this.previousInspectorRef = previousInspectorRef; }
    public String getNewInspectorRef() { return newInspectorRef; }
    public void setNewInspectorRef(String newInspectorRef) { this.newInspectorRef = newInspectorRef; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getChangedByActor() { return changedByActor; }
    public void setChangedByActor(String changedByActor) { this.changedByActor = changedByActor; }
    public OffsetDateTime getChangedAt() { return changedAt; }
    public void setChangedAt(OffsetDateTime changedAt) { this.changedAt = changedAt; }
}
