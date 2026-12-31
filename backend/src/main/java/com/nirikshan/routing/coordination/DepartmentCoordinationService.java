package com.nirikshan.routing.coordination;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.CaseAssignmentRepository;
import com.nirikshan.routing.Department;
import com.nirikshan.routing.DepartmentRepository;
import com.nirikshan.routing.DepartmentRoutingService;
import com.nirikshan.security.adversarial.AdversarialInputGuard;
import com.nirikshan.security.adversarial.SecurityAuditService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.*;

/**
 * Extension 03: Multi-Department Dependencies, Controlled Hand-offs,
 * Circular/Repeated Hand-off Loop Detection, and Accountability.
 */
@Service
public class DepartmentCoordinationService {

    public static final int MAX_HOPS_BEFORE_LOOP_FLAG = 3;
    private static final Set<String> VALID_DEPENDENCY_STATUSES = Set.of("PENDING", "IN_PROGRESS", "COMPLETED", "BLOCKED");

    public record DependencyDto(
            UUID id,
            String departmentCode,
            String dependencyRole,
            String status,
            String assignedAuthorityRef,
            String dependencyReason,
            String createdBy,
            OffsetDateTime createdAt,
            OffsetDateTime resolvedAt,
            OffsetDateTime deadlineAt,
            String prerequisiteDepartmentCode
    ) {}

    public record HandoffDto(
            UUID id,
            int hopNumber,
            String fromDepartmentCode,
            String toDepartmentCode,
            String reason,
            String status,
            boolean loopDetected,
            String initiatedBy,
            String initiatedRole,
            String approvedBy,
            OffsetDateTime createdAt,
            OffsetDateTime completedAt
    ) {}

    public record CoordinationSummaryDto(
            String referenceId,
            String primaryDepartmentCode,
            String grievanceStatus,
            int handoffCount,
            boolean handoffLoopDetected,
            List<DependencyDto> dependencies,
            List<HandoffDto> handoffs
    ) {}

    public record HandoffResultDto(
            UUID handoffId,
            String referenceId,
            int hopNumber,
            String fromDepartmentCode,
            String toDepartmentCode,
            String status,
            boolean loopDetected,
            String message
    ) {}

    private final CitizenDevelopmentRequestRepository requestRepository;
    private final DepartmentRepository departmentRepository;
    private final DepartmentDependencyRepository dependencyRepository;
    private final DepartmentHandoffRepository handoffRepository;
    private final RequestStatusHistoryRepository historyRepository;
    private final DepartmentRoutingService routingService;
    private final NotificationService notificationService;
    private final AuditService auditService;

    @Autowired(required = false)
    private AdversarialInputGuard adversarialInputGuard;

    @Autowired(required = false)
    private SecurityAuditService securityAuditService;

    @Autowired(required = false)
    private CaseAssignmentRepository caseAssignmentRepository;

    public DepartmentCoordinationService(
            CitizenDevelopmentRequestRepository requestRepository,
            DepartmentRepository departmentRepository,
            DepartmentDependencyRepository dependencyRepository,
            DepartmentHandoffRepository handoffRepository,
            RequestStatusHistoryRepository historyRepository,
            DepartmentRoutingService routingService,
            NotificationService notificationService,
            AuditService auditService) {
        this.requestRepository = requestRepository;
        this.departmentRepository = departmentRepository;
        this.dependencyRepository = dependencyRepository;
        this.handoffRepository = handoffRepository;
        this.historyRepository = historyRepository;
        this.routingService = routingService;
        this.notificationService = notificationService;
        this.auditService = auditService;
    }

    @Transactional
    public CoordinationSummaryDto registerDependencies(
            String referenceId,
            String primaryDepartmentCode,
            List<String> supportingDepartmentCodes,
            String reason,
            String actorId,
            String actorRole,
            String actorDistrict) {
        return registerDependencies(
                referenceId,
                primaryDepartmentCode,
                supportingDepartmentCodes,
                reason,
                null,
                null,
                actorId,
                actorRole,
                actorDistrict
        );
    }

