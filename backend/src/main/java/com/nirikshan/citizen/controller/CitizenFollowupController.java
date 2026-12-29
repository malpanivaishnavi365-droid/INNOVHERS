package com.nirikshan.citizen.controller;

import com.nirikshan.citizen.service.SilentCitizenFollowupService;
import com.nirikshan.citizen.service.SilentCitizenFollowupService.FollowupDto;
import com.nirikshan.citizen.service.SilentCitizenFollowupService.FollowupMonitorResult;
import com.nirikshan.security.ProjectSecurityService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class CitizenFollowupController {

    public record CreateFollowupBody(String reason, Integer reminderHours, Integer deadlineHours) {}
    public record CitizenReplyBody(String trackingToken, String responseText) {}

    private final SilentCitizenFollowupService followupService;
    private final ProjectSecurityService securityService;

    public CitizenFollowupController(
            SilentCitizenFollowupService followupService,
            ProjectSecurityService securityService) {
        this.followupService = followupService;
        this.securityService = securityService;
    }

    @PostMapping("/citizen/requests/{referenceId}/followup-requests")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<FollowupDto> createFollowup(
            Authentication auth,
            @PathVariable String referenceId,
            @RequestBody CreateFollowupBody body) {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveInspectorScope(auth);
        String actor = auth != null ? auth.getName() : "officer";
        String role = auth != null ? auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .filter(a -> a.startsWith("ROLE_"))
                .findFirst().orElse("ROLE_DISTRICT_REVIEWER") : "ROLE_DISTRICT_REVIEWER";
        return ResponseEntity.status(HttpStatus.CREATED).body(followupService.createFollowupRequest(
                referenceId, scope, actor, role, body.reason(), body.reminderHours(), body.deadlineHours()
        ));
    }

    @GetMapping("/citizen/requests/{referenceId}/followups")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'RISK_ANALYST', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<List<FollowupDto>> listForOfficer(
            Authentication auth,
            @PathVariable String referenceId) {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveInspectorScope(auth);
        return ResponseEntity.ok(followupService.listForOfficer(referenceId, scope));
    }

    @GetMapping("/citizen/requests/followup/pending-attention")
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'RISK_ANALYST', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<List<FollowupDto>> listPendingAttention(Authentication auth) {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveInspectorScope(auth);
        return ResponseEntity.ok(followupService.listPendingAttention(scope));
    }

    @PostMapping("/citizen/requests/followup/run-check")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<FollowupMonitorResult> runFollowupCheck() {
        return ResponseEntity.ok(followupService.runFollowupMonitor());
    }

    @GetMapping("/public/citizen/requests/{referenceId}/followups")
    public ResponseEntity<?> listForCitizen(
            @PathVariable String referenceId,
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken,
            @RequestHeader(value = "X-Tracking-Token", required = false) String trackingToken,
            @RequestParam(value = "token", required = false) String queryToken) {
        try {
            String tok = (trackingToken != null && !trackingToken.isBlank()) ? trackingToken : queryToken;
            return ResponseEntity.ok(followupService.listForCitizen(referenceId, citizenToken, tok));
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/public/citizen/requests/{referenceId}/followup-reply")
    public ResponseEntity<?> submitCitizenReply(
            @PathVariable String referenceId,
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken,
            @RequestBody CitizenReplyBody body) {
        try {
            return ResponseEntity.ok(followupService.submitCitizenReply(
                    referenceId, citizenToken, body.trackingToken(), body.responseText()
            ));
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }
    }
}
