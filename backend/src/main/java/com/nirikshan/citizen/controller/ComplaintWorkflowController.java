package com.nirikshan.citizen.controller;

import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.service.ComplaintLifecycleService;
import com.nirikshan.security.ProjectSecurityService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class ComplaintWorkflowController {

    private final ComplaintLifecycleService lifecycleService;
    private final CitizenDevelopmentRequestRepository requestRepository;
    private final ProjectSecurityService securityService;

    public ComplaintWorkflowController(
            ComplaintLifecycleService lifecycleService,
            CitizenDevelopmentRequestRepository requestRepository,
            ProjectSecurityService securityService) {
        this.lifecycleService = lifecycleService;
        this.requestRepository = requestRepository;
        this.securityService = securityService;
    }

    public record DuplicateCheckBody(String category, String district, String village, String title, String description) {}
    public record InspectorFindingBody(String findingsRemarks) {}
    public record ReviewerDecisionBody(String decision, String governmentResponseText, String reassignDepartment, String remarks) {}
    public record CitizenVerifyBody(String trackingToken, boolean confirmed, String remarks) {}

    @PostMapping("/public/citizen/requests/check-duplicates")
    public ResponseEntity<List<ComplaintLifecycleService.DuplicateCandidateDto>> checkDuplicates(@RequestBody DuplicateCheckBody body) {
        return ResponseEntity.ok(lifecycleService.findPotentialDuplicates(
                body.category(), body.district(), body.village(), body.title(), body.description()));
    }

    @GetMapping("/public/citizen/requests/{referenceId}/sla")
    public ResponseEntity<?> getPublicSlaStatus(@PathVariable String referenceId) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim()).orElse(null);
        if (req == null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok(lifecycleService.toSlaStatus(req));
    }

    @PostMapping("/public/citizen/requests/{referenceId}/verify")
    public ResponseEntity<?> citizenVerify(
            @PathVariable String referenceId,
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken,
            @RequestBody CitizenVerifyBody body) {
        CitizenDevelopmentRequest updated = lifecycleService.citizenVerifyResolution(
                referenceId, body.trackingToken(), citizenToken, body.confirmed(), body.remarks());
        return ResponseEntity.ok(lifecycleService.toSlaStatus(updated));
    }

    @PostMapping("/citizen/requests/{referenceId}/inspector-findings")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<?> submitInspectorFindings(
            Authentication authentication,
            @PathVariable String referenceId,
            @RequestBody InspectorFindingBody body) {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveInspectorScope(authentication);
        String actor = authentication != null ? authentication.getName() : "inspector";
        CitizenDevelopmentRequest updated = lifecycleService.submitInspectorFindings(
                referenceId, scope, actor, body.findingsRemarks());
        return ResponseEntity.ok(lifecycleService.toSlaStatus(updated));
    }

    @PostMapping("/citizen/requests/{referenceId}/reviewer-decision")
    @PreAuthorize("hasAnyRole('DISTRICT_REVIEWER', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<?> reviewerDecision(
            Authentication authentication,
            @PathVariable String referenceId,
            @RequestBody ReviewerDecisionBody body) {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveInspectorScope(authentication);
        String actor = authentication != null ? authentication.getName() : "reviewer";
        CitizenDevelopmentRequest updated = lifecycleService.reviewerDecision(
                referenceId, scope, actor, body.decision(), body.governmentResponseText(),
                body.reassignDepartment(), body.remarks());
        return ResponseEntity.ok(lifecycleService.toSlaStatus(updated));
    }

    @PostMapping("/citizen/requests/sla/run-check")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<Map<String, Object>> triggerSlaCheck() {
        int count = lifecycleService.runSlaEscalationCheck();
        return ResponseEntity.ok(Map.of("escalatedCount", count));
    }
}
