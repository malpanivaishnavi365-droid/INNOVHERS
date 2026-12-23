package com.nirikshan.routing;

import com.nirikshan.security.ProjectSecurityService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/routing")
public class InspectorRoutingController {

    public record RouteCaseInput(
            @NotBlank String targetType,
            @NotNull UUID targetId,
            String workCodeOrRef,
            @NotBlank String category,
            @NotBlank String district,
            @NotBlank String state,
            String blockTehsil,
            String villageTown,
            String priority,
            String actorProvenance
    ) {}

    public record AssignmentDto(
            UUID id,
            String targetType,
            UUID targetId,
            String workCodeOrRef,
            String category,
            String departmentCode,
            String inspectorActorRef,
            String district,
            String state,
            String blockTehsil,
            String villageTown,
            String priority,
            String status,
            String routingReason,
            String actorProvenance
    ) {}

    public record InspectorProfileDto(
            UUID id,
            String actorRef,
            String fullName,
            String departmentCode,
            String specialization,
            String state,
            String district,
            String blockTehsil,
            String villageTown,
            Boolean available,
            Integer activeWorkload,
            Integer maxWorkload
    ) {}

    private final DepartmentRoutingService routingService;
    private final CaseAssignmentRepository assignmentRepository;
    private final InspectorProfileRepository inspectorProfileRepository;
    private final ProjectSecurityService projectSecurityService;

    public InspectorRoutingController(
            DepartmentRoutingService routingService,
            CaseAssignmentRepository assignmentRepository,
            InspectorProfileRepository inspectorProfileRepository,
            ProjectSecurityService projectSecurityService) {
        this.routingService = routingService;
        this.assignmentRepository = assignmentRepository;
        this.inspectorProfileRepository = inspectorProfileRepository;
        this.projectSecurityService = projectSecurityService;
    }

    @GetMapping("/my-assignments")
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('FIELD_INSPECTOR')")
    public ResponseEntity<List<AssignmentDto>> getMyAssignments(Authentication authentication) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveInspectorScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Field Inspector lacks valid district/state jurisdiction.");
        }
        List<CaseAssignment> items = assignmentRepository.findByInspectorActorRefAndStatusInOrderByAssignedAtDesc(
                authentication.getName(),
                List.of(DepartmentRoutingService.STATUS_ASSIGNED, "IN_PROGRESS", DepartmentRoutingService.STATUS_SUBMITTED)
        );
        return ResponseEntity.ok(items.stream().map(this::toDto).toList());
    }

    @PostMapping("/assign")
    @Transactional
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<AssignmentDto> assignCase(
            Authentication authentication,
            @Valid @RequestBody RouteCaseInput input) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks authorized jurisdiction.");
        }
        if (!scope.isNationwide()) {
            if (scope.state() != null && !scope.state().equalsIgnoreCase(input.state())) {
                throw new AccessDeniedException("Cross-state routing is forbidden.");
            }
            if (scope.district() != null && !scope.district().equalsIgnoreCase(input.district())) {
                throw new AccessDeniedException("Cross-district routing is forbidden.");
            }
        }
        CaseAssignment saved = routingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                input.targetType(),
                input.targetId(),
                input.workCodeOrRef(),
                input.category(),
                input.district(),
                input.state(),
                input.blockTehsil(),
                input.villageTown(),
                input.priority(),
                authentication.getName(),
                input.actorProvenance() != null ? input.actorProvenance() : "DISTRICT_REVIEWER"
        ));
        return ResponseEntity.ok(toDto(saved));
    }

    @GetMapping("/unassigned")
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<List<AssignmentDto>> getUnassignedEscalations(Authentication authentication) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks authorized jurisdiction.");
        }
        List<CaseAssignment> items = scope.district() != null
                ? assignmentRepository.findByDistrictIgnoreCaseAndStatusOrderByAssignedAtDesc(
                        scope.district(), DepartmentRoutingService.STATUS_UNASSIGNED_ESCALATION)
                : assignmentRepository.findByStatusOrderByAssignedAtDesc(
                        DepartmentRoutingService.STATUS_UNASSIGNED_ESCALATION);
        if (!scope.isNationwide() && scope.state() != null) {
            items = items.stream().filter(a -> scope.state().equalsIgnoreCase(a.getState())).toList();
        }
        return ResponseEntity.ok(items.stream().map(this::toDto).toList());
    }

    @GetMapping("/inspectors")
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<List<InspectorProfileDto>> listInspectors(Authentication authentication) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks authorized jurisdiction.");
        }
        List<InspectorProfile> profiles = scope.district() != null
                ? inspectorProfileRepository.findByDistrictIgnoreCase(scope.district())
                : inspectorProfileRepository.findAll();
        if (!scope.isNationwide() && scope.state() != null) {
            profiles = profiles.stream().filter(p -> scope.state().equalsIgnoreCase(p.getState())).toList();
        }
        return ResponseEntity.ok(profiles.stream().map(this::toInspectorDto).toList());
    }

    private InspectorProfileDto toInspectorDto(InspectorProfile p) {
        return new InspectorProfileDto(
                p.getId(),
                p.getActorRef(),
                p.getFullName(),
                p.getDepartment() != null ? p.getDepartment().getCode() : p.getSpecialization(),
                p.getSpecialization(),
                p.getState(),
                p.getDistrict(),
                p.getBlockTehsil(),
                p.getVillageTown(),
                p.getAvailable(),
                p.getActiveWorkload(),
                p.getMaxWorkload()
        );
    }

    private AssignmentDto toDto(CaseAssignment a) {
        return new AssignmentDto(
                a.getId(),
                a.getTargetType(),
                a.getTargetId(),
                a.getWorkCodeOrRef(),
                a.getCategory(),
                a.getDepartment() != null ? a.getDepartment().getCode() : null,
                a.getInspectorActorRef(),
                a.getDistrict(),
                a.getState(),
                a.getBlockTehsil(),
                a.getVillageTown(),
                a.getPriority(),
                a.getStatus(),
                a.getRoutingReason(),
                a.getActorProvenance()
        );
    }
}
