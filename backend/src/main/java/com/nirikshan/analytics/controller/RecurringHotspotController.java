package com.nirikshan.analytics.controller;

import com.nirikshan.analytics.service.RecurringHotspotService;
import com.nirikshan.analytics.service.RecurringHotspotService.HotspotAnalysisSummary;
import com.nirikshan.analytics.service.RecurringHotspotService.HotspotAssessmentDto;
import com.nirikshan.security.ProjectSecurityService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/analytics/hotspots")
public class RecurringHotspotController {

    public record HotspotReviewDto(@NotBlank String decision, String notes) {}

    private final RecurringHotspotService hotspotService;
    private final ProjectSecurityService securityService;

    public RecurringHotspotController(
            RecurringHotspotService hotspotService,
            ProjectSecurityService securityService) {
        this.hotspotService = hotspotService;
        this.securityService = securityService;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER', 'FIELD_INSPECTOR')")
    public ResponseEntity<HotspotAnalysisSummary> listHotspots(Authentication auth) {
        return ResponseEntity.ok(hotspotService.listScoped(securityService.resolveInspectorScope(auth)));
    }

    @PostMapping("/analyze")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<HotspotAnalysisSummary> analyzeHotspots(Authentication auth) {
        return ResponseEntity.ok(hotspotService.analyzeAndPersist(securityService.resolveInspectorScope(auth)));
    }

    @PostMapping("/{hotspotId}/review")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<HotspotAssessmentDto> reviewHotspot(
            Authentication auth,
            @PathVariable UUID hotspotId,
            @Valid @RequestBody HotspotReviewDto dto) {
        String actor = auth != null ? auth.getName() : "officer";
        String role = auth != null ? auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .filter(a -> a.startsWith("ROLE_"))
                .findFirst().orElse("ROLE_DISTRICT_REVIEWER") : "ROLE_DISTRICT_REVIEWER";
        return ResponseEntity.ok(hotspotService.reviewRecommendation(
                hotspotId, dto.decision(), dto.notes(), actor, role,
                securityService.resolveInspectorScope(auth)
        ));
    }

    @GetMapping("/demo/synthetic-cases")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER', 'FIELD_INSPECTOR')")
    public ResponseEntity<Map<String, Object>> runSyntheticDemo() {
        return ResponseEntity.ok(hotspotService.runSyntheticDemoComparison());
    }
}
