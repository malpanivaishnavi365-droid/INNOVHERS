package com.nirikshan.security.adversarial;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Restricted administrative endpoint for reviewing Extension 02 security audit events
 * and inspecting uploaded document / OCR text.
 */
@RestController
@RequestMapping("/admin/security")
@PreAuthorize("hasRole('NIRIKSHAN_ADMIN')")
public class SecurityAuditAdminController {

    private final SecurityAuditService securityAuditService;
    private final AdversarialInputGuard inputGuard;

    public SecurityAuditAdminController(
            SecurityAuditService securityAuditService,
            AdversarialInputGuard inputGuard) {
        this.securityAuditService = securityAuditService;
        this.inputGuard = inputGuard;
    }

    @GetMapping("/events")
    public ResponseEntity<List<SecurityAuditService.SecurityAuditEventDto>> listSecurityEvents(
            @RequestParam(defaultValue = "50") int limit) {
        return ResponseEntity.ok(securityAuditService.listRecentEvents(limit));
    }

    @PostMapping("/inspect-document")
    public ResponseEntity<AdversarialInputGuard.InspectionResult> inspectDocumentText(
            @RequestBody Map<String, String> payload,
            Authentication auth) {
        String text = payload.getOrDefault("extractedText", "");
        String channel = payload.getOrDefault("sourceChannel", "UPLOADED_DOCUMENT");
        var result = inputGuard.inspect(text, channel, AdversarialInputGuard.MAX_DOCUMENT_CHARS);
        if (!"SAFE".equals(result.outcome())) {
            securityAuditService.recordSecurityEvent(
                    String.join(",", result.attackCategories()),
                    result.severity(),
                    channel,
                    result.outcome(),
                    payload.get("grievanceReference"),
                    String.join(",", result.attemptedActions()),
                    "BLOCKED".equals(result.outcome()) ? "DENY" : "ALLOW_SANITIZED",
                    auth != null ? auth.getName() : "ADMIN",
                    "ROLE_NIRIKSHAN_ADMIN",
                    result.sanitizedExplanation(),
                    text
            );
        }
        return ResponseEntity.ok(result);
    }
}
