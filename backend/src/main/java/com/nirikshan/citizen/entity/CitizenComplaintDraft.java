package com.nirikshan.citizen.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "citizen_complaint_drafts")
public class CitizenComplaintDraft {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "citizen_account_id", nullable = false)
    private UUID citizenAccountId;

    @Column(name = "title", length = 300)
    private String title;

    @Column(name = "category", length = 64)
    private String category;

    @Column(name = "category_id", length = 16)
    private String categoryId;

    @Column(name = "subcategory", length = 255)
    private String subcategory;

    @Column(name = "state", length = 100)
    private String state;

    @Column(name = "district", length = 100)
    private String district;

    @Column(name = "block_taluka", length = 100)
    private String blockTaluka;

    @Column(name = "gram_panchayat", length = 150)
    private String gramPanchayat;

    @Column(name = "village_locality", length = 150)
    private String villageLocality;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "reason_for_need", columnDefinition = "TEXT")
    private String reasonForNeed;

    @Column(name = "estimated_people_affected")
    private Integer estimatedPeopleAffected;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "answers_json", columnDefinition = "TEXT")
    private String answersJson;

    @Column(name = "attachment_meta_json", columnDefinition = "TEXT")
    private String attachmentMetaJson;

    @Column(name = "draft_status", length = 32, nullable = false)
    private String draftStatus = "DRAFT";

    @Column(name = "client_submission_id", length = 128)
    private String clientSubmissionId;

    @Column(name = "last_saved_at", nullable = false)
    private OffsetDateTime lastSavedAt;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @PrePersist
    void prePersist() {
        if (id == null) id = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
        if (lastSavedAt == null) lastSavedAt = now;
        if (draftStatus == null || draftStatus.isBlank()) draftStatus = "DRAFT";
    }

    @PreUpdate
    void preUpdate() {
        OffsetDateTime now = OffsetDateTime.now();
        updatedAt = now;
        lastSavedAt = now;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getCitizenAccountId() { return citizenAccountId; }
    public void setCitizenAccountId(UUID citizenAccountId) { this.citizenAccountId = citizenAccountId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getCategoryId() { return categoryId; }
    public void setCategoryId(String categoryId) { this.categoryId = categoryId; }
    public String getSubcategory() { return subcategory; }
    public void setSubcategory(String subcategory) { this.subcategory = subcategory; }
    public String getState() { return state; }
    public void setState(String state) { this.state = state; }
    public String getDistrict() { return district; }
    public void setDistrict(String district) { this.district = district; }
    public String getBlockTaluka() { return blockTaluka; }
    public void setBlockTaluka(String blockTaluka) { this.blockTaluka = blockTaluka; }
    public String getGramPanchayat() { return gramPanchayat; }
    public void setGramPanchayat(String gramPanchayat) { this.gramPanchayat = gramPanchayat; }
    public String getVillageLocality() { return villageLocality; }
    public void setVillageLocality(String villageLocality) { this.villageLocality = villageLocality; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getReasonForNeed() { return reasonForNeed; }
    public void setReasonForNeed(String reasonForNeed) { this.reasonForNeed = reasonForNeed; }
    public Integer getEstimatedPeopleAffected() { return estimatedPeopleAffected; }
    public void setEstimatedPeopleAffected(Integer estimatedPeopleAffected) { this.estimatedPeopleAffected = estimatedPeopleAffected; }
    public BigDecimal getLatitude() { return latitude; }
    public void setLatitude(BigDecimal latitude) { this.latitude = latitude; }
    public BigDecimal getLongitude() { return longitude; }
    public void setLongitude(BigDecimal longitude) { this.longitude = longitude; }
    public String getAnswersJson() { return answersJson; }
    public void setAnswersJson(String answersJson) { this.answersJson = answersJson; }
    public String getAttachmentMetaJson() { return attachmentMetaJson; }
    public void setAttachmentMetaJson(String attachmentMetaJson) { this.attachmentMetaJson = attachmentMetaJson; }
    public String getDraftStatus() { return draftStatus; }
    public void setDraftStatus(String draftStatus) { this.draftStatus = draftStatus; }
    public String getClientSubmissionId() { return clientSubmissionId; }
    public void setClientSubmissionId(String clientSubmissionId) { this.clientSubmissionId = clientSubmissionId; }
    public OffsetDateTime getLastSavedAt() { return lastSavedAt; }
    public void setLastSavedAt(OffsetDateTime lastSavedAt) { this.lastSavedAt = lastSavedAt; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
