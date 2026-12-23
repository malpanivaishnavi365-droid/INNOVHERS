package com.nirikshan.controller;

import com.nirikshan.inspection.FieldInspectionService;
import com.nirikshan.inspection.FieldInspectionSubmissionDto;
import com.nirikshan.security.ProjectSecurityService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * REST Endpoint for submitting field inspections from mobile/offline clients.
 * Enforces assignment + jurisdiction validation before persisting FieldInspectionReport.
 */
@RestController
@RequestMapping("/inspections")
public class FieldInspectionController {

    private final FieldInspectionService inspectionService;
    private final ProjectSecurityService projectSecurityService;
    private final String aiServiceBaseUrl;

    @Autowired
    public FieldInspectionController(
            FieldInspectionService inspectionService,
            ProjectSecurityService projectSecurityService,
            @Value("${nirikshan.ai-service.base-url:http://localhost:8000}") String aiServiceBaseUrl) {
        this.inspectionService = inspectionService;
        this.projectSecurityService = projectSecurityService;
        this.aiServiceBaseUrl = aiServiceBaseUrl != null ? aiServiceBaseUrl.replaceAll("/+$", "") : "http://localhost:8000";
    }

    @PostMapping("/submit")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER') and @projectSecurityService.canInspectProject(authentication, #dto.projectId())")
    public ResponseEntity<FieldInspectionService.SubmissionResult> submitInspection(
            Authentication authentication,
            @RequestHeader(value = "X-Correlation-ID", required = false) String correlationIdHeader,
            @Valid @RequestBody FieldInspectionSubmissionDto dto) {

        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveInspectorScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks verified district/state jurisdiction for inspection submission.");
        }

        String correlationId = (correlationIdHeader != null && !correlationIdHeader.isBlank())
                ? correlationIdHeader.trim()
                : UUID.randomUUID().toString();

        FieldInspectionService.SubmissionResult result = inspectionService.processInspectionSubmission(
                dto,
                authentication.getName(),
                scope.district(),
                scope.state(),
                correlationId
        );

        return ResponseEntity.ok(result);
    }

    @PostMapping("/ai-assist")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER')")
    public ResponseEntity<Map<String, Object>> runInspectorAiAssist(
            Authentication authentication,
            @RequestBody Map<String, Object> payload) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveInspectorScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks verified district/state jurisdiction.");
        }
        try {
            RestTemplate rt = new RestTemplate();
            @SuppressWarnings("unchecked")
            Map<String, Object> response = rt.postForObject(
                    aiServiceBaseUrl + "/api/v1/ai/agents/inspector-assist",
                    payload,
                    Map.class
            );
            if (response != null) {
                return ResponseEntity.ok(response);
            }
        } catch (Exception ignored) {
            // Fall through to deterministic discrepancy summary when AI microservice is unreachable
        }
        double reported = payload.get("reportedProgressPct") instanceof Number n ? n.doubleValue() : 0.0;
        double observed = payload.get("observedProgressPct") instanceof Number n ? n.doubleValue() : 0.0;
        double gap = Math.abs(reported - observed);
        boolean hasExif = Boolean.TRUE.equals(payload.get("hasExif"));
        return ResponseEntity.ok(Map.of(
                "inspectionSummary", "Inspection summary for " + payload.getOrDefault("workCode", "project")
                        + ": Reported " + Math.round(reported) + "% vs Observed " + Math.round(observed) + "%.",
                "claimedVsObservedDiscrepancy", gap > 20.0,
                "discrepancySeverity", gap > 35.0 ? "HIGH" : (gap > 20.0 ? "MODERATE" : "NONE"),
                "missingEvidenceChecklist", hasExif ? List.of("Ensure site board photo is attached") : List.of("EXIF GPS metadata unavailable", "Capture at least one on-site photo"),
                "disclaimer", "AI inspection summary highlights potential discrepancies for human review. It is not independent completion proof."
        ));
    }
}