    @Transactional
    public CoordinationSummaryDto registerDependencies(
            String referenceId,
            String primaryDepartmentCode,
            List<String> supportingDepartmentCodes,
            String reason,
            Map<String, OffsetDateTime> departmentDeadlines,
            Map<String, String> prerequisiteDepartments,
            String actorId,
            String actorRole,
            String actorDistrict) {
        CitizenDevelopmentRequest req = loadRequestAndCheckJurisdiction(referenceId, actorRole, actorDistrict, true);
        String safeReason = sanitizeTextOrReject(reason, "COORDINATION_REASON", referenceId, actorId, actorRole);

        String primaryCode = normalizeCode(primaryDepartmentCode != null && !primaryDepartmentCode.isBlank()
                ? primaryDepartmentCode : req.getAssignedDepartmentCode());

        // Reject circular prerequisite graphs (e.g., A -> B and B -> A)
        if (prerequisiteDepartments != null && !prerequisiteDepartments.isEmpty()) {
            validateNoPrerequisiteCycles(req.getId(), prerequisiteDepartments);
        }

        if (primaryCode != null && !primaryCode.isBlank()) {
            validateActiveDepartment(primaryCode);
            OffsetDateTime primaryDeadline = resolveTaskDeadline(req, primaryCode, departmentDeadlines);
            String primaryPrereq = resolvePrerequisiteCode(primaryCode, prerequisiteDepartments);
            String primaryStatus = (primaryPrereq != null && !isDependencyCompleted(req.getId(), primaryPrereq))
                    ? "BLOCKED"
                    : "IN_PROGRESS";
            upsertDependency(req, primaryCode, "PRIMARY", primaryStatus, safeReason, actorId, primaryDeadline, primaryPrereq);
        }

        if (supportingDepartmentCodes != null) {
            for (String rawSup : supportingDepartmentCodes) {
                String supCode = normalizeCode(rawSup);
                if (supCode == null || supCode.isBlank() || supCode.equalsIgnoreCase(primaryCode)) continue;
                Department supDept = validateActiveDepartment(supCode);
                OffsetDateTime supDeadline = resolveTaskDeadline(req, supDept.getCode(), departmentDeadlines);
                String supPrereq = resolvePrerequisiteCode(supDept.getCode(), prerequisiteDepartments);
                String initialStatus = (supPrereq != null && !isDependencyCompleted(req.getId(), supPrereq))
                        ? "BLOCKED"
                        : "PENDING";
                upsertDependency(req, supDept.getCode(), "SUPPORTING", initialStatus, safeReason, actorId, supDeadline, supPrereq);
                notificationService.sendNotification(
                        "ROLE_DISTRICT_REVIEWER",
                        req.getDistrict(),
                        req.getState(),
                        "Supporting Department Added (" + supDept.getCode() + "): " + req.getReferenceId(),
                        "Grievance " + req.getReferenceId() + " requires supporting coordination from " + supDept.getName() + ".",
                        "DEPARTMENT_DEPENDENCY_ADDED",
                        req.getPriorityLevel(),
                        "notif-dep-" + req.getId() + "-" + supDept.getCode()
                );
            }
        }

        auditService.recordEvent(
                actorId, actorRole, req.getDistrict(), req.getState(),
                "REGISTER_DEPARTMENT_DEPENDENCIES", "CitizenDevelopmentRequest", req.getReferenceId(),
                UUID.randomUUID().toString(), "SUCCESS", safeReason
        );

        return buildSummary(req);
    }

