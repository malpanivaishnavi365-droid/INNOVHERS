package com.nirikshan.citizen.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "duplicate_issue_groups")
public class DuplicateIssueGroup {
    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "group_code", length = 64, nullable = false, unique = true)
    private String groupCode;

    @Column(name = "category", length = 64, nullable = false)
    private String category;

    @Column(name = "district", length = 100, nullable = false)
    private String district;

    @Column(name = "village_locality", length = 150)
    private String villageLocality;

    @Column(name = "canonical_title", length = 300, nullable = false)
    private String canonicalTitle;

    @Column(name = "member_count", nullable = false)
    private int memberCount = 1;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getGroupCode() { return groupCode; }
    public void setGroupCode(String groupCode) { this.groupCode = groupCode; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getDistrict() { return district; }
    public void setDistrict(String district) { this.district = district; }
    public String getVillageLocality() { return villageLocality; }
    public void setVillageLocality(String villageLocality) { this.villageLocality = villageLocality; }
    public String getCanonicalTitle() { return canonicalTitle; }
    public void setCanonicalTitle(String canonicalTitle) { this.canonicalTitle = canonicalTitle; }
    public int getMemberCount() { return memberCount; }
    public void setMemberCount(int memberCount) { this.memberCount = memberCount; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
