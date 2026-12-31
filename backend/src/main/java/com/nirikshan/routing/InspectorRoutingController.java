package com.nirikshan.routing;

import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenComplaintPhotoRepository;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.DuplicateIssueGroupRepository;
import com.nirikshan.citizen.repository.RequestAttachmentRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.citizen.service.CitizenPhotoEvidenceService;
import com.nirikshan.security.ProjectSecurityService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.OffsetDateTime;
import java.util.ArrayList;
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

    public record DistrictWorkItemDto(
            UUID requestId,
            String referenceId,
            String title,
            String category,
            String state,
            String district,
            String villageLocality,
            String status,
            String assignedDepartmentCode,
            UUID assignmentId,
            String inspectorActorRef,
            String assignmentStatus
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
    @Autowired(required = false) private CitizenDevelopmentRequestRepository requestRepository;
    @Autowired(required = false) private DuplicateIssueGroupRepository duplicateGroupRepository;
    @Autowired(required = false) private RequestAttachmentRepository attachmentRepository;
    @Autowired(required = false) private CitizenComplaintPhotoRepository photoRepository;
    @Autowired(required = false) private RequestStatusHistoryRepository historyRepository;
    @Autowired(required = false) private CitizenPhotoEvidenceService photoEvidenceService;
    @Autowired(required = false) private com.nirikshan.routing.coordination.DepartmentCoordinationService departmentCoordinationService;

    public record AssignmentComplaintDetailsDto(
            UUID assignmentId,
            String referenceId,
            String title,
            String category,
            String departmentCode,
            String priority,
            String status,
            String district,
            String blockTaluka,
            String villageLocality,
            Double latitude,
            Double longitude,
            String description,
            String reasonForNeed,
            String aiVerificationSummary,
            String duplicateGroupCode,
            List<String> evidenceRefs
    ) {}

    public record ComplaintVerificationBody(
            String observations,
            Double latitude,
            Double longitude,
            String photoName,
            String resolutionOutcome
    ) {}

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
    @Transactional
    @PreAuthorize("hasRole('FIELD_INSPECTOR')")
    public ResponseEntity<List<AssignmentDto>> getMyAssignments(Authentication authentication) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveInspectorScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Field Inspector lacks valid district/state jurisdiction.");
        }
        String actor = authentication.getName();
        String actorDept = inferInspectorDepartment(actor);

        // Auto-route category-matched active citizen requests STRICTLY within the inspector's JWT jurisdiction
        if (requestRepository != null && actorDept != null) {
            var activePage = requestRepository.findForJurisdiction(
                    scope.state(), scope.district(), null, org.springframework.data.domain.PageRequest.of(0, 50));
            for (CitizenDevelopmentRequest r : activePage.getContent()) {
                if ("CLOSED".equalsIgnoreCase(r.getStatus()) || "RESOLVED".equalsIgnoreCase(r.getStatus()) || "REJECTED".equalsIgnoreCase(r.getStatus())) {
                    continue;
                }
                if (!matchesInspectorDepartment(actorDept, r.getAssignedDepartmentCode(), r.getCategory())) {
                    continue;
                }
                if (scope.state() != null && r.getState() != null && !scope.state().equalsIgnoreCase(r.getState())) {
                    continue;
                }
                if (scope.district() != null && r.getDistrict() != null && !scope.district().equalsIgnoreCase(r.getDistrict())) {
                    continue;
                }
                List<CaseAssignment> existing = new ArrayList<>();
                existing.addAll(assignmentRepository.findByTargetTypeAndTargetIdOrderByAssignedAtDesc("REQUEST", r.getId()));
                existing.addAll(assignmentRepository.findByTargetTypeAndTargetIdOrderByAssignedAtDesc("CITIZEN_REQUEST", r.getId()));
                List<CaseAssignment> activeExisting = existing.stream()
                        .filter(a -> a.getStatus() != null && !"TRANSFERRED".equalsIgnoreCase(a.getStatus()) && !"COMPLETED".equalsIgnoreCase(a.getStatus()))
                        .toList();
                if (activeExisting.isEmpty()) {
                    CaseAssignment autoCa = new CaseAssignment();
                    autoCa.setTargetType("REQUEST");
                    autoCa.setTargetId(r.getId());
                    autoCa.setWorkCodeOrRef(r.getReferenceId());
                    autoCa.setCategory(r.getCategory());
                    autoCa.setInspectorActorRef(actor);
                    autoCa.setDistrict(r.getDistrict() != null ? r.getDistrict() : scope.district());
                    autoCa.setState(r.getState() != null ? r.getState() : scope.state());
                    autoCa.setBlockTehsil(r.getBlockTaluka());
                    autoCa.setVillageTown(r.getVillageLocality());
                    autoCa.setPriority(r.getPriorityLevel() != null ? r.getPriorityLevel() : "MEDIUM");
                    autoCa.setStatus(DepartmentRoutingService.STATUS_ASSIGNED);
                    autoCa.setRoutingReason("Auto-routed by AI category intake (" + actorDept + ", " + scope.district() + ")");
                    autoCa.setActorProvenance("AI_AUTO_ROUTING");
                    autoCa.setAssignedAt(OffsetDateTime.now());
                    assignmentRepository.save(autoCa);
                } else {
                    CaseAssignment current = activeExisting.get(0);
                    if ((current.getInspectorActorRef() == null || current.getInspectorActorRef().isBlank())
                            && scope.district().equalsIgnoreCase(current.getDistrict())) {
                        current.setInspectorActorRef(actor);
                        current.setStatus(DepartmentRoutingService.STATUS_ASSIGNED);
                        assignmentRepository.save(current);
                    }
                }
            }
        }

        List<CaseAssignment> items = assignmentRepository.findByInspectorActorRefAndStatusInOrderByAssignedAtDesc(
                actor,
                List.of(DepartmentRoutingService.STATUS_ASSIGNED, "IN_PROGRESS", DepartmentRoutingService.STATUS_SUBMITTED)
        ).stream()
                .filter(a -> scope.state() == null || a.getState() == null || scope.state().equalsIgnoreCase(a.getState()))
                .filter(a -> scope.district() == null || a.getDistrict() == null || scope.district().equalsIgnoreCase(a.getDistrict()))
                .toList();
        return ResponseEntity.ok(items.stream().map(this::toDto).toList());
    }

    private String inferInspectorDepartment(String actor) {
        String lower = actor == null ? "" : actor.toLowerCase(java.util.Locale.ROOT);
        if (lower.contains("water")) return "WATER";
        if (lower.contains("road")) return "ROADS";
        if (lower.contains("edu")) return "EDUCATION";
        if (lower.contains("health")) return "HEALTH";
        if (lower.contains("elec")) return "ELECTRICAL";
        return null;
    }

    private boolean matchesInspectorDepartment(String actorDept, String assignedDept, String category) {
        String dept = assignedDept != null ? assignedDept.trim().toUpperCase(java.util.Locale.ROOT) : "";
        String cat = category != null ? category.trim().toUpperCase(java.util.Locale.ROOT) : "";
        if ("WATER".equals(actorDept)) {
            return dept.contains("WATER") || dept.equals("D002") || dept.equals("D022") || (dept.isEmpty() && cat.contains("WATER"));
        }
        if ("ROADS".equals(actorDept)) {
            return dept.contains("ROAD") || dept.equals("D001") || dept.equals("D021") || (dept.isEmpty() && cat.contains("ROAD"));
        }
        if ("EDUCATION".equals(actorDept)) {
            return dept.contains("EDU") || dept.equals("D011") || (dept.isEmpty() && cat.contains("EDU"));
        }
        if ("HEALTH".equals(actorDept)) {
            return dept.contains("HEALTH") || dept.equals("D004") || (dept.isEmpty() && cat.contains("HEALTH"));
        }
        if ("ELECTRICAL".equals(actorDept)) {
            return dept.contains("ELEC") || dept.equals("D005") || (dept.isEmpty() && (cat.contains("ELEC") || cat.contains("ENERGY")));
        }
        return false;
    }

    @GetMapping("/district-work")
    @Transactional(readOnly = true)
    @PreAuthorize("hasAnyRole('FIELD_INSPECTOR', 'DISTRICT_REVIEWER', 'NIRIKSHAN_ADMIN')")
    public ResponseEntity<List<DistrictWorkItemDto>> listDistrictWork(
            Authentication authentication,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String district) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveInspectorScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks authorized district/state jurisdiction.");
        }
        if (requestRepository == null) {
            return ResponseEntity.ok(List.of());
        }
        String st;
        String dist;
        if (!scope.isNationwide()) {
            if (scope.district() != null && district != null && !district.isBlank()
                    && !scope.district().equalsIgnoreCase(district.trim())) {
                throw new AccessDeniedException("Cross-district worklist access denied.");
            }
            if (scope.state() != null && state != null && !state.isBlank()
                    && !scope.state().equalsIgnoreCase(state.trim())) {
                throw new AccessDeniedException("Cross-state worklist access denied.");
            }
            st = scope.state();
            dist = scope.district();
        } else {
            st = (state != null && !state.isBlank()) ? state.trim() : null;
            dist = (district != null && !district.isBlank()) ? district.trim() : null;
        }
        var page = requestRepository.findForJurisdiction(
                st, dist, null, org.springframework.data.domain.PageRequest.of(0, 50));
        List<DistrictWorkItemDto> out = new ArrayList<>();
        for (CitizenDevelopmentRequest r : page.getContent()) {
            List<CaseAssignment> existing = assignmentRepository.findByTargetTypeAndTargetIdOrderByAssignedAtDesc("REQUEST", r.getId());
            if (existing.isEmpty()) {
                existing = assignmentRepository.findByTargetTypeAndTargetIdOrderByAssignedAtDesc("CITIZEN_REQUEST", r.getId());
            }
            CaseAssignment ca = existing.isEmpty() ? null : existing.get(0);
            out.add(new DistrictWorkItemDto(
                    r.getId(),
                    r.getReferenceId(),
                    r.getTitle(),
                    r.getCategory(),
                    r.getState(),
                    r.getDistrict(),
                    r.getVillageLocality(),
                    r.getStatus(),
                    r.getAssignedDepartmentCode(),
                    ca != null ? ca.getId() : null,
                    ca != null ? ca.getInspectorActorRef() : null,
                    ca != null ? ca.getStatus() : "UNASSIGNED"
            ));
        }
        return ResponseEntity.ok(out);
    }

    @PostMapping("/district-work/{requestId}/claim")
    @Transactional
    @PreAuthorize("hasRole('FIELD_INSPECTOR')")
    public ResponseEntity<AssignmentDto> claimDistrictWork(
            Authentication authentication,
            @PathVariable UUID requestId) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveInspectorScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Field Inspector lacks valid district/state jurisdiction.");
        }
        if (requestRepository == null) {
            return ResponseEntity.notFound().build();
        }
        CitizenDevelopmentRequest req = requestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + requestId));
        if (scope.state() != null && (req.getState() == null || !scope.state().equalsIgnoreCase(req.getState()))) {
            throw new AccessDeniedException("Cross-state complaint claim denied.");
        }
        if (scope.district() != null && (req.getDistrict() == null || !scope.district().equalsIgnoreCase(req.getDistrict()))) {
            throw new AccessDeniedException("Cross-district complaint claim denied.");
        }
        if ("CLOSED".equalsIgnoreCase(req.getStatus()) || "REJECTED".equalsIgnoreCase(req.getStatus())) {
            throw new IllegalStateException("Cannot claim a complaint that is already " + req.getStatus() + ".");
        }
        String actor = authentication.getName();
        String actorDept = inferInspectorDepartment(actor);
        if (actorDept != null && !matchesInspectorDepartment(actorDept, req.getAssignedDepartmentCode(), req.getCategory())) {
            throw new AccessDeniedException("Inspector department (" + actorDept + ") does not match complaint category/department.");
        }

        List<CaseAssignment> existing = assignmentRepository.findByTargetTypeAndTargetIdOrderByAssignedAtDesc("REQUEST", req.getId());
        if (existing.isEmpty()) {
            existing = assignmentRepository.findByTargetTypeAndTargetIdOrderByAssignedAtDesc("CITIZEN_REQUEST", req.getId());
        }
        if (!existing.isEmpty()) {
            String assignedRef = existing.get(0).getInspectorActorRef();
            if (assignedRef != null && !assignedRef.isBlank() && !actor.equals(assignedRef)) {
                throw new AccessDeniedException("Complaint is already assigned to another inspector.");
            }
        }
        CaseAssignment assignment = existing.isEmpty() ? new CaseAssignment() : existing.get(0);
        if (assignment.getId() == null) {
            assignment.setTargetType("REQUEST");
            assignment.setTargetId(req.getId());
            assignment.setWorkCodeOrRef(req.getReferenceId());
            assignment.setCategory(req.getCategory());
            assignment.setDistrict(req.getDistrict());
            assignment.setState(req.getState());
            assignment.setBlockTehsil(req.getBlockTaluka());
            assignment.setVillageTown(req.getVillageLocality());
            assignment.setPriority(req.getPriorityLevel() != null ? req.getPriorityLevel() : "MEDIUM");
            assignment.setAssignedByActor(actor);
            assignment.setRoutingReason("Claimed by Field Inspector from District Worklist (" + req.getDistrict() + ")");
        }
        assignment.setInspectorActorRef(actor);
        assignment.setStatus(DepartmentRoutingService.STATUS_ASSIGNED);
        assignment.setAssignedAt(OffsetDateTime.now());
        assignment = assignmentRepository.save(assignment);

        if ("SUBMITTED".equalsIgnoreCase(req.getStatus())
                || "ADDED_TO_BATCH".equalsIgnoreCase(req.getStatus())
                || "UNDER_VERIFICATION".equalsIgnoreCase(req.getStatus())) {
            req.setStatus("FIELD_VERIFICATION_IN_PROGRESS");
            requestRepository.save(req);
        }

        return ResponseEntity.ok(toDto(assignment));
    }

    @GetMapping("/my-assignments/{assignmentId}/details")
    @Transactional(readOnly = true)
    @PreAuthorize("hasRole('FIELD_INSPECTOR')")
    public ResponseEntity<AssignmentComplaintDetailsDto> getMyAssignmentDetails(
            Authentication authentication,
            @PathVariable UUID assignmentId) {
        CaseAssignment assignment = requireAssignedInspector(authentication, assignmentId);
        if (requestRepository == null) {
            return ResponseEntity.notFound().build();
        }
        CitizenDevelopmentRequest req = requestRepository.findById(assignment.getTargetId()).orElse(null);
        if (req == null) {
            return ResponseEntity.notFound().build();
        }
        String dupCode = null;
        if (req.getDuplicateGroupId() != null && duplicateGroupRepository != null) {
            dupCode = duplicateGroupRepository.findById(req.getDuplicateGroupId())
                    .map(g -> g.getGroupCode() + " (" + g.getMemberCount() + " complaints)")
                    .orElse(null);
        }
        List<String> evidence = new ArrayList<>();
        if (attachmentRepository != null) {
            attachmentRepository.findByRequestId(req.getId()).forEach(a -> evidence.add(a.getOriginalFilename()));
        }
        if (photoRepository != null) {
            photoRepository.findByRequestIdOrderByCreatedAtDesc(req.getId()).forEach(p -> evidence.add(p.getFileName()));
        }
        return ResponseEntity.ok(new AssignmentComplaintDetailsDto(
                assignment.getId(),
                req.getReferenceId(),
                req.getTitle(),
                req.getCategory(),
                assignment.getDepartment() != null ? assignment.getDepartment().getCode() : null,
                req.getPriorityLevel(),
                req.getStatus(),
                req.getDistrict(),
                req.getBlockTaluka(),
                req.getVillageLocality(),
                req.getLatitude() != null ? req.getLatitude().doubleValue() : null,
                req.getLongitude() != null ? req.getLongitude().doubleValue() : null,
                req.isConfidential() ? "[Confidential complaint details restricted]" : req.getDescription(),
                req.isConfidential() ? "[Restricted]" : req.getReasonForNeed(),
                req.getAiVerificationSummary(),
                dupCode,
                evidence
        ));
    }

    @PostMapping("/my-assignments/{assignmentId}/start-verification")
    @Transactional
    @PreAuthorize("hasRole('FIELD_INSPECTOR')")
    public ResponseEntity<AssignmentDto> startComplaintVerification(
            Authentication authentication,
            @PathVariable UUID assignmentId) {
        CaseAssignment assignment = requireAssignedInspector(authentication, assignmentId);
        assignment.setStatus("IN_PROGRESS");
        assignmentRepository.save(assignment);

        if (requestRepository != null) {
            requestRepository.findById(assignment.getTargetId()).ifPresent(req -> {
                String prev = req.getStatus();
                req.setStatus("FIELD_VERIFICATION_IN_PROGRESS");
                requestRepository.save(req);
                if (historyRepository != null) {
                    RequestStatusHistory h = new RequestStatusHistory();
                    h.setRequestId(req.getId());
                    h.setPreviousStatus(prev);
                    h.setNewStatus("FIELD_VERIFICATION_IN_PROGRESS");
                    h.setChangedByActor(authentication.getName());
                    h.setChangedByRole("ROLE_FIELD_INSPECTOR");
                    h.setReason("Field Inspector began on-site physical verification.");
                    historyRepository.save(h);
                }
            });
        }
        return ResponseEntity.ok(toDto(assignment));
    }

    @PostMapping("/my-assignments/{assignmentId}/submit-verification")
    @Transactional
    @PreAuthorize("hasRole('FIELD_INSPECTOR')")
    public ResponseEntity<AssignmentDto> submitComplaintVerification(
            Authentication authentication,
            @PathVariable UUID assignmentId,
            @RequestBody ComplaintVerificationBody body) {
        CaseAssignment assignment = requireAssignedInspector(authentication, assignmentId);
        String outcome = body != null && body.resolutionOutcome() != null
                ? body.resolutionOutcome().trim().toUpperCase(java.util.Locale.ROOT)
                : "ESCALATE_TO_REVIEWER";

        // Field Inspectors may NEVER perform final administrative grievance closure.
        if ("ADMIN_CLOSE".equals(outcome) || "FINAL_CLOSE".equals(outcome) || "CLOSED".equals(outcome)) {
            throw new AccessDeniedException(
                    "Field Inspectors cannot perform final administrative closure. Submit field-work completion for District Reviewer approval and citizen confirmation.");
        }

        boolean fieldWorkCompleted = "RESOLVED_CLOSE".equals(outcome) || "FIELD_COMPLETED".equals(outcome);

        CitizenDevelopmentRequest targetReq = requestRepository != null
                ? requestRepository.findById(assignment.getTargetId()).orElse(null)
                : null;
        if (targetReq != null && ("CLOSED".equalsIgnoreCase(targetReq.getStatus())
                || "REJECTED".equalsIgnoreCase(targetReq.getStatus()))) {
            throw new IllegalStateException(
                    "Complaint " + targetReq.getReferenceId() + " is already " + targetReq.getStatus()
                            + " and cannot be modified by a field verification update.");
        }

        if (fieldWorkCompleted) {
            // Extension 03: incomplete department dependencies block completion
            if (departmentCoordinationService != null) {
                departmentCoordinationService.assertAllDependenciesCompleted(assignment.getTargetId());
            }
            // Extension 04: require at least one site photo or supporting evidence before marking field work completed
            boolean hasStoredPhoto = photoRepository != null
                    && !photoRepository.findByRequestIdOrderByCreatedAtDesc(assignment.getTargetId()).isEmpty();
            boolean hasStoredAttachment = attachmentRepository != null
                    && !attachmentRepository.findByRequestId(assignment.getTargetId()).isEmpty();
            boolean hasPhotoPayload = body != null && body.photoName() != null && !body.photoName().isBlank();
            if (!hasStoredPhoto && !hasStoredAttachment && !hasPhotoPayload) {
                throw new IllegalStateException(
                        "Cannot mark field work completed without supporting site evidence. Upload at least one geotagged photo or attachment first.");
            }
        }

        // Preserve final administrative closure for District Reviewer approval + citizen confirmation.
        // Field work completion moves assignment -> COMPLETED and grievance -> UNDER_REVIEW.
        String targetReqStatus = "UNDER_REVIEW";
        assignment.setStatus(fieldWorkCompleted ? "COMPLETED" : DepartmentRoutingService.STATUS_SUBMITTED);
        assignmentRepository.save(assignment);

        if (targetReq != null) {
            String prev = targetReq.getStatus();
            targetReq.setStatus(targetReqStatus);
            targetReq.setInspectorVerifiedAt(OffsetDateTime.now());
            requestRepository.save(targetReq);
            if (historyRepository != null) {
                RequestStatusHistory h = new RequestStatusHistory();
                h.setRequestId(targetReq.getId());
                h.setPreviousStatus(prev);
                h.setNewStatus(targetReqStatus);
                h.setChangedByActor(authentication.getName());
                h.setChangedByRole("ROLE_FIELD_INSPECTOR");
                String obs = (body != null && body.observations() != null && !body.observations().isBlank())
                        ? ": " + body.observations() : "";
                String gps = (body != null && body.latitude() != null && body.longitude() != null)
                        ? " [GPS: " + body.latitude() + ", " + body.longitude() + "]" : "";
                String prefix = fieldWorkCompleted
                        ? (targetReq.isConfidential()
                                ? "Field work completed (sensitive case — awaiting mandatory District Reviewer approval; final closure restricted)"
                                : "Field work completed — sent for District Reviewer approval and citizen confirmation")
                        : "Not resolved in field — escalated to District Reviewer";
                h.setReason(prefix + obs + gps);
                historyRepository.save(h);
            }
        }
        return ResponseEntity.ok(toDto(assignment));
    }

    @PostMapping(value = "/my-assignments/{assignmentId}/verification-photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional
    @PreAuthorize("hasRole('FIELD_INSPECTOR')")
    public ResponseEntity<?> uploadComplaintVerificationPhoto(
            Authentication authentication,
            @PathVariable UUID assignmentId,
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "latitude", required = false) Double latitude,
            @RequestParam(value = "longitude", required = false) Double longitude,
            @RequestParam(value = "gpsAccuracyMeters", required = false) Double gpsAccuracyMeters,
            @RequestParam(value = "capturedAt", required = false) String capturedAt) {
        CaseAssignment assignment = requireAssignedInspector(authentication, assignmentId);
        if (photoEvidenceService == null) {
            return ResponseEntity.internalServerError().body(java.util.Map.of("message", "Photo evidence service unavailable."));
        }
        try {
            var saved = photoEvidenceService.uploadAuthorizedPhoto(
                    assignment.getTargetId(),
                    file,
                    authentication.getName(),
                    latitude,
                    longitude,
                    gpsAccuracyMeters,
                    capturedAt
            );
            return ResponseEntity.ok(java.util.Map.of(
                    "photoId", saved.getId(),
                    "fileName", saved.getFileName(),
                    "fileSizeBytes", saved.getFileSizeBytes()
            ));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(java.util.Map.of("message", ex.getMessage()));
        } catch (java.io.IOException ex) {
            return ResponseEntity.internalServerError().body(java.util.Map.of("message", "Failed to store verification photo."));
        }
    }

    private CaseAssignment requireAssignedInspector(Authentication authentication, UUID assignmentId) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveInspectorScope(authentication);
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Field Inspector lacks valid district/state jurisdiction.");
        }
        CaseAssignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> new IllegalArgumentException("Assignment not found: " + assignmentId));
        if (!authentication.getName().equals(assignment.getInspectorActorRef())) {
            throw new AccessDeniedException("Cannot access complaint assigned to another inspector.");
        }
        if (scope.state() != null && assignment.getState() != null
                && !scope.state().equalsIgnoreCase(assignment.getState())) {
            throw new AccessDeniedException("Cross-state inspection access denied.");
        }
        if (scope.district() != null && !scope.district().equalsIgnoreCase(assignment.getDistrict())) {
            throw new AccessDeniedException("Cross-district inspection access denied.");
        }
        return assignment;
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