    @Transactional
    public CoordinationSummaryDto updateDependencyStatus(
            String referenceId,
            String departmentCode,
            String newStatus,
            String actorId,
            String actorRole,
            String actorDistrict) {
        CitizenDevelopmentRequest req = loadRequestAndCheckJurisdiction(referenceId, actorRole, actorDistrict, false);
        String normStatus = newStatus != null ? newStatus.trim().toUpperCase(Locale.ROOT) : "";
        if (!VALID_DEPENDENCY_STATUSES.contains(normStatus)) {
            throw new IllegalArgumentException("Invalid dependency status: " + newStatus);
        }
        DepartmentDependency dep = dependencyRepository
                .findByRequestIdAndDepartmentCodeIgnoreCase(req.getId(), departmentCode.trim())
                .orElseThrow(() -> new IllegalArgumentException("Dependency not found for department: " + departmentCode));

        if (("IN_PROGRESS".equals(normStatus) || "COMPLETED".equals(normStatus))
                && dep.getPrerequisiteDepartmentCode() != null
                && !dep.getPrerequisiteDepartmentCode().isBlank()) {
            String prereqCode = dep.getPrerequisiteDepartmentCode().trim();
            DepartmentDependency prereq = dependencyRepository
                    .findByRequestIdAndDepartmentCodeIgnoreCase(req.getId(), prereqCode)
                    .orElse(null);
            if (prereq == null || !"COMPLETED".equals(prereq.getStatus())) {
                String prereqState = prereq != null ? prereq.getStatus() : "NOT_REGISTERED";
                throw new IllegalStateException(
                        "Cannot mark " + dep.getDepartmentCode() + " as " + normStatus
                                + " while prerequisite department " + prereqCode + " is " + prereqState + "."
                );
            }
        }

        dep.setStatus(normStatus);
        if ("COMPLETED".equals(normStatus)) {
            dep.setResolvedAt(OffsetDateTime.now());
        } else {
            dep.setResolvedAt(null);
        }
        dependencyRepository.save(dep);

        // Automatically re-evaluate dependent tasks when a prerequisite changes state
        List<DepartmentDependency> allDeps = dependencyRepository.findByRequestIdOrderByCreatedAtAsc(req.getId());
        if ("COMPLETED".equals(normStatus)) {
            for (DepartmentDependency child : allDeps) {
                if (child.getDepartmentCode().equalsIgnoreCase(dep.getDepartmentCode())) continue;
                if (child.getPrerequisiteDepartmentCode() != null
                        && child.getPrerequisiteDepartmentCode().equalsIgnoreCase(dep.getDepartmentCode())
                        && "BLOCKED".equalsIgnoreCase(child.getStatus())) {
                    child.setStatus("PENDING");
                    dependencyRepository.save(child);
                    auditService.recordEvent(
                            actorId, actorRole, req.getDistrict(), req.getState(),
                            "DEPENDENCY_UNBLOCKED", "CitizenDevelopmentRequest", req.getReferenceId(),
                            UUID.randomUUID().toString(), "SUCCESS",
                            "Department " + child.getDepartmentCode() + " unblocked (BLOCKED -> PENDING) after prerequisite "
                                    + dep.getDepartmentCode() + " completed."
                    );
                }
            }
        } else {
            for (DepartmentDependency child : allDeps) {
                if (child.getDepartmentCode().equalsIgnoreCase(dep.getDepartmentCode())) continue;
                if (child.getPrerequisiteDepartmentCode() != null
                        && child.getPrerequisiteDepartmentCode().equalsIgnoreCase(dep.getDepartmentCode())
                        && "PENDING".equalsIgnoreCase(child.getStatus())) {
                    child.setStatus("BLOCKED");
                    dependencyRepository.save(child);
                }
            }
        }

        auditService.recordEvent(
                actorId, actorRole, req.getDistrict(), req.getState(),
                "UPDATE_DEPENDENCY_STATUS", "CitizenDevelopmentRequest", req.getReferenceId(),
                UUID.randomUUID().toString(), "SUCCESS",
                "Department " + dep.getDepartmentCode() + " dependency marked " + normStatus
        );
        return buildSummary(req);
    }

    @Transactional
    public HandoffResultDto executeHandoff(
            String referenceId,
            String toDepartmentCode,
            String reason,
            boolean overrideLoop,
            String actorId,
            String actorRole,
            String actorDistrict) {
        if (!isApproverRole(actorRole)) {
            throw new AccessDeniedException("Only District Reviewer or Ministry Admin can execute a department hand-off.");
        }
        CitizenDevelopmentRequest req = loadRequestAndCheckJurisdiction(referenceId, actorRole, actorDistrict, true);
        String safeReason = sanitizeTextOrReject(reason, "HANDOFF_REASON", referenceId, actorId, actorRole);
        Department targetDept = validateActiveDepartment(normalizeCode(toDepartmentCode));
        String rawFromCode = normalizeCode(req.getAssignedDepartmentCode());
        final String fromCode = (rawFromCode == null || rawFromCode.isBlank()) ? "UNASSIGNED" : rawFromCode;

        if (fromCode.equalsIgnoreCase(targetDept.getCode())) {
            throw new IllegalArgumentException("Cannot transfer grievance to the same department (" + targetDept.getCode() + ").");
        }

        List<DepartmentHandoff> prior = handoffRepository.findByRequestIdOrderByHopNumberAscCreatedAtAsc(req.getId());
        int nextHop = prior.size() + 1;
        long completedHops = prior.stream().filter(h -> "COMPLETED".equals(h.getStatus())).count();
        boolean revisitsPreviousDept = prior.stream()
                .filter(h -> "COMPLETED".equals(h.getStatus()))
                .anyMatch(h -> h.getFromDepartmentCode().equalsIgnoreCase(targetDept.getCode()));
        boolean isLoop = req.isHandoffLoopDetected() || revisitsPreviousDept || completedHops >= MAX_HOPS_BEFORE_LOOP_FLAG;

        if (isLoop && !overrideLoop) {
            String seniorAuthority = "Senior Escalation Authority (Ministry Admin / District Reviewer)";
            DepartmentHandoff blocked = new DepartmentHandoff();
            blocked.setRequestId(req.getId());
            blocked.setReferenceId(req.getReferenceId());
            blocked.setHopNumber(nextHop);
            blocked.setFromDepartmentCode(fromCode);
            blocked.setToDepartmentCode(targetDept.getCode());
            blocked.setReason(safeReason);
            blocked.setStatus("LOOP_BLOCKED");
            blocked.setLoopDetected(true);
            blocked.setInitiatedBy(actorId);
            blocked.setInitiatedRole(actorRole);
            blocked = handoffRepository.save(blocked);

            req.setHandoffLoopDetected(true);
            req.setStatus("HUMAN_REVIEW_REQUIRED");
            req.setModerationStatus("MANDATORY_HUMAN_REVIEW");
            req.setHumanInterventionFlagged(true);
            req.setAssignedAuthorityRef(seniorAuthority);
            requestRepository.save(req);

            recordStatusHistory(req, req.getStatus(), actorId, actorRole,
                    "Circular or repeated hand-off loop detected (" + fromCode + " -> " + targetDept.getCode()
                            + "); transfer blocked and escalated to " + seniorAuthority + ".");

            notificationService.sendNotification(
                    "ROLE_NIRIKSHAN_ADMIN",
                    req.getDistrict(),
                    req.getState(),
                    "Department Hand-off Loop Detected: " + req.getReferenceId(),
                    "Circular/repeated transfer from " + fromCode + " to " + targetDept.getCode()
                            + " was blocked on hop #" + nextHop + ". Escalated to " + seniorAuthority + ".",
                    "HANDOFF_LOOP_ESCALATION",
                    "CRITICAL",
                    "notif-loop-" + blocked.getId()
            );

            auditService.recordEvent(
                    actorId, actorRole, req.getDistrict(), req.getState(),
                    "DEPARTMENT_HANDOFF_LOOP_BLOCKED", "CitizenDevelopmentRequest", req.getReferenceId(),
                    blocked.getId().toString(), "ESCALATED",
                    fromCode + " -> " + targetDept.getCode() + " blocked (loop detected; assigned to " + seniorAuthority + ")"
            );

            return new HandoffResultDto(
                    blocked.getId(), req.getReferenceId(), nextHop, fromCode, targetDept.getCode(),
                    "LOOP_BLOCKED", true,
                    "Circular or repeated department hand-off detected; ordinary transfers halted and escalated to " + seniorAuthority + "."
            );
        }

        return completeHandoffInternal(req, fromCode, targetDept, nextHop, safeReason, isLoop, actorId, actorRole, actorId);
    }

