package com.nirikshan.citizen.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "citizen_followup_requests")
public class CitizenFollowupRequest {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "request_id", nullable = false)
    private UUID requestId;

    @Column(name = "reference_id", length = 64, nullable = false)
    private String referenceId;

    @Column(name = "requested_by_actor", length = 128, nullable = false)
    private String requestedByActor;

    @Column(name = "requested_by_role", length = 64, nullable = false)
    private String requestedByRole;

    @Column(name = "reason", columnDefinition = "TEXT", nullable = false)
    private String reason;

    @Column(name = "request_date", nullable = false)
    private OffsetDateTime requestDate;

    @Column(name = "reminder_due_at", nullable = false)
    private OffsetDateTime reminderDueAt;

    @Column(name = "response_deadline_at", nullable = false)
    private OffsetDateTime responseDeadlineAt;

    @Column(name = "reminder_sent_at")
    private OffsetDateTime reminderSentAt;

    @Column(name = "reminder_count", nullable = false)
    private int reminderCount = 0;

    @Column(name = "response_status", length = 48, nullable = false)
    private String responseStatus = "AWAITING_CITIZEN_RESPONSE";

    @Column(name = "citizen_response_text", columnDefinition = "TEXT")
    private String citizenResponseText;

    @Column(name = "citizen_responded_at")
    private OffsetDateTime citizenRespondedAt;

    @Column(name = "escalated_for_attention", nullable = false)
    private boolean escalatedForAttention = false;

    @Column(name = "escalation_reason", columnDefinition = "TEXT")
    private String escalationReason;

    @Column(name = "escalated_at")
    private OffsetDateTime escalatedAt;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @PrePersist
    void prePersist() {
        if (id == null) id = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now();
        if (requestDate == null) requestDate = now;
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
        if (responseStatus == null || responseStatus.isBlank()) {
            responseStatus = "AWAITING_CITIZEN_RESPONSE";
        }
    }

    @PreUpdate
    void preUpdate() {
        updatedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public String getReferenceId() { return referenceId; }
    public void setReferenceId(String referenceId) { this.referenceId = referenceId; }
    public String getRequestedByActor() { return requestedByActor; }
    public void setRequestedByActor(String requestedByActor) { this.requestedByActor = requestedByActor; }
    public String getRequestedByRole() { return requestedByRole; }
    public void setRequestedByRole(String requestedByRole) { this.requestedByRole = requestedByRole; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public OffsetDateTime getRequestDate() { return requestDate; }
    public void setRequestDate(OffsetDateTime requestDate) { this.requestDate = requestDate; }
    public OffsetDateTime getReminderDueAt() { return reminderDueAt; }
    public void setReminderDueAt(OffsetDateTime reminderDueAt) { this.reminderDueAt = reminderDueAt; }
    public OffsetDateTime getResponseDeadlineAt() { return responseDeadlineAt; }
    public void setResponseDeadlineAt(OffsetDateTime responseDeadlineAt) { this.responseDeadlineAt = responseDeadlineAt; }
    public OffsetDateTime getReminderSentAt() { return reminderSentAt; }
    public void setReminderSentAt(OffsetDateTime reminderSentAt) { this.reminderSentAt = reminderSentAt; }
    public int getReminderCount() { return reminderCount; }
    public void setReminderCount(int reminderCount) { this.reminderCount = reminderCount; }
    public String getResponseStatus() { return responseStatus; }
    public void setResponseStatus(String responseStatus) { this.responseStatus = responseStatus; }
    public String getCitizenResponseText() { return citizenResponseText; }
    public void setCitizenResponseText(String citizenResponseText) { this.citizenResponseText = citizenResponseText; }
    public OffsetDateTime getCitizenRespondedAt() { return citizenRespondedAt; }
    public void setCitizenRespondedAt(OffsetDateTime citizenRespondedAt) { this.citizenRespondedAt = citizenRespondedAt; }
    public boolean isEscalatedForAttention() { return escalatedForAttention; }
    public void setEscalatedForAttention(boolean escalatedForAttention) { this.escalatedForAttention = escalatedForAttention; }
    public String getEscalationReason() { return escalationReason; }
    public void setEscalationReason(String escalationReason) { this.escalationReason = escalationReason; }
    public OffsetDateTime getEscalatedAt() { return escalatedAt; }
    public void setEscalatedAt(OffsetDateTime escalatedAt) { this.escalatedAt = escalatedAt; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
}
