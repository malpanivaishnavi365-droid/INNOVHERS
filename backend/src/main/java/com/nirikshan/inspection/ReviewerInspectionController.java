package com.nirikshan.inspection;

import com.nirikshan.security.ProjectSecurityService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * District Reviewer workflow for verifying Field Inspector submissions and
 * publishing approved public-safe project updates.
 */
@RestController
@RequestMapping("/reviewer/inspections")
public class ReviewerInspectionController {

    private final ReviewerInspectionService reviewerInspectionService;
    private final ProjectSecurityService projectSecurityService;

    public ReviewerInspectionController(
            ReviewerInspectionService reviewerInspectionService,
            ProjectSecurityService projectSecurityService) {
        this.reviewerInspectionService = reviewerInspectionService;
        this.projectSecurityService = projectSecurityService;
    }

    @GetMapping("/pending")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<List<ReviewerInspectionService.PendingInspectionDto>> listPending(
            Authentication authentication,
            @RequestParam(defaultValue = "PENDING_REVIEW") String status) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks authorized jurisdiction scope.");
        }
        return ResponseEntity.ok(reviewerInspectionService.listByStatusForScope(scope, status));
    }

    @PostMapping("/{updateId}/decision")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'DISTRICT_REVIEWER')")
    public ResponseEntity<ReviewerInspectionService.PendingInspectionDto> decideInspection(
            Authentication authentication,
            @PathVariable UUID updateId,
            @Valid @RequestBody ReviewerInspectionService.InspectionDecisionInput input) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks authorized jurisdiction scope.");
        }
        return ResponseEntity.ok(reviewerInspectionService.decideInspection(
                updateId, scope, authentication.getName(), input
        ));
    }
}