    @Transactional
    public HandoffResultDto requestHandoff(
            String referenceId,
            String toDepartmentCode,
            String reason,
            String actorId,
            String actorRole,
            String actorDistrict) {
        if (!"ROLE_FIELD_INSPECTOR".equals(actorRole) && !isApproverRole(actorRole)) {
            throw new AccessDeniedException("Unauthorized role for hand-off request: " + actorRole);
        }
        CitizenDevelopmentRequest req = loadRequestAndCheckJurisdiction(referenceId, actorRole, actorDistrict, false);
        String safeReason = sanitizeTextOrReject(reason, "HANDOFF_REQUEST_REASON", referenceId, actorId, actorRole);
        Department targetDept = validateActiveDepartment(normalizeCode(toDepartmentCode));
        String rawFromCode = normalizeCode(req.getAssignedDepartmentCode());
        final String fromCode = (rawFromCode == null || rawFromCode.isBlank()) ? "UNASSIGNED" : rawFromCode;

        if (fromCode.equalsIgnoreCase(targetDept.getCode())) {
            throw new IllegalArgumentException("Cannot request transfer to the same department (" + targetDept.getCode() + ").");
        }

        List<DepartmentHandoff> prior = handoffRepository.findByRequestIdOrderByHopNumberAscCreatedAtAsc(req.getId());
        // Idempotent guard: return existing pending identical transfer request instead of creating a duplicate
        Optional<DepartmentHandoff> existingPending = prior.stream()
                .filter(h -> "REQUESTED".equals(h.getStatus())
                        && h.getFromDepartmentCode().equalsIgnoreCase(fromCode)
                        && h.getToDepartmentCode().equalsIgnoreCase(targetDept.getCode()))
                .findFirst();
        if (existingPending.isPresent()) {
            DepartmentHandoff p = existingPending.get();
            return new HandoffResultDto(
                    p.getId(), req.getReferenceId(), p.getHopNumber(), p.getFromDepartmentCode(), p.getToDepartmentCode(),
                    "REQUESTED", false,
                    "Duplicate hand-off request suppressed; existing pending request returned."
            );
        }
        int nextHop = prior.size() + 1;

        DepartmentHandoff handoff = new DepartmentHandoff();
        handoff.setRequestId(req.getId());
        handoff.setReferenceId(req.getReferenceId());
        handoff.setHopNumber(nextHop);
        handoff.setFromDepartmentCode(fromCode);
        handoff.setToDepartmentCode(targetDept.getCode());
        handoff.setReason(safeReason);
        handoff.setStatus("REQUESTED");
        handoff.setLoopDetected(false);
        handoff.setInitiatedBy(actorId);
        handoff.setInitiatedRole(actorRole);
        handoff = handoffRepository.save(handoff);

        notificationService.sendNotification(
                "ROLE_DISTRICT_REVIEWER",
                req.getDistrict(),
                req.getState(),
                "Hand-off Approval Needed: " + req.getReferenceId(),
                "Transfer requested from " + fromCode + " to " + targetDept.getCode() + " by " + actorId + ".",
                "HANDOFF_REQUESTED",
                req.getPriorityLevel(),
                "notif-hoff-req-" + handoff.getId()
        );

        auditService.recordEvent(
                actorId, actorRole, req.getDistrict(), req.getState(),
                "DEPARTMENT_HANDOFF_REQUESTED", "CitizenDevelopmentRequest", req.getReferenceId(),
                handoff.getId().toString(), "PENDING_APPROVAL",
                fromCode + " -> " + targetDept.getCode() + ": " + safeReason
        );

        return new HandoffResultDto(
                handoff.getId(), req.getReferenceId(), nextHop, fromCode, targetDept.getCode(),
                "REQUESTED", false,
                "Hand-off request recorded and awaiting District Reviewer or Admin approval."
        );
    }

