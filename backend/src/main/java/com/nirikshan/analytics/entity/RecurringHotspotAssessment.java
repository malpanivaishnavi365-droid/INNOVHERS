package com.nirikshan.analytics.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "recurring_hotspot_assessments")
public class RecurringHotspotAssessment {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "hotspot_key", length = 160, nullable = false, unique = true)
    private String hotspotKey;

    @Column(name = "state", length = 100, nullable = false)
    private String state;

    @Column(name = "district", length = 100, nullable = false)
    private String district;

    @Column(name = "block_taluka", length = 100)
    private String blockTaluka;

    @Column(name = "village_locality", length = 150, nullable = false)
    private String villageLocality;

    @Column(name = "category", length = 64, nullable = false)
    private String category;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "geo_confidence", length = 32, nullable = false)
    private String geoConfidence = "LOCALITY_HIERARCHY";

    @Column(name = "distinct_incident_count", nullable = false)
    private int distinctIncidentCount;

    @Column(name = "total_report_count", nullable = false)
    private int totalReportCount;

    @Column(name = "incident_ids_json", columnDefinition = "TEXT", nullable = false)
    private String incidentIdsJson;

    @Column(name = "supporting_grievance_refs_json", columnDefinition = "TEXT", nullable = false)
    private String supportingGrievanceRefsJson;

    @Column(name = "incident_dates_json", columnDefinition = "TEXT", nullable = false)
    private String incidentDatesJson;

    @Column(name = "earlier_repair_dates_json", columnDefinition = "TEXT")
    private String earlierRepairDatesJson;

    @Column(name = "field_verification_statuses_json", columnDefinition = "TEXT")
    private String fieldVerificationStatusesJson;

    @Column(name = "pattern_summary", columnDefinition = "TEXT", nullable = false)
    private String patternSummary;

    @Column(name = "root_cause_hypothesis", columnDefinition = "TEXT", nullable = false)
    private String rootCauseHypothesis;

    @Column(name = "supporting_evidence_summary", columnDefinition = "TEXT", nullable = false)
    private String supportingEvidenceSummary;

    @Column(name = "missing_info_uncertainty", columnDefinition = "TEXT", nullable = false)
    private String missingInfoUncertainty;

    @Column(name = "evidence_strength", length = 24, nullable = false)
    private String evidenceStrength = "MODERATE";

    @Column(name = "recommended_inspection", columnDefinition = "TEXT", nullable = false)
    private String recommendedInspection;

    @Column(name = "recommendation_reason", columnDefinition = "TEXT", nullable = false)
    private String recommendationReason;

    @Column(name = "review_status", length = 48, nullable = false)
    private String reviewStatus = "PENDING_REVIEW";

    @Column(name = "reviewed_by_actor", length = 128)
    private String reviewedByActor;

    @Column(name = "reviewed_by_role", length = 64)
    private String reviewedByRole;

    @Column(name = "reviewer_notes", columnDefinition = "TEXT")
    private String reviewerNotes;

    @Column(name = "reviewed_at")
    private OffsetDateTime reviewedAt;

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
        if (reviewStatus == null || reviewStatus.isBlank()) reviewStatus = "PENDING_REVIEW";
    }

    @PreUpdate
    void preUpdate() {
        updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getHotspotKey() { return hotspotKey; }
    public void setHotspotKey(String hotspotKey) { this.hotspotKey = hotspotKey; }
    public String getState() { return state; }
    public void setState(String state) { this.state = state; }
    public String getDistrict() { return district; }
    public void setDistrict(String district) { this.district = district; }
    public String getBlockTaluka() { return blockTaluka; }
    public void setBlockTaluka(String blockTaluka) { this.blockTaluka = blockTaluka; }
    public String getVillageLocality() { return villageLocality; }
    public void setVillageLocality(String villageLocality) { this.villageLocality = villageLocality; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public BigDecimal getLatitude() { return latitude; }
    public void setLatitude(BigDecimal latitude) { this.latitude = latitude; }
    public BigDecimal getLongitude() { return longitude; }
    public void setLongitude(BigDecimal longitude) { this.longitude = longitude; }
    public String getGeoConfidence() { return geoConfidence; }
    public void setGeoConfidence(String geoConfidence) { this.geoConfidence = geoConfidence; }
    public int getDistinctIncidentCount() { return distinctIncidentCount; }
    public void setDistinctIncidentCount(int distinctIncidentCount) { this.distinctIncidentCount = distinctIncidentCount; }
    public int getTotalReportCount() { return totalReportCount; }
    public void setTotalReportCount(int totalReportCount) { this.totalReportCount = totalReportCount; }
    public String getIncidentIdsJson() { return incidentIdsJson; }
    public void setIncidentIdsJson(String incidentIdsJson) { this.incidentIdsJson = incidentIdsJson; }
    public String getSupportingGrievanceRefsJson() { return supportingGrievanceRefsJson; }
    public void setSupportingGrievanceRefsJson(String supportingGrievanceRefsJson) { this.supportingGrievanceRefsJson = supportingGrievanceRefsJson; }
    public String getIncidentDatesJson() { return incidentDatesJson; }
    public void setIncidentDatesJson(String incidentDatesJson) { this.incidentDatesJson = incidentDatesJson; }
    public String getEarlierRepairDatesJson() { return earlierRepairDatesJson; }
    public void setEarlierRepairDatesJson(String earlierRepairDatesJson) { this.earlierRepairDatesJson = earlierRepairDatesJson; }
    public String getFieldVerificationStatusesJson() { return fieldVerificationStatusesJson; }
    public void setFieldVerificationStatusesJson(String fieldVerificationStatusesJson) { this.fieldVerificationStatusesJson = fieldVerificationStatusesJson; }
    public String getPatternSummary() { return patternSummary; }
    public void setPatternSummary(String patternSummary) { this.patternSummary = patternSummary; }
    public String getRootCauseHypothesis() { return rootCauseHypothesis; }
    public void setRootCauseHypothesis(String rootCauseHypothesis) { this.rootCauseHypothesis = rootCauseHypothesis; }
    public String getSupportingEvidenceSummary() { return supportingEvidenceSummary; }
    public void setSupportingEvidenceSummary(String supportingEvidenceSummary) { this.supportingEvidenceSummary = supportingEvidenceSummary; }
    public String getMissingInfoUncertainty() { return missingInfoUncertainty; }
    public void setMissingInfoUncertainty(String missingInfoUncertainty) { this.missingInfoUncertainty = missingInfoUncertainty; }
    public String getEvidenceStrength() { return evidenceStrength; }
    public void setEvidenceStrength(String evidenceStrength) { this.evidenceStrength = evidenceStrength; }
    public String getRecommendedInspection() { return recommendedInspection; }
    public void setRecommendedInspection(String recommendedInspection) { this.recommendedInspection = recommendedInspection; }
    public String getRecommendationReason() { return recommendationReason; }
    public void setRecommendationReason(String recommendationReason) { this.recommendationReason = recommendationReason; }
    public String getReviewStatus() { return reviewStatus; }
    public void setReviewStatus(String reviewStatus) { this.reviewStatus = reviewStatus; }
    public String getReviewedByActor() { return reviewedByActor; }
    public void setReviewedByActor(String reviewedByActor) { this.reviewedByActor = reviewedByActor; }
    public String getReviewedByRole() { return reviewedByRole; }
    public void setReviewedByRole(String reviewedByRole) { this.reviewedByRole = reviewedByRole; }
    public String getReviewerNotes() { return reviewerNotes; }
    public void setReviewerNotes(String reviewerNotes) { this.reviewerNotes = reviewerNotes; }
    public OffsetDateTime getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(OffsetDateTime reviewedAt) { this.reviewedAt = reviewedAt; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
