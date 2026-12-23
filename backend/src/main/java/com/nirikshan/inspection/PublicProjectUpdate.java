package com.nirikshan.inspection;

import com.nirikshan.entity.FieldInspectionReport;
import com.nirikshan.entity.Project;
import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "public_project_updates")
public class PublicProjectUpdate {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "project_id", nullable = false)
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "inspection_report_id")
    private FieldInspectionReport inspectionReport;

    @Column(name = "reported_by_actor", length = 128, nullable = false)
    private String reportedByActor;

    @Column(name = "reported_stage", length = 32, nullable = false)
    private String reportedStage;

    @Column(name = "reported_progress_pct", precision = 5, scale = 2, nullable = false)
    private BigDecimal reportedProgressPct;

    @Column(name = "reported_remarks", columnDefinition = "TEXT")
    private String reportedRemarks;

    @Column(name = "gps_latitude")
    private Double gpsLatitude;

    @Column(name = "gps_longitude")
    private Double gpsLongitude;

    @Column(name = "gps_accuracy_meters")
    private Double gpsAccuracyMeters;

    @Column(name = "offline_draft_id", length = 128, unique = true)
    private String offlineDraftId;

    @Column(name = "client_captured_at")
    private OffsetDateTime clientCapturedAt;

    @Column(name = "server_received_at", nullable = false)
    private OffsetDateTime serverReceivedAt;

    @Column(name = "review_status", length = 32, nullable = false)
    private String reviewStatus = "PENDING_REVIEW";

    @Column(name = "reviewed_by_actor", length = 128)
    private String reviewedByActor;

    @Column(name = "reviewed_at")
    private OffsetDateTime reviewedAt;

    @Column(name = "reviewer_remarks_private", columnDefinition = "TEXT")
    private String reviewerRemarksPrivate;

    @Column(name = "public_summary", columnDefinition = "TEXT")
    private String publicSummary;

    @Column(name = "public_evidence_refs", columnDefinition = "TEXT")
    private String publicEvidenceRefs;

    @Column(name = "published_to_public", nullable = false)
    private Boolean publishedToPublic = Boolean.FALSE;

    public PublicProjectUpdate() {}

    @PrePersist
    public void prePersist() {
        if (this.id == null) this.id = UUID.randomUUID();
        if (this.serverReceivedAt == null) this.serverReceivedAt = OffsetDateTime.now();
        if (this.reviewStatus == null) this.reviewStatus = "PENDING_REVIEW";
        if (this.publishedToPublic == null) this.publishedToPublic = Boolean.FALSE;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public Project getProject() { return project; }
    public void setProject(Project project) { this.project = project; }
    public FieldInspectionReport getInspectionReport() { return inspectionReport; }
    public void setInspectionReport(FieldInspectionReport inspectionReport) { this.inspectionReport = inspectionReport; }
    public String getReportedByActor() { return reportedByActor; }
    public void setReportedByActor(String reportedByActor) { this.reportedByActor = reportedByActor; }
    public String getReportedStage() { return reportedStage; }
    public void setReportedStage(String reportedStage) { this.reportedStage = reportedStage; }
    public BigDecimal getReportedProgressPct() { return reportedProgressPct; }
    public void setReportedProgressPct(BigDecimal reportedProgressPct) { this.reportedProgressPct = reportedProgressPct; }
    public String getReportedRemarks() { return reportedRemarks; }
    public void setReportedRemarks(String reportedRemarks) { this.reportedRemarks = reportedRemarks; }
    public Double getGpsLatitude() { return gpsLatitude; }
    public void setGpsLatitude(Double gpsLatitude) { this.gpsLatitude = gpsLatitude; }
    public Double getGpsLongitude() { return gpsLongitude; }
    public void setGpsLongitude(Double gpsLongitude) { this.gpsLongitude = gpsLongitude; }
    public Double getGpsAccuracyMeters() { return gpsAccuracyMeters; }
    public void setGpsAccuracyMeters(Double gpsAccuracyMeters) { this.gpsAccuracyMeters = gpsAccuracyMeters; }
    public String getOfflineDraftId() { return offlineDraftId; }
    public void setOfflineDraftId(String offlineDraftId) { this.offlineDraftId = offlineDraftId; }
    public OffsetDateTime getClientCapturedAt() { return clientCapturedAt; }
    public void setClientCapturedAt(OffsetDateTime clientCapturedAt) { this.clientCapturedAt = clientCapturedAt; }
    public OffsetDateTime getServerReceivedAt() { return serverReceivedAt; }
    public void setServerReceivedAt(OffsetDateTime serverReceivedAt) { this.serverReceivedAt = serverReceivedAt; }
    public String getReviewStatus() { return reviewStatus; }
    public void setReviewStatus(String reviewStatus) { this.reviewStatus = reviewStatus; }
    public String getReviewedByActor() { return reviewedByActor; }
    public void setReviewedByActor(String reviewedByActor) { this.reviewedByActor = reviewedByActor; }
    public OffsetDateTime getReviewedAt() { return reviewedAt; }
    public void setReviewedAt(OffsetDateTime reviewedAt) { this.reviewedAt = reviewedAt; }
    public String getReviewerRemarksPrivate() { return reviewerRemarksPrivate; }
    public void setReviewerRemarksPrivate(String reviewerRemarksPrivate) { this.reviewerRemarksPrivate = reviewerRemarksPrivate; }
    public String getPublicSummary() { return publicSummary; }
    public void setPublicSummary(String publicSummary) { this.publicSummary = publicSummary; }
    public String getPublicEvidenceRefs() { return publicEvidenceRefs; }
    public void setPublicEvidenceRefs(String publicEvidenceRefs) { this.publicEvidenceRefs = publicEvidenceRefs; }
    public Boolean getPublishedToPublic() { return publishedToPublic; }
    public void setPublishedToPublic(Boolean publishedToPublic) { this.publishedToPublic = publishedToPublic; }
}
