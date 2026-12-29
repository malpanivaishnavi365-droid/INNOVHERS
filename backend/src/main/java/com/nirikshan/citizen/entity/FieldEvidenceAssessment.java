package com.nirikshan.citizen.entity;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "field_evidence_assessments")
public class FieldEvidenceAssessment {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "request_id", nullable = false)
    private UUID requestId;

    @Column(name = "reference_id", length = 64, nullable = false)
    private String referenceId;

    @Column(name = "before_photo_id")
    private UUID beforePhotoId;

    @Column(name = "after_photo_id")
    private UUID afterPhotoId;

    @Column(name = "overall_status", length = 32, nullable = false)
    private String overallStatus;

    @Column(name = "visual_comparison_status", length = 48, nullable = false)
    private String visualComparisonStatus;

    @Column(name = "duplicate_reuse_status", length = 48, nullable = false)
    private String duplicateReuseStatus;

    @Column(name = "cropped_copy_status", length = 48, nullable = false)
    private String croppedCopyStatus;

    @Column(name = "location_consistency_status", length = 48, nullable = false)
    private String locationConsistencyStatus;

    @Column(name = "timestamp_consistency_status", length = 48, nullable = false)
    private String timestampConsistencyStatus;

    @Column(name = "image_quality_status", length = 48, nullable = false)
    private String imageQualityStatus;

    @Column(name = "visual_change_summary", columnDefinition = "TEXT", nullable = false)
    private String visualChangeSummary;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "matched_checks", columnDefinition = "jsonb", nullable = false)
    private List<String> matchedChecks = List.of();

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "concern_checks", columnDefinition = "jsonb", nullable = false)
    private List<String> concernChecks = List.of();

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "missing_metadata", columnDefinition = "jsonb", nullable = false)
    private List<String> missingMetadata = List.of();

    @Column(name = "explanation", columnDefinition = "TEXT", nullable = false)
    private String explanation;

    @Column(name = "additional_evidence_requested", nullable = false)
    private boolean additionalEvidenceRequested = false;

    @Column(name = "human_review_required", nullable = false)
    private boolean humanReviewRequired = true;

    @Column(name = "reviewer_decision", length = 32, nullable = false)
    private String reviewerDecision = "PENDING";

    @Column(name = "reviewer_actor", length = 120)
    private String reviewerActor;

    @Column(name = "reviewer_notes", columnDefinition = "TEXT")
    private String reviewerNotes;

    @Column(name = "reviewed_at")
    private OffsetDateTime reviewedAt;

    @Column(name = "created_by", length = 120, nullable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    public void prePersist() {
        if (id == null) id = UUID.randomUUID();
        if (createdAt == null) createdAt = OffsetDateTime.now();
        if (reviewerDecision == null) reviewerDecision = "PENDING";
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public String getReferenceId() { return referenceId; }
    public void setReferenceId(String referenceId) { this.referenceId = referenceId; }
    public UUID getBeforePhotoId() { return beforePhotoId; }
    public void setBeforePhotoId(UUID beforePhotoId) { this.beforePhotoId = beforePhotoId; }
    public UUID getAfterPhotoId() { return afterPhotoId; }
    public void setAfterPhotoId(UUID afterPhotoId) { this.afterPhotoId = afterPhotoId; }
    public String getOverallStatus() { return overallStatus; }
    public void setOverallStatus(String overallStatus) { this.overallStatus = overallStatus; }
    public String getVisualComparisonStatus() { return visualComparisonStatus; }
    public void setVisualComparisonStatus(String visualComparisonStatus) { this.visualComparisonStatus = visualComparisonStatus; }
    public String getDuplicateReuseStatus() { return duplicateReuseStatus; }
    public void setDuplicateReuseStatus(String duplicateReuseStatus) { this.duplicateReuseStatus = duplicateReuseStatus; }
    public String getCroppedCopyStatus() { return croppedCopyStatus; }
    public void setCroppedCopyStatus(String croppedCopyStatus) { this.croppedCopyStatus = croppedCopyStatus; }
    public String getLocationConsistencyStatus() { return locationConsistencyStatus; }
    public void setLocationConsistencyStatus(String locationConsistencyStatus) { this.locationConsistencyStatus = locationConsistencyStatus; }
    public String getTimestampConsistencyStatus() { return timestampConsistencyStatus; }
    public void setTimestampConsistencyStatus(String timestampConsistencyStatus) { this.timestampConsistencyStatus = timestampConsistencyStatus; }
    public String getImageQualityStatus() { return imageQualityStatus; }
    public void setImageQualityStatus(String imageQualityStatus) { this.imageQualityStatus = imageQualityStatus; }
    public String getVisualChangeSummary() { return visualChangeSummary; }
    public void setVisualChangeSummary(String visualChangeSummary) { this.visualChangeSummary = visualChangeSummary; }
    public List<String> getMatchedChecks() { return matchedChecks; }
    public void setMatchedChecks(List<String> matchedChecks) { this.matchedChecks = matchedChecks; }
    public List<String> getConcernChecks() { return concernChecks; }
    public void setConcernChecks(List<String> concernChecks) { this.concernChecks = concernChecks; }
    public List<String> getMissingMetadata() { return missingMetadata; }
    public void setMissingMetadata(List<String> missingMetadata) { this.missingMetadata = missingMetadata; }
    public String getExplanation() { return explanation; }
    public void setExplanation(String explanation) { this.explanation = explanation; }
    public boolean isAdditionalEvidenceRequested() { return additionalEvidenceRequested; }
    public void setAdditionalEvidenceRequested(boolean additionalEvidenceRequested) { this.additionalEvidenceRequested = additionalEvidenceRequested; }
    public boolean isHumanReviewRequired() { return humanReviewRequired; }
    public void setHumanReviewRequired(boolean humanReviewRequired) { this.humanReviewRequired = humanReviewRequired; }
    public String getReviewerDecision() { return reviewerDecision; }
    public void setReviewerDecision(String reviewerDecision) { this.reviewerDecision = reviewerDecision; }
    public String getReviewerActor() { return reviewerActor; }
    public void setReviewerActor(String reviewerActor) { this.reviewerActor = reviewerActor; }
    public String getReviewerNotes() { return reviewerNotes; }
    public void setReviewerNotes(String reviewerNotes) { this.reviewerNotes = reviewerNotes; }
    public OffsetDateTime getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(OffsetDateTime reviewedAt) { this.reviewedAt = reviewedAt; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}
