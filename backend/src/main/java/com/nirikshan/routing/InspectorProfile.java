package com.nirikshan.routing;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "inspector_profiles")
public class InspectorProfile {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "actor_ref", length = 128, nullable = false, unique = true)
    private String actorRef;

    @Column(name = "full_name", length = 160, nullable = false)
    private String fullName;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "department_id", nullable = false)
    private Department department;

    @Column(name = "specialization", length = 64, nullable = false)
    private String specialization;

    @Column(name = "state", length = 64, nullable = false)
    private String state;

    @Column(name = "district", length = 64, nullable = false)
    private String district;

    @Column(name = "block_tehsil", length = 128)
    private String blockTehsil;

    @Column(name = "village_town", length = 128)
    private String villageTown;

    @Column(name = "available", nullable = false)
    private Boolean available = Boolean.TRUE;

    @Column(name = "active_workload", nullable = false)
    private Integer activeWorkload = 0;

    @Column(name = "max_workload", nullable = false)
    private Integer maxWorkload = 10;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    public InspectorProfile() {}

    @PrePersist
    public void prePersist() {
        if (this.id == null) this.id = UUID.randomUUID();
        if (this.createdAt == null) this.createdAt = OffsetDateTime.now();
        if (this.updatedAt == null) this.updatedAt = OffsetDateTime.now();
        if (this.available == null) this.available = Boolean.TRUE;
        if (this.activeWorkload == null) this.activeWorkload = 0;
        if (this.maxWorkload == null) this.maxWorkload = 10;
    }

    @PreUpdate
    public void preUpdate() {
        this.updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getActorRef() { return actorRef; }
    public void setActorRef(String actorRef) { this.actorRef = actorRef; }
    public String getFullName() { return fullName; }
    public void setFullName(String fullName) { this.fullName = fullName; }
    public Department getDepartment() { return department; }
    public void setDepartment(Department department) { this.department = department; }
    public String getSpecialization() { return specialization; }
    public void setSpecialization(String specialization) { this.specialization = specialization; }
    public String getState() { return state; }
    public void setState(String state) { this.state = state; }
    public String getDistrict() { return district; }
    public void setDistrict(String district) { this.district = district; }
    public String getBlockTehsil() { return blockTehsil; }
    public void setBlockTehsil(String blockTehsil) { this.blockTehsil = blockTehsil; }
    public String getVillageTown() { return villageTown; }
    public void setVillageTown(String villageTown) { this.villageTown = villageTown; }
    public Boolean getAvailable() { return available; }
    public void setAvailable(Boolean available) { this.available = available; }
    public Integer getActiveWorkload() { return activeWorkload; }
    public void setActiveWorkload(Integer activeWorkload) { this.activeWorkload = activeWorkload; }
    public Integer getMaxWorkload() { return maxWorkload; }
    public void setMaxWorkload(Integer maxWorkload) { this.maxWorkload = maxWorkload; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
