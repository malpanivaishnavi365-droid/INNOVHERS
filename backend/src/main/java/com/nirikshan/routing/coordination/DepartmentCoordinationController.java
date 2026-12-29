package com.nirikshan.routing.coordination;

import com.nirikshan.routing.coordination.DepartmentCoordinationService.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Extension 03: Authorized Department Dependencies & Controlled Hand-off APIs.
 * Never exposed to unauthenticated or public citizen routes.
 */
@RestController
@RequestMapping("/routing/coordination")
public class DepartmentCoordinationController {

    public record RegisterDependenciesDto(
            String primaryDepartmentCode,
            List<String> supportingDepartmentCodes,
            @NotBlank String reason,
            OffsetDateTime dueAt,
            String dependsOnDepartmentCode
    ) {}

    public record HandoffInputDto(
            @NotBlank String toDepartmentCode,
            @NotBlank String reason,
            boolean overrideLoop
    ) {}

    public record HandoffDecisionDto(
            boolean approve,
            boolean overrideLoop
    ) {}

    public record DependencyStatusDto(
            @NotBlank String status,
            OffsetDateTime dueAt,
            String dependsOnDepartmentCode
    ) {}

    private final DepartmentCoordinationService coordinationService;

    public DepartmentCoordinationController(DepartmentCoordinationService coordinationService) {
        this.coordinationService = coordinationService;
    }

    @GetMapping("/{referenceId}")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'DISTRICT_REVIEWER', 'RISK_ANALYST', 'FIELD_INSPECTOR')")
    public ResponseEntity<CoordinationSummaryDto> getCoordination(
            @PathVariable String referenceId,
            Authentication auth) {
        return ResponseEntity.ok(coordinationService.getCoordinationSummary(
                referenceId, extractRole(auth), extractDistrict(auth)
        ));
    }

    @PostMapping("/{referenceId}/dependencies")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'DISTRICT_REVIEWER')")
    public ResponseEntity<CoordinationSummaryDto> registerDependencies(
            @PathVariable String referenceId,
            @Valid @RequestBody RegisterDependenciesDto dto,
            Authentication auth) {
        return ResponseEntity.ok(coordinationService.registerDependencies(
                referenceId,
                dto.primaryDepartmentCode(),
                dto.supportingDepartmentCodes(),
                dto.reason(),
                dto.dueAt(),
                dto.dependsOnDepartmentCode(),
                extractActor(auth),
                extractRole(auth),
                extractDistrict(auth)
        ));
    }

    @PatchMapping("/{referenceId}/dependencies/{departmentCode}")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'DISTRICT_REVIEWER', 'FIELD_INSPECTOR')")
    public ResponseEntity<CoordinationSummaryDto> updateDependencyStatus(
            @PathVariable String referenceId,
            @PathVariable String departmentCode,
            @Valid @RequestBody DependencyStatusDto dto,
            Authentication auth) {
        return ResponseEntity.ok(coordinationService.updateDependencyStatus(
                referenceId,
                departmentCode,
                dto.status(),
                dto.dueAt(),
                dto.dependsOnDepartmentCode(),
                extractActor(auth),
                extractRole(auth),
                extractDistrict(auth)
        ));
    }

    @PostMapping("/{referenceId}/handoffs")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'DISTRICT_REVIEWER')")
    public ResponseEntity<HandoffResultDto> executeHandoff(
            @PathVariable String referenceId,
            @Valid @RequestBody HandoffInputDto dto,
            Authentication auth) {
        return ResponseEntity.ok(coordinationService.executeHandoff(
                referenceId,
                dto.toDepartmentCode(),
                dto.reason(),
                dto.overrideLoop(),
                extractActor(auth),
                extractRole(auth),
                extractDistrict(auth)
        ));
    }

    @PostMapping("/{referenceId}/handoffs/request")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'DISTRICT_REVIEWER', 'FIELD_INSPECTOR')")
    public ResponseEntity<HandoffResultDto> requestHandoff(
            @PathVariable String referenceId,
            @Valid @RequestBody HandoffInputDto dto,
            Authentication auth) {
        return ResponseEntity.ok(coordinationService.requestHandoff(
                referenceId,
                dto.toDepartmentCode(),
                dto.reason(),
                extractActor(auth),
                extractRole(auth),
                extractDistrict(auth)
        ));
    }

    @PostMapping("/handoffs/{handoffId}/decision")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'DISTRICT_REVIEWER')")
    public ResponseEntity<HandoffResultDto> decideHandoff(
            @PathVariable UUID handoffId,
            @Valid @RequestBody HandoffDecisionDto dto,
            Authentication auth) {
        return ResponseEntity.ok(coordinationService.decideRequestedHandoff(
                handoffId,
                dto.approve(),
                dto.overrideLoop(),
                extractActor(auth),
                extractRole(auth),
                extractDistrict(auth)
        ));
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
