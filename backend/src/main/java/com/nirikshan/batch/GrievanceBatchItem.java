package com.nirikshan.batch;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "grievance_batch_items")
public class GrievanceBatchItem {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "batch_id", nullable = false)
    private UUID batchId;

    @Column(name = "request_id", nullable = false, unique = true)
    private UUID requestId;

    @Column(name = "reference_id", nullable = false, length = 64)
    private String referenceId;

    @Column(name = "included_at", nullable = false)
    private OffsetDateTime includedAt;

    @Column(name = "ai_processed", nullable = false)
    private boolean aiProcessed = false;

    @Column(name = "ai_category", length = 64)
    private String aiCategory;

    @Column(name = "ai_validation_status", length = 48)
    private String aiValidationStatus;

    @Column(name = "ai_priority", length = 24)
    private String aiPriority;

    @Column(name = "ai_sensitivity_flag", nullable = false)
    private boolean aiSensitivityFlag = false;

    @Column(name = "ai_duplicate_group_code", length = 64)
    private String aiDuplicateGroupCode;

    @Column(name = "ai_recommended_department", length = 64)
    private String aiRecommendedDepartment;

    @Column(name = "ai_summary", columnDefinition = "TEXT")
    private String aiSummary;

    @Column(name = "routed_inspector_ref", length = 128)
    private String routedInspectorRef;

    @Column(name = "routing_status", length = 48)
    private String routingStatus;

    @Column(name = "routing_reason", columnDefinition = "TEXT")
    private String routingReason;

    @PrePersist
    void onCreate() {
        if (includedAt == null) includedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getBatchId() { return batchId; }
    public void setBatchId(UUID batchId) { this.batchId = batchId; }
    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public String getReferenceId() { return referenceId; }
    public void setReferenceId(String referenceId) { this.referenceId = referenceId; }
    public OffsetDateTime getIncludedAt() { return includedAt; }
    public void setIncludedAt(OffsetDateTime includedAt) { this.includedAt = includedAt; }
    public boolean isAiProcessed() { return aiProcessed; }
    public void setAiProcessed(boolean aiProcessed) { this.aiProcessed = aiProcessed; }
    public String getAiCategory() { return aiCategory; }
    public void setAiCategory(String aiCategory) { this.aiCategory = aiCategory; }
    public String getAiValidationStatus() { return aiValidationStatus; }
    public void setAiValidationStatus(String aiValidationStatus) { this.aiValidationStatus = aiValidationStatus; }
    public String getAiPriority() { return aiPriority; }
    public void setAiPriority(String aiPriority) { this.aiPriority = aiPriority; }
    public boolean isAiSensitivityFlag() { return aiSensitivityFlag; }
    public void setAiSensitivityFlag(boolean aiSensitivityFlag) { this.aiSensitivityFlag = aiSensitivityFlag; }
    public String getAiDuplicateGroupCode() { return aiDuplicateGroupCode; }
    public void setAiDuplicateGroupCode(String aiDuplicateGroupCode) { this.aiDuplicateGroupCode = aiDuplicateGroupCode; }
    public String getAiRecommendedDepartment() { return aiRecommendedDepartment; }
    public void setAiRecommendedDepartment(String aiRecommendedDepartment) { this.aiRecommendedDepartment = aiRecommendedDepartment; }
    public String getAiSummary() { return aiSummary; }
    public void setAiSummary(String aiSummary) { this.aiSummary = aiSummary; }
    public String getRoutedInspectorRef() { return routedInspectorRef; }
    public void setRoutedInspectorRef(String routedInspectorRef) { this.routedInspectorRef = routedInspectorRef; }
    public String getRoutingStatus() { return routingStatus; }
    public void setRoutingStatus(String routingStatus) { this.routingStatus = routingStatus; }
    public String getRoutingReason() { return routingReason; }
    public void setRoutingReason(String routingReason) { this.routingReason = routingReason; }
}
