package com.nirikshan.prototype;

import com.nirikshan.prototype.PrototypeVerificationService.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Isolated Prototype / Demo Controller for 5-Engine AI Verification & Priority Demo.
 * Strictly RBAC-protected and never writes synthetic data to production tables.
 */
@RestController
@RequestMapping("/admin/prototype/verification")
public class PrototypeVerificationController {

    private final PrototypeVerificationService service;

    public PrototypeVerificationController(PrototypeVerificationService service) {
        this.service = service;
    }

    @GetMapping("/samples")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<List<PrototypeSampleMeta>> listSamples() {
        return ResponseEntity.ok(service.listSamples());
    }

    @PostMapping("/samples/{sampleId}/run")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<PrototypeRunResult> runSample(
            @PathVariable String sampleId,
            @RequestBody(required = false) RunOverrides overrides) {
        return ResponseEntity.ok(service.runSample(sampleId, overrides));
    }

    @PostMapping("/run-all")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<List<PrototypeRunResult>> runAllSamples() {
        return ResponseEntity.ok(service.runAllSamples());
    }

    @GetMapping("/samples/{sampleId}/dossier")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<PrototypeDossierDto> getSampleDossier(@PathVariable String sampleId) {
        return ResponseEntity.ok(service.getSampleDossier(sampleId, null));
    }
}
