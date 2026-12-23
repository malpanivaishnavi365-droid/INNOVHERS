package com.nirikshan.service;

import com.nirikshan.audit.AuditService;
import com.nirikshan.entity.EngineAssessmentResult;
import com.nirikshan.entity.EngineReviewerDecision;
import com.nirikshan.entity.Project;
import com.nirikshan.exception.ProjectNotFoundException;
import com.nirikshan.repository.EngineAssessmentResultRepository;
import com.nirikshan.repository.EngineReviewerDecisionRepository;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.security.ProjectSecurityService;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class EngineReviewerDecisionService {

    public record EngineDecisionRequest(
            UUID engineResultId,
            String decision, // APPROVE | REJECT | REVERIFY
            String rationale
    ) {}

    public record EngineDecisionDto(
            UUID id,
            UUID engineResultId,
            String engineName,
            UUID projectId,
            String decision,
            String reviewerActor,
            String reviewerRole,
            String rationale,
            OffsetDateTime decidedAt
    ) {}

    private final EngineReviewerDecisionRepository decisionRepository;
    private final EngineAssessmentResultRepository engineResultRepository;
    private final ProjectRepository projectRepository;
    private final AuditService auditService;

    public EngineReviewerDecisionService(
            EngineReviewerDecisionRepository decisionRepository,
            EngineAssessmentResultRepository engineResultRepository,
            ProjectRepository projectRepository,
            AuditService auditService) {
        this.decisionRepository = decisionRepository;
        this.engineResultRepository = engineResultRepository;
        this.projectRepository = projectRepository;
        this.auditService = auditService;
    }

    @Transactional
    public EngineDecisionDto recordDecision(
            UUID projectId,
            EngineDecisionRequest req,
            String reviewerActor,
            ProjectSecurityService.UserGeographicScope scope) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new ProjectNotFoundException(projectId));

        EngineAssessmentResult engineResult = engineResultRepository.findById(req.engineResultId())
                .orElseThrow(() -> new IllegalArgumentException("Engine result not found: " + req.engineResultId()));

        if (engineResult.getRiskAssessment() != null
                && engineResult.getRiskAssessment().getProject() != null
                && !projectId.equals(engineResult.getRiskAssessment().getProject().getId())) {
            throw new AccessDeniedException("Engine result does not belong to target project.");
        }

        String normalized = req.decision() != null ? req.decision().trim().toUpperCase(Locale.ROOT) : "";
        if (!List.of("APPROVE", "REJECT", "REVERIFY").contains(normalized)) {
            throw new IllegalArgumentException("Decision must be APPROVE, REJECT, or REVERIFY.");
        }
        if (req.rationale() == null || req.rationale().trim().length() < 5) {
            throw new IllegalArgumentException("Reviewer rationale must be at least 5 characters.");
        }

        EngineReviewerDecision entity = new EngineReviewerDecision();
        entity.setEngineResult(engineResult);
        entity.setProject(project);
        entity.setDecision(normalized);
        entity.setReviewerActor(reviewerActor);
        entity.setReviewerRole(scope.primaryRole() != null ? scope.primaryRole() : "ROLE_DISTRICT_REVIEWER");
        entity.setDistrict(project.getDistrict());
        entity.setState(project.getState());
        entity.setRationale(req.rationale().trim());

        EngineReviewerDecision saved = decisionRepository.save(entity);

        auditService.recordEvent(
                reviewerActor,
                entity.getReviewerRole(),
                project.getDistrict(),
                project.getState(),
                "ENGINE_DECISION_" + normalized,
                "EngineAssessmentResult",
                engineResult.getId().toString(),
                "eng-dec-" + saved.getId(),
                "SUCCESS",
                "Engine=" + engineResult.getEngineName() + ", project=" + project.getWorkCode()
        );

        return toDto(saved);
    }

    @Transactional(readOnly = true)
    public List<EngineDecisionDto> listDecisions(UUID projectId) {
        return decisionRepository.findByProjectIdOrderByDecidedAtDesc(projectId)
                .stream()
                .map(this::toDto)
                .toList();
    }

    private EngineDecisionDto toDto(EngineReviewerDecision d) {
        return new EngineDecisionDto(
                d.getId(),
                d.getEngineResult().getId(),
                d.getEngineResult().getEngineName(),
                d.getProject().getId(),
                d.getDecision(),
                d.getReviewerActor(),
                d.getReviewerRole(),
                d.getRationale(),
                d.getDecidedAt()
        );
    }
}
