package com.nirikshan.citizen.controller;

import com.nirikshan.citizen.service.FieldEvidenceComparisonService;
import com.nirikshan.citizen.service.FieldEvidenceComparisonService.EvidenceAssessmentDto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Extension 04: Field Evidence Before/After Comparison, Anti-Spoofing,
 * and Human Reviewer Decision APIs. Never exposed to public citizens.
 */
@RestController
@RequestMapping("/routing/evidence")
public class FieldEvidenceController {

    public record ReviewerDecisionDto(
            @NotBlank String decision,
            String notes
    ) {}

    private final FieldEvidenceComparisonService comparisonService;

    public FieldEvidenceController(FieldEvidenceComparisonService comparisonService) {
        this.comparisonService = comparisonService;
    }

    @PostMapping("/assignments/{assignmentId}/compare")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<EvidenceAssessmentDto> compareForAssignment(
            @PathVariable UUID assignmentId,
            Authentication auth) {
        return ResponseEntity.ok(comparisonService.compareForAssignment(
                assignmentId, extractActor(auth), extractRole(auth), extractDistrict(auth)
        ));
    }

    @PostMapping("/requests/{referenceId}/compare")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'RISK_ANALYST', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<EvidenceAssessmentDto> compareForRequest(
            @PathVariable String referenceId,
            Authentication auth) {
        return ResponseEntity.ok(comparisonService.compareForRequest(
                referenceId, extractActor(auth), extractRole(auth), extractDistrict(auth)
        ));
    }

    @GetMapping("/requests/{referenceId}/assessments")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'RISK_ANALYST', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<List<EvidenceAssessmentDto>> listAssessments(
            @PathVariable String referenceId,
            Authentication auth) {
        return ResponseEntity.ok(comparisonService.listAssessmentsForRequest(
                referenceId, extractRole(auth), extractDistrict(auth)
        ));
    }

    @PostMapping("/assessments/{assessmentId}/decision")
    @PreAuthorize("hasAnyRole('DISTRICT_REVIEWER', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<EvidenceAssessmentDto> submitDecision(
            @PathVariable UUID assessmentId,
            @Valid @RequestBody ReviewerDecisionDto dto,
            Authentication auth) {
        return ResponseEntity.ok(comparisonService.submitReviewerDecision(
                assessmentId, dto.decision(), dto.notes(),
                extractActor(auth), extractRole(auth), extractDistrict(auth)
        ));
    }

    @GetMapping("/demo/synthetic-cases")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'RISK_ANALYST', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<Map<String, Object>> runSyntheticDemo() {
        return ResponseEntity.ok(comparisonService.runSyntheticDemoComparison());
    }

    private static String extractActor(Authentication auth) {
        return auth != null ? auth.getName() : "ANONYMOUS";
    }

    private static String extractRole(Authentication auth) {
        if (auth == null || auth.getAuthorities() == null) return "ROLE_GUEST";
        for (GrantedAuthority ga : auth.getAuthorities()) {
            if (ga.getAuthority() != null && ga.getAuthority().startsWith("ROLE_")) {
                return ga.getAuthority();
            }
        }
        return "ROLE_GUEST";
    }

    private static String extractDistrict(Authentication auth) {
        if (auth != null && auth.getPrincipal() instanceof Jwt jwt) {
            return jwt.getClaimAsString("district");
        }
        return null;
    }
}