    @Transactional
    public HandoffResultDto decideRequestedHandoff(
            UUID handoffId,
            boolean approve,
            boolean overrideLoop,
            String actorId,
            String actorRole,
            String actorDistrict) {
        if (!isApproverRole(actorRole)) {
            throw new AccessDeniedException("Only District Reviewer or Ministry Admin can approve or reject hand-off requests.");
        }
        DepartmentHandoff requested = handoffRepository.findById(handoffId)
                .orElseThrow(() -> new IllegalArgumentException("Hand-off request not found: " + handoffId));
        CitizenDevelopmentRequest req = loadRequestAndCheckJurisdiction(requested.getReferenceId(), actorRole, actorDistrict, true);

        if (!"REQUESTED".equals(requested.getStatus())) {
            throw new IllegalStateException("Hand-off " + handoffId + " is already in status " + requested.getStatus());
        }

        if (!approve) {
            requested.setStatus("REJECTED");
            requested.setApprovedBy(actorId);
            requested.setCompletedAt(OffsetDateTime.now());
            handoffRepository.save(requested);
            auditService.recordEvent(
                    actorId, actorRole, req.getDistrict(), req.getState(),
                    "DEPARTMENT_HANDOFF_REJECTED", "CitizenDevelopmentRequest", req.getReferenceId(),
                    requested.getId().toString(), "REJECTED",
                    "Rejected hand-off to " + requested.getToDepartmentCode()
            );
            return new HandoffResultDto(
                    requested.getId(), req.getReferenceId(), requested.getHopNumber(),
                    requested.getFromDepartmentCode(), requested.getToDepartmentCode(),
                    "REJECTED", false, "Hand-off request rejected."
            );
        }

        // Re-run loop guard before finalizing approval
        Department targetDept = validateActiveDepartment(requested.getToDepartmentCode());
        requested.setStatus("REJECTED"); // close pending request cleanly before executeHandoff creates/completes canonical hop
        requested.setApprovedBy(actorId);
        handoffRepository.save(requested);
        return executeHandoff(req.getReferenceId(), targetDept.getCode(), requested.getReason(),
                overrideLoop, actorId, actorRole, actorDistrict);
    }

    @Transactional(readOnly = true)
    public CoordinationSummaryDto getCoordinationSummary(String referenceId, String actorRole, String actorDistrict) {
        CitizenDevelopmentRequest req = loadRequestAndCheckJurisdiction(referenceId, actorRole, actorDistrict, false);
        return buildSummary(req);
    }

