package com.nirikshan.citizen.entity;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "citizen_development_requests")
public class CitizenDevelopmentRequest {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "reference_id", length = 64, nullable = false, unique = true)
    private String referenceId;

    @Column(name = "tracking_token_hash", length = 64, nullable = false)
    private String trackingTokenHash;

    @Column(name = "title", length = 300, nullable = false)
    private String title;

    @Column(name = "category", length = 64, nullable = false)
    private String category;

    @Column(name = "category_id", length = 4)
    private String categoryId;

    @Column(name = "subcategory", length = 255)
    private String subcategory;

    @Column(name = "state", length = 100, nullable = false)
    private String state;

    @Column(name = "district", length = 100, nullable = false)
    private String district;

    @Column(name = "block_taluka", length = 100)
    private String blockTaluka;

    @Column(name = "gram_panchayat", length = 150)
    private String gramPanchayat;

    @Column(name = "village_locality", length = 150, nullable = false)
    private String villageLocality;

    @Column(name = "description", columnDefinition = "TEXT", nullable = false)
    private String description;

    @Column(name = "reason_for_need", columnDefinition = "TEXT", nullable = false)
    private String reasonForNeed;

    @Column(name = "estimated_people_affected")
    private Integer estimatedPeopleAffected;

    @Column(name = "latitude", precision = 9, scale = 6)
    private BigDecimal latitude;

    @Column(name = "longitude", precision = 9, scale = 6)
    private BigDecimal longitude;

    @Column(name = "citizen_name_private", length = 150)
    private String citizenNamePrivate;

    @Column(name = "citizen_contact_private", length = 150)
    private String citizenContactPrivate;

    @Column(name = "consent_given", nullable = false)
    private boolean consentGiven = false;

    @Column(name = "status", length = 64, nullable = false)
    private String status = "SUBMITTED";

    @Column(name = "moderation_status", length = 32, nullable = false)
    private String moderationStatus = "PENDING_MODERATION";

    @Column(name = "eligibility_status", length = 64, nullable = false)
    private String eligibilityStatus = "NOT_ASSESSED";

    @Column(name = "support_count", nullable = false)
    private int supportCount = 0;

    @Column(name = "official_mp_recommendation_ref", length = 120)
    private String officialMpRecommendationRef;

    @Column(name = "official_sanction_order_id")
    private UUID officialSanctionOrderId;

    @Column(name = "linked_project_id")
    private UUID linkedProjectId;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @Column(name = "validation_status", length = 48, nullable = false)
    private String validationStatus = "VALID";

    @Column(name = "validation_reason", columnDefinition = "TEXT")
    private String validationReason;

    @Column(name = "priority_level", length = 24, nullable = false)
    private String priorityLevel = "NORMAL";

    @Column(name = "priority_explanation", columnDefinition = "TEXT")
    private String priorityExplanation;

    @Column(name = "is_confidential", nullable = false)
    private boolean confidential = false;

    @Column(name = "assigned_department_code", length = 64)
    private String assignedDepartmentCode;

    @Column(name = "assigned_authority_ref", length = 128)
    private String assignedAuthorityRef;

    @Column(name = "acknowledged_at")
    private OffsetDateTime acknowledgedAt;

    @Column(name = "accepted_or_rejected_at")
    private OffsetDateTime acceptedOrRejectedAt;

    @Column(name = "response_deadline_at")
    private OffsetDateTime responseDeadlineAt;

    @Column(name = "resolution_target_at")
    private OffsetDateTime resolutionTargetAt;

    @Column(name = "government_response_at")
    private OffsetDateTime governmentResponseAt;

    @Column(name = "government_response_text", columnDefinition = "TEXT")
    private String governmentResponseText;

    @Column(name = "inspector_verified_at")
    private OffsetDateTime inspectorVerifiedAt;

    @Column(name = "district_approved_at")
    private OffsetDateTime districtApprovedAt;

    @Column(name = "citizen_verified_at")
    private OffsetDateTime citizenVerifiedAt;

    @Column(name = "closed_at")
    private OffsetDateTime closedAt;

    @Column(name = "reopened_at")
    private OffsetDateTime reopenedAt;

    @Column(name = "citizen_verification_status", length = 32)
    private String citizenVerificationStatus;

    @Column(name = "citizen_verification_remarks", columnDefinition = "TEXT")
    private String citizenVerificationRemarks;

    @Column(name = "duplicate_group_id")
    private UUID duplicateGroupId;

    @Column(name = "citizen_account_id")
    private UUID citizenAccountId;

    @Column(name = "batch_id")
    private UUID batchId;

    @Column(name = "ai_verification_summary", columnDefinition = "TEXT")
    private String aiVerificationSummary;

    @Column(name = "routed_inspector_ref", length = 128)
    private String routedInspectorRef;

    @Column(name = "policy_version_id", length = 64)
    private String policyVersionId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "intake_answers_json", columnDefinition = "jsonb")
    private String intakeAnswersJson;

    @Column(name = "missing_or_invalid_fields", columnDefinition = "TEXT")
    private String missingOrInvalidFields;

    @Column(name = "evidence_mode", length = 32)
    private String evidenceMode;

    @Column(name = "escalation_hours_spec", length = 32)
    private String escalationHoursSpec;

    @Column(name = "escalation_level", nullable = false)
    private int escalationLevel = 0;

    @Column(name = "escalation_timer_started_at")
    private OffsetDateTime escalationTimerStartedAt;

    @Column(name = "escalation_deadline_at")
    private OffsetDateTime escalationDeadlineAt;

    @Column(name = "human_intervention_flagged", nullable = false)
    private boolean humanInterventionFlagged = false;

    @Column(name = "handoff_count", nullable = false)
    private int handoffCount = 0;

    @Column(name = "handoff_loop_detected", nullable = false)
    private boolean handoffLoopDetected = false;

    @Column(name = "client_submission_id", length = 128, unique = true)
    private String clientSubmissionId;

    @Column(name = "followup_attention_required", nullable = false)
    private boolean followupAttentionRequired = false;

    @Column(name = "followup_attention_reason", columnDefinition = "TEXT")
    private String followupAttentionReason;

    @Column(name = "current_escalation_tier", length = 48, nullable = false)
    private String currentEscalationTier = "DUTY_OFFICER";

    @Column(name = "escalation_owner_ref", length = 128)
    private String escalationOwnerRef;

    @Column(name = "escalation_owner_role", length = 64)
    private String escalationOwnerRole;

    @Column(name = "human_intervention_reason", columnDefinition = "TEXT")
    private String humanInterventionReason;

    @PrePersist
    protected void onCreate() {
        if (id == null) id = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
        if (acknowledgedAt == null) acknowledgedAt = now;
        if (responseDeadlineAt == null) responseDeadlineAt = createdAt.plusDays(7);
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getReferenceId() { return referenceId; }
    public void setReferenceId(String referenceId) { this.referenceId = referenceId; }
    public String getTrackingTokenHash() { return trackingTokenHash; }
    public void setTrackingTokenHash(String trackingTokenHash) { this.trackingTokenHash = trackingTokenHash; }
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
    public String getCitizenNamePrivate() { return citizenNamePrivate; }
    public void setCitizenNamePrivate(String citizenNamePrivate) { this.citizenNamePrivate = citizenNamePrivate; }
    public String getCitizenContactPrivate() { return citizenContactPrivate; }
    public void setCitizenContactPrivate(String citizenContactPrivate) { this.citizenContactPrivate = citizenContactPrivate; }
    public boolean isConsentGiven() { return consentGiven; }
    public void setConsentGiven(boolean consentGiven) { this.consentGiven = consentGiven; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getModerationStatus() { return moderationStatus; }
    public void setModerationStatus(String moderationStatus) { this.moderationStatus = moderationStatus; }
    public String getEligibilityStatus() { return eligibilityStatus; }
    public void setEligibilityStatus(String eligibilityStatus) { this.eligibilityStatus = eligibilityStatus; }
    public int getSupportCount() { return supportCount; }
    public void setSupportCount(int supportCount) { this.supportCount = supportCount; }
    public String getOfficialMpRecommendationRef() { return officialMpRecommendationRef; }
    public void setOfficialMpRecommendationRef(String officialMpRecommendationRef) { this.officialMpRecommendationRef = officialMpRecommendationRef; }
    public UUID getOfficialSanctionOrderId() { return officialSanctionOrderId; }
    public void setOfficialSanctionOrderId(UUID officialSanctionOrderId) { this.officialSanctionOrderId = officialSanctionOrderId; }
    public UUID getLinkedProjectId() { return linkedProjectId; }
    public void setLinkedProjectId(UUID linkedProjectId) { this.linkedProjectId = linkedProjectId; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
    public String getValidationStatus() { return validationStatus; }
    public void setValidationStatus(String validationStatus) { this.validationStatus = validationStatus; }
    public String getValidationReason() { return validationReason; }
    public void setValidationReason(String validationReason) { this.validationReason = validationReason; }
    public String getPriorityLevel() { return priorityLevel; }
    public void setPriorityLevel(String priorityLevel) { this.priorityLevel = priorityLevel; }
    public String getPriorityExplanation() { return priorityExplanation; }
    public void setPriorityExplanation(String priorityExplanation) { this.priorityExplanation = priorityExplanation; }
    public boolean isConfidential() { return confidential; }
    public void setConfidential(boolean confidential) { this.confidential = confidential; }
    public String getAssignedDepartmentCode() { return assignedDepartmentCode; }
    public void setAssignedDepartmentCode(String assignedDepartmentCode) { this.assignedDepartmentCode = assignedDepartmentCode; }
    public String getAssignedAuthorityRef() { return assignedAuthorityRef; }
    public void setAssignedAuthorityRef(String assignedAuthorityRef) { this.assignedAuthorityRef = assignedAuthorityRef; }
    public OffsetDateTime getAcknowledgedAt() { return acknowledgedAt; }
    public void setAcknowledgedAt(OffsetDateTime acknowledgedAt) { this.acknowledgedAt = acknowledgedAt; }
    public OffsetDateTime getAcceptedOrRejectedAt() { return acceptedOrRejectedAt; }
    public void setAcceptedOrRejectedAt(OffsetDateTime acceptedOrRejectedAt) { this.acceptedOrRejectedAt = acceptedOrRejectedAt; }
    public OffsetDateTime getResponseDeadlineAt() { return responseDeadlineAt; }
    public void setResponseDeadlineAt(OffsetDateTime responseDeadlineAt) { this.responseDeadlineAt = responseDeadlineAt; }
    public OffsetDateTime getResolutionTargetAt() { return resolutionTargetAt; }
    public void setResolutionTargetAt(OffsetDateTime resolutionTargetAt) { this.resolutionTargetAt = resolutionTargetAt; }
    public OffsetDateTime getGovernmentResponseAt() { return governmentResponseAt; }
    public void setGovernmentResponseAt(OffsetDateTime governmentResponseAt) { this.governmentResponseAt = governmentResponseAt; }
    public String getGovernmentResponseText() { return governmentResponseText; }
    public void setGovernmentResponseText(String governmentResponseText) { this.governmentResponseText = governmentResponseText; }
    public OffsetDateTime getInspectorVerifiedAt() { return inspectorVerifiedAt; }
    public void setInspectorVerifiedAt(OffsetDateTime inspectorVerifiedAt) { this.inspectorVerifiedAt = inspectorVerifiedAt; }
    public OffsetDateTime getDistrictApprovedAt() { return districtApprovedAt; }
    public void setDistrictApprovedAt(OffsetDateTime districtApprovedAt) { this.districtApprovedAt = districtApprovedAt; }
    public OffsetDateTime getCitizenVerifiedAt() { return citizenVerifiedAt; }
    public void setCitizenVerifiedAt(OffsetDateTime citizenVerifiedAt) { this.citizenVerifiedAt = citizenVerifiedAt; }
    public OffsetDateTime getClosedAt() { return closedAt; }
    public void setClosedAt(OffsetDateTime closedAt) { this.closedAt = closedAt; }
    public OffsetDateTime getReopenedAt() { return reopenedAt; }
    public void setReopenedAt(OffsetDateTime reopenedAt) { this.reopenedAt = reopenedAt; }
    public String getCitizenVerificationStatus() { return citizenVerificationStatus; }
    public void setCitizenVerificationStatus(String citizenVerificationStatus) { this.citizenVerificationStatus = citizenVerificationStatus; }
    public String getCitizenVerificationRemarks() { return citizenVerificationRemarks; }
    public void setCitizenVerificationRemarks(String citizenVerificationRemarks) { this.citizenVerificationRemarks = citizenVerificationRemarks; }
    public UUID getDuplicateGroupId() { return duplicateGroupId; }
    public void setDuplicateGroupId(UUID duplicateGroupId) { this.duplicateGroupId = duplicateGroupId; }
    public UUID getCitizenAccountId() { return citizenAccountId; }
    public void setCitizenAccountId(UUID citizenAccountId) { this.citizenAccountId = citizenAccountId; }
    public UUID getBatchId() { return batchId; }
    public void setBatchId(UUID batchId) { this.batchId = batchId; }
    public String getAiVerificationSummary() { return aiVerificationSummary; }
    public void setAiVerificationSummary(String aiVerificationSummary) { this.aiVerificationSummary = aiVerificationSummary; }
    public String getRoutedInspectorRef() { return routedInspectorRef; }
    public void setRoutedInspectorRef(String routedInspectorRef) { this.routedInspectorRef = routedInspectorRef; }
    public String getPolicyVersionId() { return policyVersionId; }
    public void setPolicyVersionId(String policyVersionId) { this.policyVersionId = policyVersionId; }
    public String getIntakeAnswersJson() { return intakeAnswersJson; }
    public void setIntakeAnswersJson(String intakeAnswersJson) { this.intakeAnswersJson = intakeAnswersJson; }
    public String getMissingOrInvalidFields() { return missingOrInvalidFields; }
    public void setMissingOrInvalidFields(String missingOrInvalidFields) { this.missingOrInvalidFields = missingOrInvalidFields; }
    public String getEvidenceMode() { return evidenceMode; }
    public void setEvidenceMode(String evidenceMode) { this.evidenceMode = evidenceMode; }
    public String getEscalationHoursSpec() { return escalationHoursSpec; }
    public void setEscalationHoursSpec(String escalationHoursSpec) { this.escalationHoursSpec = escalationHoursSpec; }
    public int getEscalationLevel() { return escalationLevel; }
    public void setEscalationLevel(int escalationLevel) { this.escalationLevel = escalationLevel; }
    public OffsetDateTime getEscalationTimerStartedAt() { return escalationTimerStartedAt; }
    public void setEscalationTimerStartedAt(OffsetDateTime escalationTimerStartedAt) { this.escalationTimerStartedAt = escalationTimerStartedAt; }
    public OffsetDateTime getEscalationDeadlineAt() { return escalationDeadlineAt; }
    public void setEscalationDeadlineAt(OffsetDateTime escalationDeadlineAt) { this.escalationDeadlineAt = escalationDeadlineAt; }
    public boolean isHumanInterventionFlagged() { return humanInterventionFlagged; }
    public void setHumanInterventionFlagged(boolean humanInterventionFlagged) { this.humanInterventionFlagged = humanInterventionFlagged; }
    public int getHandoffCount() { return handoffCount; }
    public void setHandoffCount(int handoffCount) { this.handoffCount = handoffCount; }
    public boolean isHandoffLoopDetected() { return handoffLoopDetected; }
    public void setHandoffLoopDetected(boolean handoffLoopDetected) { this.handoffLoopDetected = handoffLoopDetected; }
    public String getClientSubmissionId() { return clientSubmissionId; }
    public void setClientSubmissionId(String clientSubmissionId) { this.clientSubmissionId = clientSubmissionId; }
    public boolean isFollowupAttentionRequired() { return followupAttentionRequired; }
    public void setFollowupAttentionRequired(boolean followupAttentionRequired) { this.followupAttentionRequired = followupAttentionRequired; }
    public String getFollowupAttentionReason() { return followupAttentionReason; }
    public void setFollowupAttentionReason(String followupAttentionReason) { this.followupAttentionReason = followupAttentionReason; }
    public String getCurrentEscalationTier() { return currentEscalationTier; }
    public void setCurrentEscalationTier(String currentEscalationTier) { this.currentEscalationTier = currentEscalationTier; }
    public String getEscalationOwnerRef() { return escalationOwnerRef; }
    public void setEscalationOwnerRef(String escalationOwnerRef) { this.escalationOwnerRef = escalationOwnerRef; }
    public String getEscalationOwnerRole() { return escalationOwnerRole; }
    public void setEscalationOwnerRole(String escalationOwnerRole) { this.escalationOwnerRole = escalationOwnerRole; }
    public String getHumanInterventionReason() { return humanInterventionReason; }
    public void setHumanInterventionReason(String humanInterventionReason) { this.humanInterventionReason = humanInterventionReason; }
}
