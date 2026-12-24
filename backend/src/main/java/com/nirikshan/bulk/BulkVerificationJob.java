package com.nirikshan.bulk;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "bulk_verification_jobs")
public class BulkVerificationJob {
    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "job_reference", length = 64, nullable = false, unique = true)
    private String jobReference;

    @Column(name = "batch_id")
    private UUID batchId;

    @Column(name = "source_system", length = 120, nullable = false)
    private String sourceSystem = "EXTERNAL_DATASET_UPLOAD";

    @Column(name = "file_name", length = 255, nullable = false)
    private String fileName;

    @Column(name = "file_format", length = 16, nullable = false)
    private String fileFormat;

    @Column(name = "file_checksum", length = 128)
    private String fileChecksum;

    @Column(name = "is_sandbox_demo", nullable = false)
    private boolean sandboxDemo = false;

    @Column(name = "status", length = 32, nullable = false)
    private String status = "QUEUED";

    @Column(name = "total_records", nullable = false)
    private int totalRecords = 0;

    @Column(name = "eligible_records", nullable = false)
    private int eligibleRecords = 0;

    @Column(name = "processed_records", nullable = false)
    private int processedRecords = 0;

    @Column(name = "no_anomaly_count", nullable = false)
    private int noAnomalyCount = 0;

    @Column(name = "anomaly_count", nullable = false)
    private int anomalyCount = 0;

    @Column(name = "duplicate_group_count", nullable = false)
    private int duplicateGroupCount = 0;

    @Column(name = "delay_risk_count", nullable = false)
    private int delayRiskCount = 0;

    @Column(name = "progress_mismatch_count", nullable = false)
    private int progressMismatchCount = 0;

    @Column(name = "visual_mismatch_count", nullable = false)
    private int visualMismatchCount = 0;

    @Column(name = "insufficient_data_count", nullable = false)
    private int insufficientDataCount = 0;

    @Column(name = "human_review_count", nullable = false)
    private int humanReviewCount = 0;

    @Column(name = "failed_records", nullable = false)
    private int failedRecords = 0;

    @Column(name = "created_by", length = 128, nullable = false)
    private String createdBy;

    @Column(name = "created_role", length = 64, nullable = false)
    private String createdRole;

    @Column(name = "error_summary", columnDefinition = "TEXT")
    private String errorSummary;

    @Column(name = "started_at", nullable = false)
    private OffsetDateTime startedAt;

    @Column(name = "completed_at")
    private OffsetDateTime completedAt;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID();
        if (startedAt == null) startedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getJobReference() { return jobReference; }
    public void setJobReference(String jobReference) { this.jobReference = jobReference; }
    public UUID getBatchId() { return batchId; }
    public void setBatchId(UUID batchId) { this.batchId = batchId; }
    public String getSourceSystem() { return sourceSystem; }
    public void setSourceSystem(String sourceSystem) { this.sourceSystem = sourceSystem; }
    public String getFileName() { return fileName; }
    public void setFileName(String fileName) { this.fileName = fileName; }
    public String getFileFormat() { return fileFormat; }
    public void setFileFormat(String fileFormat) { this.fileFormat = fileFormat; }
    public String getFileChecksum() { return fileChecksum; }
    public void setFileChecksum(String fileChecksum) { this.fileChecksum = fileChecksum; }
    public boolean isSandboxDemo() { return sandboxDemo; }
    public void setSandboxDemo(boolean sandboxDemo) { this.sandboxDemo = sandboxDemo; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getTotalRecords() { return totalRecords; }
    public void setTotalRecords(int totalRecords) { this.totalRecords = totalRecords; }
    public int getEligibleRecords() { return eligibleRecords; }
    public void setEligibleRecords(int eligibleRecords) { this.eligibleRecords = eligibleRecords; }
    public int getProcessedRecords() { return processedRecords; }
    public void setProcessedRecords(int processedRecords) { this.processedRecords = processedRecords; }
    public int getNoAnomalyCount() { return noAnomalyCount; }
    public void setNoAnomalyCount(int noAnomalyCount) { this.noAnomalyCount = noAnomalyCount; }
    public int getAnomalyCount() { return anomalyCount; }
    public void setAnomalyCount(int anomalyCount) { this.anomalyCount = anomalyCount; }
    public int getDuplicateGroupCount() { return duplicateGroupCount; }
    public void setDuplicateGroupCount(int duplicateGroupCount) { this.duplicateGroupCount = duplicateGroupCount; }
    public int getDelayRiskCount() { return delayRiskCount; }
    public void setDelayRiskCount(int delayRiskCount) { this.delayRiskCount = delayRiskCount; }
    public int getProgressMismatchCount() { return progressMismatchCount; }
    public void setProgressMismatchCount(int progressMismatchCount) { this.progressMismatchCount = progressMismatchCount; }
    public int getVisualMismatchCount() { return visualMismatchCount; }
    public void setVisualMismatchCount(int visualMismatchCount) { this.visualMismatchCount = visualMismatchCount; }
    public int getInsufficientDataCount() { return insufficientDataCount; }
    public void setInsufficientDataCount(int insufficientDataCount) { this.insufficientDataCount = insufficientDataCount; }
    public int getHumanReviewCount() { return humanReviewCount; }
    public void setHumanReviewCount(int humanReviewCount) { this.humanReviewCount = humanReviewCount; }
    public int getFailedRecords() { return failedRecords; }
    public void setFailedRecords(int failedRecords) { this.failedRecords = failedRecords; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public String getCreatedRole() { return createdRole; }
    public void setCreatedRole(String createdRole) { this.createdRole = createdRole; }
    public String getErrorSummary() { return errorSummary; }
    public void setErrorSummary(String errorSummary) { this.errorSummary = errorSummary; }
    public OffsetDateTime getStartedAt() { return startedAt; }
    public void setStartedAt(OffsetDateTime startedAt) { this.startedAt = startedAt; }
    public OffsetDateTime getCompletedAt() { return completedAt; }
    public void setCompletedAt(OffsetDateTime completedAt) { this.completedAt = completedAt; }
}
