package com.nirikshan.policy.controller;

import com.nirikshan.policy.dto.PolicyDtos.*;
import com.nirikshan.policy.service.LivePolicyService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/**
 * Authorized Administrative Live Policy & Schema Management API.
 * Strictly restricted to NIRIKSHAN_ADMIN.
 */
@RestController
@RequestMapping("/admin/policies")
@PreAuthorize("hasRole('NIRIKSHAN_ADMIN')")
public class PolicyAdminController {

    private final LivePolicyService policyService;

    public PolicyAdminController(LivePolicyService policyService) {
        this.policyService = policyService;
    }

    @GetMapping("/active")
    public ResponseEntity<PolicyVersionDetailDto> getActivePolicy() {
        return ResponseEntity.ok(policyService.getActivePolicyDetail());
    }

    @GetMapping("/versions")
    public ResponseEntity<List<PolicyVersionSummaryDto>> listVersions() {
        return ResponseEntity.ok(policyService.listVersions());
    }

    @GetMapping("/versions/{versionId}")
    public ResponseEntity<PolicyVersionDetailDto> getVersion(@PathVariable String versionId) {
        return ResponseEntity.ok(policyService.getVersionDetail(versionId));
    }

    @PostMapping("/drafts")
    public ResponseEntity<PolicyVersionDetailDto> createDraft(
            @Valid @RequestBody PolicySnapshotPayload payload,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.status(HttpStatus.CREATED).body(policyService.createDraft(payload, actor));
    }

    @PutMapping("/drafts/{versionId}")
    public ResponseEntity<PolicyVersionDetailDto> updateDraft(
            @PathVariable String versionId,
            @Valid @RequestBody PolicySnapshotPayload payload,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.ok(policyService.updateDraft(versionId, payload, actor));
    }

    @PostMapping(value = "/import-csv", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> importCsvBundle(
            @RequestParam(value = "versionId", required = false) String versionId,
            @RequestParam("departmentsFile") MultipartFile departmentsFile,
            @RequestParam("categoriesFile") MultipartFile categoriesFile,
            @RequestParam(value = "localRulesFile", required = false) MultipartFile localRulesFile,
            @RequestParam(value = "fieldsFile", required = false) MultipartFile fieldsFile,
            @RequestParam(value = "notes", required = false) String notes,
            @RequestParam(value = "activate", defaultValue = "false") boolean activate,
            Authentication authentication) throws IOException {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        Map<String, Object> result = policyService.importCsvBundle(
                versionId,
                new String(departmentsFile.getBytes(), StandardCharsets.UTF_8),
                new String(categoriesFile.getBytes(), StandardCharsets.UTF_8),
                localRulesFile != null ? new String(localRulesFile.getBytes(), StandardCharsets.UTF_8) : null,
                fieldsFile != null ? new String(fieldsFile.getBytes(), StandardCharsets.UTF_8) : null,
                notes,
                activate,
                actor
        );
        Object status = result.get("status");
        if ("VALIDATION_FAILED".equals(status) || "VERSION_ORDER_INVALID".equals(status)) {
            return ResponseEntity.badRequest().body(result);
        }
        return ResponseEntity.ok(result);
    }

    @PostMapping("/versions/{versionId}/validate")
    public ResponseEntity<PolicyValidationResultDto> validateVersion(
            @PathVariable String versionId,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.ok(policyService.validateVersion(versionId, actor));
    }

    @PostMapping("/versions/{versionId}/publish")
    public ResponseEntity<PolicyVersionDetailDto> publishVersion(
            @PathVariable String versionId,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.ok(policyService.publishVersion(versionId, actor));
    }

    @PostMapping("/versions/{versionId}/rollback")
    public ResponseEntity<PolicyVersionDetailDto> rollbackVersion(
            @PathVariable String versionId,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.ok(policyService.rollbackToVersion(versionId, actor));
    }

    @PostMapping("/evaluate")
    public ResponseEntity<EffectivePolicyDecision> evaluateEffectivePolicy(
            @Valid @RequestBody PolicyEvaluateRequestDto req) {
        return ResponseEntity.ok(policyService.evaluateEffectivePolicy(
                req.categoryId(), req.taluka(), req.submittedOn(), req.answersJson()
        ));
    }

    @PostMapping("/cases/{referenceId}/escalate")
    public ResponseEntity<Map<String, Object>> escalateCase(
            @PathVariable String referenceId,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.ok(policyService.advanceEscalationLevel(referenceId, actor));
    }

    @GetMapping("/audit")
    public ResponseEntity<List<PolicyAuditEventDto>> listAuditEvents(
            @RequestParam(value = "versionId", required = false) String versionId) {
        return ResponseEntity.ok(policyService.listAuditEvents(versionId));
    }
}