    private HandoffResultDto completeHandoffInternal(
            CitizenDevelopmentRequest req,
            String fromCode,
            Department targetDept,
            int hopNumber,
            String safeReason,
            boolean loopOverrideUsed,
            String initiatedBy,
            String initiatedRole,
            String approvedBy) {
        OffsetDateTime now = OffsetDateTime.now();

        DepartmentHandoff handoff = new DepartmentHandoff();
        handoff.setRequestId(req.getId());
        handoff.setReferenceId(req.getReferenceId());
        handoff.setHopNumber(hopNumber);
        handoff.setFromDepartmentCode(fromCode);
        handoff.setToDepartmentCode(targetDept.getCode());
        handoff.setReason(safeReason);
        handoff.setStatus("COMPLETED");
        handoff.setLoopDetected(loopOverrideUsed);
        handoff.setInitiatedBy(initiatedBy);
        handoff.setInitiatedRole(initiatedRole);
        handoff.setApprovedBy(approvedBy);
        handoff.setCompletedAt(now);
        handoff = handoffRepository.save(handoff);

        // Preserve original reference_id & history; update active primary owner
        if (!"UNASSIGNED".equalsIgnoreCase(fromCode)) {
            upsertDependency(req, fromCode, "SUPPORTING", "COMPLETED", "Handed off to " + targetDept.getCode(), initiatedBy, null, null);
        }
        upsertDependency(req, targetDept.getCode(), "PRIMARY", "IN_PROGRESS", safeReason, initiatedBy, null, null);

        req.setAssignedDepartmentCode(targetDept.getCode());
        req.setHandoffCount(req.getHandoffCount() + 1);
        requestRepository.save(req);

        recordStatusHistory(req, req.getStatus(), initiatedBy, initiatedRole,
                "Department hand-off #" + hopNumber + ": " + fromCode + " -> " + targetDept.getCode() + " (" + safeReason + ")");

        // Supersede previous active Field Inspector assignments so the old inspector
        // no longer owns the transferred case (preserving full assignment history).
        if (caseAssignmentRepository != null) {
            List<CaseAssignment> priorAssignments = new ArrayList<>();
            priorAssignments.addAll(caseAssignmentRepository.findByTargetTypeAndTargetIdOrderByAssignedAtDesc("REQUEST", req.getId()));
            priorAssignments.addAll(caseAssignmentRepository.findByTargetTypeAndTargetIdOrderByAssignedAtDesc("CITIZEN_REQUEST", req.getId()));
            for (CaseAssignment oldCa : priorAssignments) {
                if (oldCa.getStatus() != null && Set.of("ASSIGNED", "IN_PROGRESS", "SUBMITTED", "PENDING_DISTRICT_REVIEW", "UNASSIGNED_ESCALATION")
                        .contains(oldCa.getStatus().toUpperCase(Locale.ROOT))) {
                    oldCa.setStatus("TRANSFERRED");
                    oldCa.setRoutingReason("Superseded by department hand-off #" + hopNumber + ": "
                            + fromCode + " -> " + targetDept.getCode() + " (" + safeReason + ")");
                    caseAssignmentRepository.save(oldCa);
                }
            }
        }

        routingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                "REQUEST",
                req.getId(),
                req.getReferenceId(),
                req.getCategory(),
                req.getDistrict(),
                req.getState(),
                req.getBlockTaluka(),
                req.getVillageLocality(),
                req.getPriorityLevel(),
                initiatedBy,
                initiatedRole
        ), targetDept.getCode());

        notificationService.sendNotification(
                "ROLE_DISTRICT_REVIEWER",
                req.getDistrict(),
                req.getState(),
                "Department Hand-off Completed (" + targetDept.getCode() + "): " + req.getReferenceId(),
                "Grievance " + req.getReferenceId() + " transferred from " + fromCode + " to " + targetDept.getName() + ".",
                "DEPARTMENT_HANDOFF_COMPLETED",
                req.getPriorityLevel(),
                "notif-hoff-" + handoff.getId()
        );

        auditService.recordEvent(
                initiatedBy, initiatedRole, req.getDistrict(), req.getState(),
                "DEPARTMENT_HANDOFF_COMPLETED", "CitizenDevelopmentRequest", req.getReferenceId(),
                handoff.getId().toString(), "SUCCESS",
                fromCode + " -> " + targetDept.getCode() + " (hop=" + hopNumber + ")"
        );

        return new HandoffResultDto(
                handoff.getId(), req.getReferenceId(), hopNumber, fromCode, targetDept.getCode(),
                "COMPLETED", loopOverrideUsed,
                "Grievance transferred from " + fromCode + " to " + targetDept.getCode() + "."
        );
    }

    public void assertAllDependenciesCompleted(UUID requestId) {
        if (requestId == null) return;
        List<DepartmentDependency> incomplete = dependencyRepository.findByRequestIdOrderByCreatedAtAsc(requestId).stream()
                .filter(d -> !"COMPLETED".equalsIgnoreCase(d.getStatus()))
                .toList();
        if (!incomplete.isEmpty()) {
            String pendingList = incomplete.stream()
                    .map(d -> d.getDepartmentCode() + "(" + d.getStatus() + ")")
                    .reduce((a, b) -> a + ", " + b)
                    .orElse("");
            throw new IllegalStateException(
                    "Cannot resolve or close parent grievance while departmental tasks remain incomplete: " + pendingList
            );
        }
    }

    private void upsertDependency(
            CitizenDevelopmentRequest req,
            String deptCode,
            String role,
            String status,
            String reason,
            String actorId,
            OffsetDateTime deadlineAt,
            String prerequisiteDepartmentCode) {
        DepartmentDependency dep = dependencyRepository
                .findByRequestIdAndDepartmentCodeIgnoreCase(req.getId(), deptCode)
                .orElseGet(DepartmentDependency::new);
        dep.setRequestId(req.getId());
        dep.setReferenceId(req.getReferenceId());
        dep.setDepartmentCode(deptCode);
        dep.setDependencyRole(role);
        dep.setStatus(status);
        dep.setDependencyReason(reason);
        if (dep.getAssignedAuthorityRef() == null || dep.getAssignedAuthorityRef().isBlank()) {
            dep.setAssignedAuthorityRef(resolveTaskOwner(req, deptCode));
        }
        if (dep.getCreatedBy() == null) dep.setCreatedBy(actorId);
        if (deadlineAt != null) {
            dep.setDeadlineAt(deadlineAt);
        } else if (dep.getDeadlineAt() == null) {
            dep.setDeadlineAt(req.getResponseDeadlineAt() != null ? req.getResponseDeadlineAt() : OffsetDateTime.now().plusDays(5));
        }
        if (prerequisiteDepartmentCode != null) {
            dep.setPrerequisiteDepartmentCode(prerequisiteDepartmentCode);
        }
        if ("COMPLETED".equals(status)) dep.setResolvedAt(OffsetDateTime.now());
        dependencyRepository.save(dep);
    }

    private String resolveTaskOwner(CitizenDevelopmentRequest req, String deptCode) {
        if (caseAssignmentRepository != null && req.getId() != null) {
            List<CaseAssignment> assignments = caseAssignmentRepository
                    .findByTargetTypeAndTargetIdOrderByAssignedAtDesc("REQUEST", req.getId());
            for (CaseAssignment ca : assignments) {
                if (ca.getDepartment() != null
                        && deptCode.equalsIgnoreCase(ca.getDepartment().getCode())
                        && ca.getInspectorActorRef() != null
                        && !ca.getInspectorActorRef().isBlank()
                        && !"TRANSFERRED".equalsIgnoreCase(ca.getStatus())) {
                    return ca.getInspectorActorRef();
                }
            }
        }
        return departmentRepository.findByCodeIgnoreCase(deptCode)
                .map(d -> d.getName() + " - Duty Officer")
                .orElse(deptCode + " - Duty Officer");
    }

    private void validateNoPrerequisiteCycles(UUID requestId, Map<String, String> incomingPrereqs) {
        Map<String, String> graph = new HashMap<>();
        for (DepartmentDependency existing : dependencyRepository.findByRequestIdOrderByCreatedAtAsc(requestId)) {
            if (existing.getPrerequisiteDepartmentCode() != null && !existing.getPrerequisiteDepartmentCode().isBlank()) {
                graph.put(normalizeCode(existing.getDepartmentCode()), normalizeCode(existing.getPrerequisiteDepartmentCode()));
            }
        }
        for (Map.Entry<String, String> entry : incomingPrereqs.entrySet()) {
            String child = normalizeCode(entry.getKey());
            String parent = normalizeCode(entry.getValue());
            if (child == null || child.isBlank() || parent == null || parent.isBlank()) continue;
            if (child.equalsIgnoreCase(parent)) {
                throw new IllegalArgumentException("Department cannot depend on itself: " + child);
            }
            graph.put(child, parent);
        }
        for (String node : graph.keySet()) {
            Set<String> visited = new HashSet<>();
            String curr = node;
            while (curr != null && graph.containsKey(curr)) {
                if (!visited.add(curr)) {
                    throw new IllegalArgumentException("Circular prerequisite dependency detected involving department: " + curr);
                }
                curr = graph.get(curr);
            }
        }
    }

    private OffsetDateTime resolveTaskDeadline(
            CitizenDevelopmentRequest req,
            String deptCode,
            Map<String, OffsetDateTime> departmentDeadlines) {
        if (departmentDeadlines != null) {
            for (Map.Entry<String, OffsetDateTime> entry : departmentDeadlines.entrySet()) {
                if (entry.getKey() != null && entry.getKey().trim().equalsIgnoreCase(deptCode) && entry.getValue() != null) {
                    return entry.getValue();
                }
            }
        }
        return req.getResponseDeadlineAt() != null ? req.getResponseDeadlineAt() : OffsetDateTime.now().plusDays(5);
    }

    private String resolvePrerequisiteCode(String deptCode, Map<String, String> prerequisiteDepartments) {
        if (prerequisiteDepartments == null) return null;
        for (Map.Entry<String, String> entry : prerequisiteDepartments.entrySet()) {
            if (entry.getKey() != null && entry.getKey().trim().equalsIgnoreCase(deptCode)
                    && entry.getValue() != null && !entry.getValue().isBlank()) {
                String prereq = normalizeCode(entry.getValue());
                if (prereq.equalsIgnoreCase(deptCode)) {
                    throw new IllegalArgumentException("Department cannot depend on itself: " + deptCode);
                }
                return prereq;
            }
        }
        return null;
    }

    private boolean isDependencyCompleted(UUID requestId, String deptCode) {
        return dependencyRepository.findByRequestIdAndDepartmentCodeIgnoreCase(requestId, deptCode)
                .map(d -> "COMPLETED".equalsIgnoreCase(d.getStatus()))
                .orElse(false);
    }

    private CitizenDevelopmentRequest loadRequestAndCheckJurisdiction(
            String referenceId, String actorRole, String actorDistrict, boolean writeOp) {
        if ("ROLE_GUEST".equals(actorRole) || (writeOp && "ROLE_RISK_ANALYST".equals(actorRole))) {
            throw new AccessDeniedException("Role " + actorRole + " is not authorized for department coordination.");
        }
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Grievance not found: " + referenceId));

        if (("ROLE_DISTRICT_REVIEWER".equals(actorRole) || "ROLE_FIELD_INSPECTOR".equals(actorRole))
                && actorDistrict != null && !actorDistrict.isBlank()
                && !req.getDistrict().equalsIgnoreCase(actorDistrict.trim())) {
            throw new AccessDeniedException("Cross-district department coordination denied for " + req.getDistrict());
        }
        return req;
    }

    private Department validateActiveDepartment(String code) {
        if (code == null || code.isBlank()) {
            throw new IllegalArgumentException("Target department code is required.");
        }
        return departmentRepository.findByCodeIgnoreCase(code.trim())
                .filter(d -> Boolean.TRUE.equals(d.getActive()))
                .orElseThrow(() -> new IllegalArgumentException("Unknown or inactive department: " + code));
    }

    private String sanitizeTextOrReject(String raw, String channel, String ref, String actorId, String actorRole) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Reason is required.");
        }
        String trimmed = raw.trim();
        if (adversarialInputGuard != null) {
            var res = adversarialInputGuard.inspect(trimmed, channel, 1000);
            if ("BLOCKED".equals(res.outcome())) {
                if (securityAuditService != null) {
                    securityAuditService.recordSecurityEvent(
                            String.join(",", res.attackCategories()), res.severity(), channel, "BLOCKED",
                            ref, String.join(",", res.attemptedActions()), "DENY",
                            actorId, actorRole, res.sanitizedExplanation(), trimmed
                    );
                }
                throw new IllegalArgumentException("Reason rejected by security policy.");
            }
            if (!"SAFE".equals(res.outcome()) && !res.sanitizedText().isBlank()) {
                return res.sanitizedText();
            }
        }
        return trimmed;
    }

    private void recordStatusHistory(CitizenDevelopmentRequest req, String newStatus, String actor, String role, String reason) {
        RequestStatusHistory h = new RequestStatusHistory();
        h.setRequestId(req.getId());
        h.setPreviousStatus(req.getStatus());
        h.setNewStatus(newStatus);
        h.setChangedByActor(actor);
        h.setChangedByRole(role);
        h.setReason(reason);
        historyRepository.save(h);
    }

    private CoordinationSummaryDto buildSummary(CitizenDevelopmentRequest req) {
        List<DependencyDto> deps = dependencyRepository.findByRequestIdOrderByCreatedAtAsc(req.getId()).stream()
                .map(d -> new DependencyDto(
                        d.getId(), d.getDepartmentCode(), d.getDependencyRole(), d.getStatus(),
                        d.getAssignedAuthorityRef(), d.getDependencyReason(), d.getCreatedBy(),
                        d.getCreatedAt(), d.getResolvedAt(), d.getDeadlineAt(), d.getPrerequisiteDepartmentCode()
                )).toList();
        List<HandoffDto> handoffs = handoffRepository.findByRequestIdOrderByHopNumberAscCreatedAtAsc(req.getId()).stream()
                .map(h -> new HandoffDto(
                        h.getId(), h.getHopNumber(), h.getFromDepartmentCode(), h.getToDepartmentCode(),
                        h.getReason(), h.getStatus(), h.isLoopDetected(), h.getInitiatedBy(),
                        h.getInitiatedRole(), h.getApprovedBy(), h.getCreatedAt(), h.getCompletedAt()
                )).toList();
        return new CoordinationSummaryDto(
                req.getReferenceId(),
                req.getAssignedDepartmentCode(),
                req.getStatus(),
                req.getHandoffCount(),
                req.isHandoffLoopDetected(),
                deps,
                handoffs
        );
    }

    private static boolean isApproverRole(String role) {
        return "ROLE_NIRIKSHAN_ADMIN".equals(role) || "ROLE_DISTRICT_REVIEWER".equals(role);
    }

    private static String normalizeCode(String code) {
        return code == null ? null : code.trim().toUpperCase(Locale.ROOT);
    }
}
