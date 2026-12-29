package com.nirikshan.analytics.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "incident_groups")
public class IncidentGroup {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "incident_key", length = 160, nullable = false, unique = true)
    private String incidentKey;

    @Column(name = "category", length = 64, nullable = false)
    private String category;

    @Column(name = "state", length = 100, nullable = false)
    private String state;

    @Column(name = "district", length = 100, nullable = false)
    private String district;

    @Column(name = "block_taluka", length = 100)
    private String blockTaluka;

    @Column(name = "village_locality", length = 150, nullable = false)
    private String villageLocality;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "geo_confidence", length = 32, nullable = false)
    private String geoConfidence = "LOCALITY_HIERARCHY";

    @Column(name = "first_reported_at", nullable = false)
    private OffsetDateTime firstReportedAt;

    @Column(name = "last_reported_at", nullable = false)
    private OffsetDateTime lastReportedAt;

    @Column(name = "report_count", nullable = false)
    private int reportCount = 1;

    @Column(name = "grievance_refs_json", columnDefinition = "TEXT", nullable = false)
    private String grievanceRefsJson;

    @Column(name = "repair_recorded", nullable = false)
    private boolean repairRecorded = false;

    @Column(name = "latest_repair_at")
    private OffsetDateTime latestRepairAt;

    @Column(name = "field_verification_status", length = 64)
    private String fieldVerificationStatus;

    @Column(name = "evidence_assessment_summary", columnDefinition = "TEXT")
    private String evidenceAssessmentSummary;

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
    }

    @PreUpdate
    void preUpdate() {
        updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getIncidentKey() { return incidentKey; }
    public void setIncidentKey(String incidentKey) { this.incidentKey = incidentKey; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getState() { return state; }
    public void setState(String state) { this.state = state; }
    public String getDistrict() { return district; }
    public void setDistrict(String district) { this.district = district; }
    public String getBlockTaluka() { return blockTaluka; }
    public void setBlockTaluka(String blockTaluka) { this.blockTaluka = blockTaluka; }
    public String getVillageLocality() { return villageLocality; }
    public void setVillageLocality(String villageLocality) { this.villageLocality = villageLocality; }
    public BigDecimal getLatitude() { return latitude; }
    public void setLatitude(BigDecimal latitude) { this.latitude = latitude; }
    public BigDecimal getLongitude() { return longitude; }
    public void setLongitude(BigDecimal longitude) { this.longitude = longitude; }
    public String getGeoConfidence() { return geoConfidence; }
    public void setGeoConfidence(String geoConfidence) { this.geoConfidence = geoConfidence; }
    public OffsetDateTime getFirstReportedAt() { return firstReportedAt; }
    public void setFirstReportedAt(OffsetDateTime firstReportedAt) { this.firstReportedAt = firstReportedAt; }
    public OffsetDateTime getLastReportedAt() { return lastReportedAt; }
    public void setLastReportedAt(OffsetDateTime lastReportedAt) { this.lastReportedAt = lastReportedAt; }
    public int getReportCount() { return reportCount; }
    public void setReportCount(int reportCount) { this.reportCount = reportCount; }
    public String getGrievanceRefsJson() { return grievanceRefsJson; }
    public void setGrievanceRefsJson(String grievanceRefsJson) { this.grievanceRefsJson = grievanceRefsJson; }
    public boolean isRepairRecorded() { return repairRecorded; }
    public void setRepairRecorded(boolean repairRecorded) { this.repairRecorded = repairRecorded; }
    public OffsetDateTime getLatestRepairAt() { return latestRepairAt; }
    public void setLatestRepairAt(OffsetDateTime latestRepairAt) { this.latestRepairAt = latestRepairAt; }
    public String getFieldVerificationStatus() { return fieldVerificationStatus; }
    public void setFieldVerificationStatus(String fieldVerificationStatus) { this.fieldVerificationStatus = fieldVerificationStatus; }
    public String getEvidenceAssessmentSummary() { return evidenceAssessmentSummary; }
    public void setEvidenceAssessmentSummary(String evidenceAssessmentSummary) { this.evidenceAssessmentSummary = evidenceAssessmentSummary; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
