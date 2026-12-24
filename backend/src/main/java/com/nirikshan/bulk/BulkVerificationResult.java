package com.nirikshan.bulk;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "bulk_verification_results")
public class BulkVerificationResult {
    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "job_id", nullable = false)
    private UUID jobId;

    @Column(name = "project_id")
    private UUID projectId;

    @Column(name = "work_code", length = 120, nullable = false)
    private String workCode;

    @Column(name = "project_title", length = 300, nullable = false)
    private String projectTitle;

    @Column(name = "district", length = 100)
    private String district;

    @Column(name = "state", length = 100)
    private String state;

    @Column(name = "work_category", length = 64)
    private String workCategory;

    @Column(name = "verification_status", length = 64, nullable = false)
    private String verificationStatus;

    @Column(name = "verification_priority_score", precision = 6, scale = 2)
    private BigDecimal verificationPriorityScore;

    @Column(name = "data_completeness_index", precision = 5, scale = 4)
    private BigDecimal dataCompletenessIndex;

    @Column(name = "findings_count", nullable = false)
    private int findingsCount = 0;

    @Column(name = "findings_json", columnDefinition = "TEXT")
    private String findingsJson;

    @Column(name = "engine_statuses_json", columnDefinition = "TEXT")
    private String engineStatusesJson;

    @Column(name = "review_status", length = 48, nullable = false)
    private String reviewStatus = "PENDING_REVIEW";

    @Column(name = "reviewed_by", length = 128)
    private String reviewedBy;

    @Column(name = "reviewer_remarks", columnDefinition = "TEXT")
    private String reviewerRemarks;

    @Column(name = "assigned_inspector_ref", length = 128)
    private String assignedInspectorRef;

    @Column(name = "reviewed_at")
    private OffsetDateTime reviewedAt;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID();
        if (createdAt == null) createdAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getJobId() { return jobId; }
    public void setJobId(UUID jobId) { this.jobId = jobId; }
    public UUID getProjectId() { return projectId; }
    public void setProjectId(UUID projectId) { this.projectId = projectId; }
    public String getWorkCode() { return workCode; }
    public void setWorkCode(String workCode) { this.workCode = workCode; }
    public String getProjectTitle() { return projectTitle; }
    public void setProjectTitle(String projectTitle) { this.projectTitle = projectTitle; }
    public String getDistrict() { return district; }
    public void setDistrict(String district) { this.district = district; }
    public String getState() { return state; }
    public void setState(String state) { this.state = state; }
    public String getWorkCategory() { return workCategory; }
    public void setWorkCategory(String workCategory) { this.workCategory = workCategory; }
    public String getVerificationStatus() { return verificationStatus; }
    public void setVerificationStatus(String verificationStatus) { this.verificationStatus = verificationStatus; }
    public BigDecimal getVerificationPriorityScore() { return verificationPriorityScore; }
    public void setVerificationPriorityScore(BigDecimal verificationPriorityScore) { this.verificationPriorityScore = verificationPriorityScore; }
    public BigDecimal getDataCompletenessIndex() { return dataCompletenessIndex; }
    public void setDataCompletenessIndex(BigDecimal dataCompletenessIndex) { this.dataCompletenessIndex = dataCompletenessIndex; }
    public int getFindingsCount() { return findingsCount; }
    public void setFindingsCount(int findingsCount) { this.findingsCount = findingsCount; }
    public String getFindingsJson() { return findingsJson; }
    public void setFindingsJson(String findingsJson) { this.findingsJson = findingsJson; }
    public String getEngineStatusesJson() { return engineStatusesJson; }
    public void setEngineStatusesJson(String engineStatusesJson) { this.engineStatusesJson = engineStatusesJson; }
    public String getReviewStatus() { return reviewStatus; }
    public void setReviewStatus(String reviewStatus) { this.reviewStatus = reviewStatus; }
    public String getReviewedBy() { return reviewedBy; }
    public void setReviewedBy(String reviewedBy) { this.reviewedBy = reviewedBy; }
    public String getReviewerRemarks() { return reviewerRemarks; }
    public void setReviewerRemarks(String reviewerRemarks) { this.reviewerRemarks = reviewerRemarks; }
    public String getAssignedInspectorRef() { return assignedInspectorRef; }
    public void setAssignedInspectorRef(String assignedInspectorRef) { this.assignedInspectorRef = assignedInspectorRef; }
    public OffsetDateTime getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(OffsetDateTime reviewedAt) { this.reviewedAt = reviewedAt; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}
