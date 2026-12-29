package com.nirikshan.citizen.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "grievance_escalation_events")
public class GrievanceEscalationEvent {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @Column(name = "request_id", nullable = false)
    private UUID requestId;

    @Column(name = "reference_id", length = 64, nullable = false)
    private String referenceId;

    @Column(name = "previous_owner", length = 128)
    private String previousOwner;

    @Column(name = "new_owner", length = 128, nullable = false)
    private String newOwner;

    @Column(name = "previous_level", length = 48, nullable = false)
    private String previousLevel;

    @Column(name = "new_level", length = 48, nullable = false)
    private String newLevel;

    @Column(name = "trigger_type", length = 32, nullable = false)
    private String triggerType;

    @Column(name = "trigger_reason", columnDefinition = "TEXT", nullable = false)
    private String triggerReason;

    @Column(name = "previous_deadline")
    private OffsetDateTime previousDeadline;

    @Column(name = "new_deadline")
    private OffsetDateTime newDeadline;

    @Column(name = "triggered_at", nullable = false)
    private OffsetDateTime triggeredAt;

    @Column(name = "actor", length = 128, nullable = false)
    private String actor;

    @Column(name = "notification_status", length = 48, nullable = false)
    private String notificationStatus = "DISPATCHED";

    @Column(name = "human_review_status", length = 48, nullable = false)
    private String humanReviewStatus = "NOT_REQUIRED";

    @Column(name = "idempotency_key", length = 180, nullable = false, unique = true)
    private String idempotencyKey;

    @PrePersist
    void prePersist() {
        if (id == null) id = UUID.randomUUID();
        if (triggeredAt == null) triggeredAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getRequestId() { return requestId; }
    public void setRequestId(UUID requestId) { this.requestId = requestId; }
    public String getReferenceId() { return referenceId; }
    public void setReferenceId(String referenceId) { this.referenceId = referenceId; }
    public String getPreviousOwner() { return previousOwner; }
    public void setPreviousOwner(String previousOwner) { this.previousOwner = previousOwner; }
    public String getNewOwner() { return newOwner; }
    public void setNewOwner(String newOwner) { this.newOwner = newOwner; }
    public String getPreviousLevel() { return previousLevel; }
    public void setPreviousLevel(String previousLevel) { this.previousLevel = previousLevel; }
    public String getNewLevel() { return newLevel; }
    public void setNewLevel(String newLevel) { this.newLevel = newLevel; }
    public String getTriggerType() { return triggerType; }
    public void setTriggerType(String triggerType) { this.triggerType = triggerType; }
    public String getTriggerReason() { return triggerReason; }
    public void setTriggerReason(String triggerReason) { this.triggerReason = triggerReason; }
    public OffsetDateTime getPreviousDeadline() { return previousDeadline; }
    public void setPreviousDeadline(OffsetDateTime previousDeadline) { this.previousDeadline = previousDeadline; }
    public OffsetDateTime getNewDeadline() { return newDeadline; }
    public void setNewDeadline(OffsetDateTime newDeadline) { this.newDeadline = newDeadline; }
    public OffsetDateTime getTriggeredAt() { return triggeredAt; }
    public void setTriggeredAt(OffsetDateTime triggeredAt) { this.triggeredAt = triggeredAt; }
    public String getActor() { return actor; }
    public void setActor(String actor) { this.actor = actor; }
    public String getNotificationStatus() { return notificationStatus; }
    public void setNotificationStatus(String notificationStatus) { this.notificationStatus = notificationStatus; }
    public String getHumanReviewStatus() { return humanReviewStatus; }
    public void setHumanReviewStatus(String humanReviewStatus) { this.humanReviewStatus = humanReviewStatus; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
}
