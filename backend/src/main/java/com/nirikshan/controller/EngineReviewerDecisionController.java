package com.nirikshan.controller;

import com.nirikshan.security.ProjectSecurityService;
import com.nirikshan.service.EngineReviewerDecisionService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/projects/{projectId}/engine-decisions")
public class EngineReviewerDecisionController {

    private final EngineReviewerDecisionService decisionService;
    private final ProjectSecurityService projectSecurityService;

    public EngineReviewerDecisionController(
            EngineReviewerDecisionService decisionService,
            ProjectSecurityService projectSecurityService) {
        this.decisionService = decisionService;
        this.projectSecurityService = projectSecurityService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER') and @projectSecurityService.canAssessProject(authentication, #projectId)")
    public ResponseEntity<List<EngineReviewerDecisionService.EngineDecisionDto>> listDecisions(
            @PathVariable UUID projectId) {
        return ResponseEntity.ok(decisionService.listDecisions(projectId));
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER') and @projectSecurityService.canAssessProject(authentication, #projectId)")
    public ResponseEntity<EngineReviewerDecisionService.EngineDecisionDto> recordDecision(
            Authentication authentication,
            @PathVariable UUID projectId,
            @RequestBody EngineReviewerDecisionService.EngineDecisionRequest request) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks authorized scope.");
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(
                decisionService.recordDecision(projectId, request, authentication.getName(), scope)
        );
    }
}
