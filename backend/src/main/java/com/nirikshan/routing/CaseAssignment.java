package com.nirikshan.routing;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "case_assignments")
public class CaseAssignment {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "target_type", length = 32, nullable = false)
    private String targetType;

    @Column(name = "target_id", nullable = false)
    private UUID targetId;

    @Column(name = "work_code_or_ref", length = 64)
    private String workCodeOrRef;

    @Column(name = "category", length = 64, nullable = false)
    private String category;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "department_id")
    private Department department;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "inspector_id")
    private InspectorProfile inspector;

    @Column(name = "inspector_actor_ref", length = 128)
    private String inspectorActorRef;

    @Column(name = "district", length = 64, nullable = false)
    private String district;

    @Column(name = "state", length = 64, nullable = false)
    private String state;

    @Column(name = "block_tehsil", length = 128)
    private String blockTehsil;

    @Column(name = "village_town", length = 128)
    private String villageTown;

    @Column(name = "priority", length = 24, nullable = false)
    private String priority = "MEDIUM";

    @Column(name = "status", length = 32, nullable = false)
    private String status;

    @Column(name = "routing_reason", columnDefinition = "TEXT", nullable = false)
    private String routingReason;

    @Column(name = "assigned_by_actor", length = 128, nullable = false)
    private String assignedByActor;

    @Column(name = "actor_provenance", length = 32, nullable = false)
    private String actorProvenance = "SYSTEM";

    @Column(name = "assigned_at", nullable = false)
    private OffsetDateTime assignedAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    public CaseAssignment() {}

    @PrePersist
    public void prePersist() {
        if (this.id == null) this.id = UUID.randomUUID();
        if (this.assignedAt == null) this.assignedAt = OffsetDateTime.now();
        if (this.updatedAt == null) this.updatedAt = OffsetDateTime.now();
        if (this.priority == null) this.priority = "MEDIUM";
        if (this.actorProvenance == null) this.actorProvenance = "SYSTEM";
    }

    @PreUpdate
    public void preUpdate() {
        this.updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getTargetType() { return targetType; }
    public void setTargetType(String targetType) { this.targetType = targetType; }
    public UUID getTargetId() { return targetId; }
    public void setTargetId(UUID targetId) { this.targetId = targetId; }
    public String getWorkCodeOrRef() { return workCodeOrRef; }
    public void setWorkCodeOrRef(String workCodeOrRef) { this.workCodeOrRef = workCodeOrRef; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public Department getDepartment() { return department; }
    public void setDepartment(Department department) { this.department = department; }
    public InspectorProfile getInspector() { return inspector; }
    public void setInspector(InspectorProfile inspector) { this.inspector = inspector; }
    public String getInspectorActorRef() { return inspectorActorRef; }
    public void setInspectorActorRef(String inspectorActorRef) { this.inspectorActorRef = inspectorActorRef; }
    public String getDistrict() { return district; }
    public void setDistrict(String district) { this.district = district; }
    public String getState() { return state; }
    public void setState(String state) { this.state = state; }
    public String getBlockTehsil() { return blockTehsil; }
    public void setBlockTehsil(String blockTehsil) { this.blockTehsil = blockTehsil; }
    public String getVillageTown() { return villageTown; }
    public void setVillageTown(String villageTown) { this.villageTown = villageTown; }
    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getRoutingReason() { return routingReason; }
    public void setRoutingReason(String routingReason) { this.routingReason = routingReason; }
    public String getAssignedByActor() { return assignedByActor; }
    public void setAssignedByActor(String assignedByActor) { this.assignedByActor = assignedByActor; }
    public String getActorProvenance() { return actorProvenance; }
    public void setActorProvenance(String actorProvenance) { this.actorProvenance = actorProvenance; }
    public OffsetDateTime getAssignedAt() { return assignedAt; }
    public void setAssignedAt(OffsetDateTime assignedAt) { this.assignedAt = assignedAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
