package com.nirikshan.routing.coordination;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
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
            OffsetDateTime dueAt,
            String dependsOnDepartmentCode,
            boolean blockedByPrerequisite,
            String executionState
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
                referenceId, primaryDepartmentCode, supportingDepartmentCodes, reason,
                null, null, actorId, actorRole, actorDistrict
        );
    }

    @Transactional
    public CoordinationSummaryDto registerDependencies(
            String referenceId,
            String primaryDepartmentCode,
            List<String> supportingDepartmentCodes,
            String reason,
            OffsetDateTime dueAt,
            String dependsOnDepartmentCode,
            String actorId,
            String actorRole,
            String actorDistrict) {
        CitizenDevelopmentRequest req = loadRequestAndCheckJurisdiction(referenceId, actorRole, actorDistrict, true);
        String safeReason = sanitizeTextOrReject(reason, "COORDINATION_REASON", referenceId, actorId, actorRole);

        String primaryCode = normalizeCode(primaryDepartmentCode != null && !primaryDepartmentCode.isBlank()
                ? primaryDepartmentCode : req.getAssignedDepartmentCode());
        if (primaryCode != null && !primaryCode.isBlank()) {
            validateActiveDepartment(primaryCode);
            upsertDependency(req, primaryCode, "PRIMARY", "IN_PROGRESS", safeReason, actorId);
        }

        String normalizedPrereq = normalizeCode(dependsOnDepartmentCode);
        if (normalizedPrereq != null && !normalizedPrereq.isBlank()) {
            validateActiveDepartment(normalizedPrereq);
        } else {
            normalizedPrereq = null;
        }

        if (supportingDepartmentCodes != null) {
            for (String rawSup : supportingDepartmentCodes) {
                String supCode = normalizeCode(rawSup);
                if (supCode == null || supCode.isBlank() || supCode.equalsIgnoreCase(primaryCode)) continue;
                Department supDept = validateActiveDepartment(supCode);
                if (normalizedPrereq != null && normalizedPrereq.equalsIgnoreCase(supDept.getCode())) {
                    throw new IllegalArgumentException("Department task " + supDept.getCode() + " cannot depend on itself.");
                }
                if (normalizedPrereq != null && createsPrerequisiteCycle(req.getId(), supDept.getCode(), normalizedPrereq)) {
                    throw new IllegalArgumentException(
                            "Circular task dependency detected: " + supDept.getCode() + " cannot wait on " + normalizedPrereq + ".");
                }
                DepartmentDependency savedDep = upsertDependency(req, supDept.getCode(), "SUPPORTING", "PENDING", safeReason, actorId);
                if (dueAt != null) {
                    savedDep.setDueAt(dueAt);
                }
                if (normalizedPrereq != null) {
                    savedDep.setDependsOnDepartmentCode(normalizedPrereq);
                }
                dependencyRepository.save(savedDep);
                notificationService.sendNotification(
                        "ROLE_DISTRICT_REVIEWER",
                        req.getDistrict(),
                        req.getState(),
                        "Supporting Department Added (" + supDept.getCode() + "): " + req.getReferenceId(),
                        "Grievance " + req.getReferenceId() + " requires supporting coordination from " + supDept.getName()
                                + (normalizedPrereq != null ? " (waiting on " + normalizedPrereq + ")." : "."),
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
        return updateDependencyStatus(referenceId, departmentCode, newStatus, null, null, actorId, actorRole, actorDistrict);
    }

    @Transactional
    public CoordinationSummaryDto updateDependencyStatus(
            String referenceId,
            String departmentCode,
            String newStatus,
            OffsetDateTime dueAt,
            String dependsOnDepartmentCode,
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

        if (dependsOnDepartmentCode != null) {
            String normalizedPrereq = normalizeCode(dependsOnDepartmentCode);
            if (normalizedPrereq != null && !normalizedPrereq.isBlank()) {
                if (normalizedPrereq.equalsIgnoreCase(dep.getDepartmentCode())) {
                    throw new IllegalArgumentException("Department task " + dep.getDepartmentCode() + " cannot depend on itself.");
                }
                validateActiveDepartment(normalizedPrereq);
                if (createsPrerequisiteCycle(req.getId(), dep.getDepartmentCode(), normalizedPrereq)) {
                    throw new IllegalArgumentException(
                            "Circular task dependency detected: " + dep.getDepartmentCode() + " cannot wait on " + normalizedPrereq + ".");
                }
                dep.setDependsOnDepartmentCode(normalizedPrereq);
            } else {
                dep.setDependsOnDepartmentCode(null);
            }
        }
        if (dueAt != null) {
            dep.setDueAt(dueAt);
        }

        // Enforce task prerequisite gate: waiting tasks cannot start or complete until prerequisite completes
        String prereqCode = normalizeCode(dep.getDependsOnDepartmentCode());
        if (prereqCode != null && !prereqCode.isBlank()
                && ("IN_PROGRESS".equals(normStatus) || "COMPLETED".equals(normStatus))) {
            boolean prereqDone = dependencyRepository
                    .findByRequestIdAndDepartmentCodeIgnoreCase(req.getId(), prereqCode)
                    .map(p -> "COMPLETED".equalsIgnoreCase(p.getStatus()))
                    .orElse(true);
            if (!prereqDone) {
                throw new IllegalStateException(
                        "Task " + dep.getDepartmentCode() + " must wait until prerequisite department "
                                + prereqCode + " is COMPLETED."
                );
            }
        }

        dep.setStatus(normStatus);
        if ("COMPLETED".equals(normStatus)) {
            dep.setResolvedAt(OffsetDateTime.now());
        }
        dependencyRepository.save(dep);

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
        String fromCode = normalizeCode(req.getAssignedDepartmentCode());
        if (fromCode == null || fromCode.isBlank()) fromCode = "UNASSIGNED";

        if (fromCode.equalsIgnoreCase(targetDept.getCode())) {
            throw new IllegalArgumentException("Cannot transfer grievance to the same department (" + targetDept.getCode() + ").");
        }

        List<DepartmentHandoff> prior = handoffRepository.findByRequestIdOrderByHopNumberAscCreatedAtAsc(req.getId());
        int nextHop = prior.size() + 1;
        long completedHops = prior.stream().filter(h -> "COMPLETED".equals(h.getStatus())).count();
        boolean revisitsPreviousDept = prior.stream()
                .filter(h -> "COMPLETED".equals(h.getStatus()))
                .anyMatch(h -> h.getFromDepartmentCode().equalsIgnoreCase(targetDept.getCode()));
        boolean isLoop = revisitsPreviousDept || completedHops >= MAX_HOPS_BEFORE_LOOP_FLAG;

        if (isLoop && !overrideLoop) {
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
            requestRepository.save(req);

            recordStatusHistory(req, req.getStatus(), actorId, actorRole,
                    "Circular or repeated hand-off loop detected (" + fromCode + " -> " + targetDept.getCode()
                            + "); transfer blocked and escalated for human review.");

            notificationService.sendNotification(
                    "ROLE_NIRIKSHAN_ADMIN",
                    req.getDistrict(),
                    req.getState(),
                    "Department Hand-off Loop Detected: " + req.getReferenceId(),
                    "Circular/repeated transfer from " + fromCode + " to " + targetDept.getCode()
                            + " was blocked on hop #" + nextHop + ". Human review required.",
                    "HANDOFF_LOOP_ESCALATION",
                    "CRITICAL",
                    "notif-loop-" + blocked.getId()
            );

            auditService.recordEvent(
                    actorId, actorRole, req.getDistrict(), req.getState(),
                    "DEPARTMENT_HANDOFF_LOOP_BLOCKED", "CitizenDevelopmentRequest", req.getReferenceId(),
                    blocked.getId().toString(), "ESCALATED",
                    fromCode + " -> " + targetDept.getCode() + " blocked (loop detected)"
            );

            return new HandoffResultDto(
                    blocked.getId(), req.getReferenceId(), nextHop, fromCode, targetDept.getCode(),
                    "LOOP_BLOCKED", true,
                    "Circular or repeated department hand-off detected; escalated for human review."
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
        String fromCode = normalizeCode(req.getAssignedDepartmentCode());
        if (fromCode == null || fromCode.isBlank()) fromCode = "UNASSIGNED";

        List<DepartmentHandoff> prior = handoffRepository.findByRequestIdOrderByHopNumberAscCreatedAtAsc(req.getId());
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
            upsertDependency(req, fromCode, "SUPPORTING", "COMPLETED", "Handed off to " + targetDept.getCode(), initiatedBy);
        }
        upsertDependency(req, targetDept.getCode(), "PRIMARY", "IN_PROGRESS", safeReason, initiatedBy);

        req.setAssignedDepartmentCode(targetDept.getCode());
        req.setHandoffCount(req.getHandoffCount() + 1);
        requestRepository.save(req);

        recordStatusHistory(req, req.getStatus(), initiatedBy, initiatedRole,
                "Department hand-off #" + hopNumber + ": " + fromCode + " -> " + targetDept.getCode() + " (" + safeReason + ")");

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

    private DepartmentDependency upsertDependency(
            CitizenDevelopmentRequest req,
            String deptCode,
            String role,
            String status,
            String reason,
            String actorId) {
        DepartmentDependency dep = dependencyRepository
                .findByRequestIdAndDepartmentCodeIgnoreCase(req.getId(), deptCode)
                .orElseGet(DepartmentDependency::new);
        dep.setRequestId(req.getId());
        dep.setReferenceId(req.getReferenceId());
        dep.setDepartmentCode(deptCode);
        dep.setDependencyRole(role);
        dep.setStatus(status);
        dep.setDependencyReason(reason);
        if (dep.getCreatedBy() == null) dep.setCreatedBy(actorId);
        if ("COMPLETED".equals(status)) dep.setResolvedAt(OffsetDateTime.now());
        return dependencyRepository.save(dep);
    }

    /**
     * Checks whether adding taskCode -> prereqCode creates a cycle in the linked task graph.
     */
    private boolean createsPrerequisiteCycle(UUID requestId, String taskCode, String prereqCode) {
        Set<String> visited = new HashSet<>();
        String current = normalizeCode(prereqCode);
        while (current != null && !current.isBlank()) {
            if (current.equalsIgnoreCase(taskCode)) return true;
            if (!visited.add(current)) return true;
            Optional<DepartmentDependency> next = dependencyRepository
                    .findByRequestIdAndDepartmentCodeIgnoreCase(requestId, current);
            current = next.map(d -> normalizeCode(d.getDependsOnDepartmentCode())).orElse(null);
        }
        return false;
    }

    /**
     * Reusable Extension 03 closure gate: returns department codes whose required tasks
     * are not yet COMPLETED for the given grievance.
     */
    public static List<String> findIncompleteDependencyDepartments(
            DepartmentDependencyRepository repo, UUID requestId) {
        if (repo == null || requestId == null) return List.of();
        return repo.findByRequestIdOrderByCreatedAtAsc(requestId).stream()
                .filter(d -> !"COMPLETED".equalsIgnoreCase(d.getStatus()))
                .map(DepartmentDependency::getDepartmentCode)
                .toList();
    }

    public static void assertCanCloseGrievance(
            DepartmentDependencyRepository repo, UUID requestId, String referenceId) {
        List<String> incomplete = findIncompleteDependencyDepartments(repo, requestId);
        if (!incomplete.isEmpty()) {
            throw new IllegalStateException(
                    "Grievance " + referenceId + " cannot be closed while required department tasks are incomplete: "
                            + String.join(", ", incomplete)
            );
        }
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
        List<DepartmentDependency> rawDeps = dependencyRepository.findByRequestIdOrderByCreatedAtAsc(req.getId());
        Map<String, String> statusByDept = new HashMap<>();
        for (DepartmentDependency d : rawDeps) {
            if (d.getDepartmentCode() != null) {
                statusByDept.put(normalizeCode(d.getDepartmentCode()), d.getStatus());
            }
        }
        List<DependencyDto> deps = rawDeps.stream()
                .map(d -> {
                    String prereq = normalizeCode(d.getDependsOnDepartmentCode());
                    boolean waiting = prereq != null && !prereq.isBlank()
                            && !"COMPLETED".equalsIgnoreCase(d.getStatus())
                            && !"COMPLETED".equalsIgnoreCase(statusByDept.getOrDefault(prereq, "COMPLETED"));
                    String execState = "COMPLETED".equalsIgnoreCase(d.getStatus())
                            ? "COMPLETED"
                            : waiting
                            ? "WAITING_ON_PREREQUISITE"
                            : "BLOCKED".equalsIgnoreCase(d.getStatus())
                            ? "BLOCKED"
                            : "IN_PROGRESS".equalsIgnoreCase(d.getStatus())
                            ? "IN_PROGRESS"
                            : "READY";
                    return new DependencyDto(
                            d.getId(), d.getDepartmentCode(), d.getDependencyRole(), d.getStatus(),
                            d.getAssignedAuthorityRef(), d.getDependencyReason(), d.getCreatedBy(),
                            d.getCreatedAt(), d.getResolvedAt(), d.getDueAt(),
                            d.getDependsOnDepartmentCode(), waiting, execState
                    );
                }).toList();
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
