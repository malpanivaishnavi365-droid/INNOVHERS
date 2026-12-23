package com.nirikshan.entity;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "engine_reviewer_decisions")
public class EngineReviewerDecision {

    @Id
    @Column(name = "id", updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "engine_result_id", nullable = false)
    private EngineAssessmentResult engineResult;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "project_id", nullable = false)
    private Project project;

    @Column(name = "decision", length = 32, nullable = false)
    private String decision;

    @Column(name = "reviewer_actor", length = 128, nullable = false)
    private String reviewerActor;

    @Column(name = "reviewer_role", length = 64, nullable = false)
    private String reviewerRole;

    @Column(name = "district", length = 64)
    private String district;

    @Column(name = "state", length = 64)
    private String state;

    @Column(name = "rationale", columnDefinition = "TEXT", nullable = false)
    private String rationale;

    @Column(name = "decided_at", nullable = false)
    private OffsetDateTime decidedAt;

    public EngineReviewerDecision() {}

    @PrePersist
    public void prePersist() {
        if (this.id == null) this.id = UUID.randomUUID();
        if (this.decidedAt == null) this.decidedAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public EngineAssessmentResult getEngineResult() { return engineResult; }
    public void setEngineResult(EngineAssessmentResult engineResult) { this.engineResult = engineResult; }
    public Project getProject() { return project; }
    public void setProject(Project project) { this.project = project; }
    public String getDecision() { return decision; }
    public void setDecision(String decision) { this.decision = decision; }
    public String getReviewerActor() { return reviewerActor; }
    public void setReviewerActor(String reviewerActor) { this.reviewerActor = reviewerActor; }
    public String getReviewerRole() { return reviewerRole; }
    public void setReviewerRole(String reviewerRole) { this.reviewerRole = reviewerRole; }
    public String getDistrict() { return district; }
    public void setDistrict(String district) { this.district = district; }
    public String getState() { return state; }
    public void setState(String state) { this.state = state; }
    public String getRationale() { return rationale; }
    public void setRationale(String rationale) { this.rationale = rationale; }
    public OffsetDateTime getDecidedAt() { return decidedAt; }
    public void setDecidedAt(OffsetDateTime decidedAt) { this.decidedAt = decidedAt; }
}
