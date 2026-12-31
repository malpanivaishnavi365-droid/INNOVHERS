package com.nirikshan.citizen.controller;

import com.nirikshan.citizen.service.EscalationLifecycleService;
import com.nirikshan.citizen.service.EscalationLifecycleService.EscalationTimelineDto;
import com.nirikshan.security.ProjectSecurityService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

@RestController
public class EscalationLifecycleController {

    public record DisputeReopenBody(
            String trackingToken,
            @NotBlank String disputeReason,
            String idempotencyKey
    ) {}

    private final EscalationLifecycleService escalationService;
    private final ProjectSecurityService securityService;
    private final Environment environment;
    private final boolean demoEnabled;

    public EscalationLifecycleController(
            EscalationLifecycleService escalationService,
            ProjectSecurityService securityService,
            Environment environment,
            @Value("${nirikshan.demo.enabled:false}") boolean demoEnabled) {
        this.escalationService = escalationService;
        this.securityService = securityService;
        this.environment = environment;
        this.demoEnabled = demoEnabled;
    }

    private boolean isDemoAllowed() {
        if (demoEnabled) return true;
        return Arrays.stream(environment.getActiveProfiles())
                .anyMatch(p -> "local-demo".equalsIgnoreCase(p) || "test".equalsIgnoreCase(p) || "dev".equalsIgnoreCase(p));
    }

    @PostMapping("/public/citizen/requests/{referenceId}/dispute-reopen")
    public ResponseEntity<?> disputeAndReopen(
            @PathVariable String referenceId,
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken,
            @Valid @RequestBody DisputeReopenBody body) {
        try {
            return ResponseEntity.ok(escalationService.disputeAndReopen(
                    referenceId, citizenToken, body.trackingToken(), body.disputeReason(), body.idempotencyKey(), null
            ));
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", e.getMessage()));
        } catch (IllegalArgumentException e) {
            if (e.getMessage() != null && e.getMessage().startsWith("Complaint not found")) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
            }
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        }
    }

    @GetMapping("/public/citizen/requests/{referenceId}/escalation-timeline")
    public ResponseEntity<?> getTimelineForCitizen(
            @PathVariable String referenceId,
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken,
            @RequestHeader(value = "X-Tracking-Token", required = false) String trackingToken,
            @RequestParam(value = "token", required = false) String queryToken) {
        try {
            String tok = (trackingToken != null && !trackingToken.isBlank()) ? trackingToken : queryToken;
            return ResponseEntity.ok(escalationService.getTimelineForCitizen(referenceId, citizenToken, tok));
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", e.getMessage()));
        }
    }

    @GetMapping("/citizen/requests/{referenceId}/escalation-timeline")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'RISK_ANALYST', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<EscalationTimelineDto> getTimelineForOfficer(
            Authentication auth,
            @PathVariable String referenceId) {
        return ResponseEntity.ok(escalationService.getTimelineForOfficer(
                referenceId, securityService.resolveInspectorScope(auth)
        ));
    }

    @GetMapping("/citizen/requests/escalations/human-intervention")
    @PreAuthorize("hasAnyRole('DISTRICT_REVIEWER', 'RISK_ANALYST', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<List<EscalationTimelineDto>> listHumanIntervention(Authentication auth) {
        return ResponseEntity.ok(escalationService.listHumanInterventionCases(
                securityService.resolveInspectorScope(auth)
        ));
    }

    @PostMapping("/citizen/requests/escalations/run-check")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<Map<String, Object>> runEscalationCheck(Authentication auth) {
        int count = escalationService.processMissedDeadlines(
                OffsetDateTime.now(), securityService.resolveInspectorScope(auth)
        );
        return ResponseEntity.ok(Map.of("escalatedCount", count));
    }

    @GetMapping("/citizen/requests/escalations/demo/simulated-clock")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'RISK_ANALYST', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<Map<String, Object>> runSimulatedClockDemo() {
        if (!isDemoAllowed()) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Simulated-clock demo endpoint is disabled in this environment."));
        }
        return ResponseEntity.ok(escalationService.runSimulatedClockDemo());
    }
}
