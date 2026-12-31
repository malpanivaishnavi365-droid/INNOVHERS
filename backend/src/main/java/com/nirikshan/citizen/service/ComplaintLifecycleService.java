package com.nirikshan.citizen.service;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.auth.CitizenAuthService;
import com.nirikshan.citizen.entity.CitizenAccount;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.ComplaintEscalation;
import com.nirikshan.citizen.entity.DuplicateIssueGroup;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.ComplaintEscalationRepository;
import com.nirikshan.citizen.repository.DuplicateIssueGroupRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.DepartmentRoutingService;
import com.nirikshan.routing.coordination.DepartmentCoordinationService;
import com.nirikshan.security.ProjectSecurityService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.*;

@Service
public class ComplaintLifecycleService {

    private static final Set<String> TERMINAL_OR_INVALID = Set.of(
            "CLOSED", "REJECTED", "INVALID_SPAM", "INVALID_TEST", "INVALID_GIBBERISH"
    );

    private final CitizenDevelopmentRequestRepository requestRepository;
    private final DuplicateIssueGroupRepository duplicateGroupRepository;
    private final ComplaintEscalationRepository escalationRepository;
    private final RequestStatusHistoryRepository historyRepository;
    private final NotificationService notificationService;
    private final AuditService auditService;
    private final CitizenAuthService citizenAuthService;
    private final DepartmentRoutingService departmentRoutingService;

    @Autowired(required = false)
    private DepartmentCoordinationService departmentCoordinationService;

    @Autowired(required = false)
    private EscalationLifecycleService escalationLifecycleService;

    @Autowired
    public ComplaintLifecycleService(
            CitizenDevelopmentRequestRepository requestRepository,
            DuplicateIssueGroupRepository duplicateGroupRepository,
            ComplaintEscalationRepository escalationRepository,
            RequestStatusHistoryRepository historyRepository,
            NotificationService notificationService,
            AuditService auditService,
            CitizenAuthService citizenAuthService,
            @Autowired(required = false) DepartmentRoutingService departmentRoutingService) {
        this.requestRepository = requestRepository;
        this.duplicateGroupRepository = duplicateGroupRepository;
        this.escalationRepository = escalationRepository;
        this.historyRepository = historyRepository;
        this.notificationService = notificationService;
        this.auditService = auditService;
        this.citizenAuthService = citizenAuthService;
        this.departmentRoutingService = departmentRoutingService;
    }

    public record DuplicateCandidateDto(
            String referenceId,
            String title,
            String category,
            String district,
            String villageLocality,
            String status,
            UUID duplicateGroupId,
            double similarityScore
    ) {}

    public record SlaStatusDto(
            String referenceId,
            String status,
            String priorityLevel,
            boolean isConfidential,
            OffsetDateTime submittedAt,
            OffsetDateTime acknowledgedAt,
            OffsetDateTime responseDeadlineAt,
            OffsetDateTime governmentResponseAt,
            OffsetDateTime inspectorVerifiedAt,
            OffsetDateTime districtApprovedAt,
            OffsetDateTime citizenVerifiedAt,
            OffsetDateTime closedAt,
            OffsetDateTime reopenedAt,
            long remainingHours,
            long overdueHours,
            boolean overdue,
            String assignedDepartmentCode,
            String assignedAuthorityRef,
            String citizenVerificationStatus,
            String governmentResponseText
    ) {}

    @Transactional(readOnly = true)
    public List<DuplicateCandidateDto> findPotentialDuplicates(
            String category, String district, String village, String title, String description) {
        if (category == null || district == null || district.isBlank()) {
            return List.of();
        }
        List<CitizenDevelopmentRequest> open = requestRepository
                .findByCategoryIgnoreCaseAndDistrictIgnoreCaseAndStatusNotIn(
                        category.trim(), district.trim(), TERMINAL_OR_INVALID);
        Set<String> queryTokens = tokenize((title != null ? title : "") + " " + (description != null ? description : ""));
        List<DuplicateCandidateDto> matches = new ArrayList<>();
        for (CitizenDevelopmentRequest existing : open) {
            if (existing.isConfidential()) continue; // Never leak confidential complaints as public duplicates
            Set<String> existingTokens = tokenize(existing.getTitle() + " " + existing.getDescription());
            double jaccard = jaccard(queryTokens, existingTokens);
            boolean sameVillage = village != null && !village.isBlank()
                    && existing.getVillageLocality() != null
                    && village.trim().equalsIgnoreCase(existing.getVillageLocality().trim());
            double score = sameVillage ? Math.min(1.0, jaccard + 0.25) : jaccard;
            if (score >= 0.30 || (sameVillage && jaccard >= 0.15)) {
                matches.add(new DuplicateCandidateDto(
                        existing.getReferenceId(),
                        existing.getTitle(),
                        existing.getCategory(),
                        existing.getDistrict(),
                        existing.getVillageLocality(),
                        existing.getStatus(),
                        existing.getDuplicateGroupId(),
                        Math.round(score * 100.0) / 100.0
                ));
            }
        }
        matches.sort(Comparator.comparingDouble(DuplicateCandidateDto::similarityScore).reversed());
        return matches.size() > 5 ? matches.subList(0, 5) : matches;
    }

    @Transactional
    public DuplicateIssueGroup linkToDuplicateGroup(CitizenDevelopmentRequest newReq, String targetReferenceId) {
        CitizenDevelopmentRequest target = requestRepository.findByReferenceId(targetReferenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Target duplicate complaint not found: " + targetReferenceId));

        DuplicateIssueGroup group;
        if (target.getDuplicateGroupId() != null) {
            group = duplicateGroupRepository.findById(target.getDuplicateGroupId()).orElse(null);
        } else {
            group = null;
        }
        if (group == null) {
            group = new DuplicateIssueGroup();
            group.setGroupCode("GRP-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT));
            group.setCategory(target.getCategory());
            group.setDistrict(target.getDistrict());
            group.setVillageLocality(target.getVillageLocality());
            group.setCanonicalTitle(target.getTitle());
            group.setMemberCount(1);
            group = duplicateGroupRepository.save(group);
            target.setDuplicateGroupId(group.getId());
            requestRepository.save(target);
        }

        group.setMemberCount(group.getMemberCount() + 1);
        group = duplicateGroupRepository.save(group);
        newReq.setDuplicateGroupId(group.getId());
        requestRepository.save(newReq);

        notificationService.sendNotification(
                "ROLE_DISTRICT_REVIEWER",
                newReq.getDistrict(),
                newReq.getState(),
                "Duplicate Issue Linked (" + group.getGroupCode() + ")",
                "Complaint " + newReq.getReferenceId() + " linked to issue group " + group.getGroupCode()
                        + " (preserving both individual complaint IDs).",
                "DUPLICATE_IDENTIFIED",
                newReq.getPriorityLevel(),
                "dup-link-" + newReq.getReferenceId()
        );
        return group;
    }

    @Transactional
    public CitizenDevelopmentRequest submitInspectorFindings(
            String referenceId,
            ProjectSecurityService.UserGeographicScope scope,
            String inspectorActor,
            String findingsRemarks) {
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Inspector authorization required.");
        }
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));

        if (!scope.isNationwide() && scope.district() != null && !scope.district().equalsIgnoreCase(req.getDistrict())) {
            throw new AccessDeniedException("Cross-district access denied for inspector.");
        }

        String prev = req.getStatus();
        req.setStatus("INSPECTOR_VERIFIED_PENDING_REVIEW");
        req.setInspectorVerifiedAt(OffsetDateTime.now());
        CitizenDevelopmentRequest saved = requestRepository.save(req);

        recordStatusHistory(saved.getId(), prev, saved.getStatus(), inspectorActor, scope.primaryRole(),
                "Inspector submitted field verification findings: " + findingsRemarks);

        notificationService.sendNotification(
                "ROLE_DISTRICT_REVIEWER",
                saved.getDistrict(),
                saved.getState(),
                "Inspector Findings Awaiting Approval: " + saved.getReferenceId(),
                "Field Inspector submitted verification findings for " + saved.getReferenceId() + ". District Reviewer approval required before citizen notification.",
                "INSPECTOR_SUBMISSION_AWAITING_APPROVAL",
                saved.getPriorityLevel(),
                "insp-submit-" + saved.getReferenceId() + "-" + System.currentTimeMillis()
        );

        auditService.recordEvent(inspectorActor, scope.primaryRole(), saved.getDistrict(), saved.getState(),
                "INSPECTOR_SUBMIT_FINDINGS", "CitizenDevelopmentRequest", saved.getReferenceId(),
                UUID.randomUUID().toString(), "SUCCESS", findingsRemarks);
        return saved;
    }

    @Transactional
    public CitizenDevelopmentRequest reviewerDecision(
            String referenceId,
            ProjectSecurityService.UserGeographicScope scope,
            String reviewerActor,
            String decision,
            String governmentResponseText,
            String reassignCategoryOrDept,
            String remarks) {
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Reviewer authorization required.");
        }
        String role = scope.primaryRole();
        if (!"ROLE_DISTRICT_REVIEWER".equals(role) && !"ROLE_NIRIKSHAN_ADMIN".equals(role)
                && !"DISTRICT_REVIEWER".equals(role) && !"NIRIKSHAN_ADMIN".equals(role)) {
            throw new AccessDeniedException("Only District Reviewer or Ministry Admin can execute review decisions.");
        }

        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));

        if (!scope.isNationwide() && scope.district() != null && !scope.district().equalsIgnoreCase(req.getDistrict())) {
            throw new AccessDeniedException("Cross-district review access denied.");
        }

        String normDecision = decision != null ? decision.trim().toUpperCase(Locale.ROOT) : "";
        String prev = req.getStatus();
        OffsetDateTime now = OffsetDateTime.now();

        if ("APPROVE_RESPONSE".equals(normDecision) || "APPROVE".equals(normDecision)) {
            if (departmentCoordinationService != null) {
                departmentCoordinationService.assertAllDependenciesCompleted(req.getId());
            }
            req.setDistrictApprovedAt(now);
            req.setGovernmentResponseAt(now);
            req.setGovernmentResponseText(governmentResponseText != null && !governmentResponseText.isBlank()
                    ? governmentResponseText.trim()
                    : "Verified by District Reviewer and resolved.");
            req.setStatus("AWAITING_CITIZEN_CONFIRMATION");
            req.setCitizenVerificationStatus("AWAITING_CITIZEN_CONFIRMATION");
            req.setAcceptedOrRejectedAt(req.getAcceptedOrRejectedAt() != null ? req.getAcceptedOrRejectedAt() : now);
            req.setModerationStatus(req.isConfidential() ? "CONFIDENTIAL_APPROVED" : "APPROVED_FOR_PUBLIC");

            CitizenDevelopmentRequest saved = requestRepository.save(req);
            recordStatusHistory(saved.getId(), prev, saved.getStatus(), reviewerActor, role,
                    "District Reviewer approved government response: " + (remarks != null ? remarks : "Approved"));

            notifyCitizenAndLinked(saved, "Government Resolution Ready for Verification: " + saved.getReferenceId(),
                    "Your complaint " + saved.getReferenceId() + " has a verified government response. Please confirm if the issue is resolved.",
                    "CITIZEN_VERIFICATION_REQUESTED");

            auditService.recordEvent(reviewerActor, role, saved.getDistrict(), saved.getState(),
                    "REVIEWER_APPROVE_RESPONSE", "CitizenDevelopmentRequest", saved.getReferenceId(),
                    UUID.randomUUID().toString(), "SUCCESS", "AWAITING_CITIZEN_CONFIRMATION");
            return saved;
        }

        if ("REQUEST_REINSPECTION".equals(normDecision) || "REVERIFY".equals(normDecision)) {
            req.setStatus("REINSPECTION_REQUIRED");
            CitizenDevelopmentRequest saved = requestRepository.save(req);
            recordStatusHistory(saved.getId(), prev, saved.getStatus(), reviewerActor, role,
                    "Reinspection requested: " + (remarks != null ? remarks : "Additional verification needed"));
            notificationService.sendNotification(
                    "ROLE_FIELD_INSPECTOR", saved.getDistrict(), saved.getState(),
                    "Reinspection Requested: " + saved.getReferenceId(),
                    "District Reviewer requested reinspection: " + (remarks != null ? remarks : ""),
                    "REINSPECTION_REQUESTED", saved.getPriorityLevel(),
                    "reinsp-" + saved.getReferenceId() + "-" + System.currentTimeMillis());
            return saved;
        }

        if ("REJECT".equals(normDecision)) {
            req.setStatus("REJECTED");
            req.setAcceptedOrRejectedAt(now);
            CitizenDevelopmentRequest saved = requestRepository.save(req);
            recordStatusHistory(saved.getId(), prev, saved.getStatus(), reviewerActor, role,
                    "Complaint rejected by District Reviewer: " + (remarks != null ? remarks : "Not eligible"));
            notifyCitizenAndLinked(saved, "Complaint Update: " + saved.getReferenceId(),
                    "Complaint " + saved.getReferenceId() + " was reviewed and closed/rejected: " + (remarks != null ? remarks : ""),
                    "COMPLAINT_REJECTED");
            return saved;
        }

        if ("ACCEPT_AND_ASSIGN".equals(normDecision)) {
            req.setAcceptedOrRejectedAt(now);
            req.setStatus("UNDER_VERIFICATION");
            String dept = (reassignCategoryOrDept != null && !reassignCategoryOrDept.isBlank())
                    ? reassignCategoryOrDept.trim()
                    : req.getCategory();
            req.setAssignedDepartmentCode(DepartmentRoutingService.resolveDepartmentCode(dept));
            if (departmentRoutingService != null) {
                CaseAssignment ca = departmentRoutingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                        "PROJECT_OR_REVIEWED_REQUEST", req.getId(), req.getReferenceId(), dept,
                        req.getDistrict(), req.getState(), req.getBlockTaluka(), req.getVillageLocality(),
                        req.getPriorityLevel(), reviewerActor, role
                ));
                req.setAssignedAuthorityRef(ca.getInspector() != null ? ca.getInspector().getActorRef() : "DISTRICT_REVIEWER");
            }
            CitizenDevelopmentRequest saved = requestRepository.save(req);
            recordStatusHistory(saved.getId(), prev, saved.getStatus(), reviewerActor, role,
                    "Accepted & assigned to department " + saved.getAssignedDepartmentCode());
            return saved;
        }

        throw new IllegalArgumentException("Unsupported reviewer decision: " + decision);
    }

    @Transactional
    public CitizenDevelopmentRequest citizenVerifyResolution(
            String referenceId,
            String trackingToken,
            String citizenSessionToken,
            boolean confirmed,
            String remarks) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));

        boolean authorized = false;
        if (citizenSessionToken != null && !citizenSessionToken.isBlank()) {
            Optional<CitizenAccount> acc = citizenAuthService.verifySessionToken(citizenSessionToken);
            if (acc.isPresent() && acc.get().getId().equals(req.getCitizenAccountId())) {
                authorized = true;
            }
        }
        if (!authorized && trackingToken != null && !trackingToken.isBlank()) {
            byte[] submittedHash = sha256(trackingToken.trim());
            byte[] storedHash = req.getTrackingTokenHash() != null
                    ? req.getTrackingTokenHash().getBytes(StandardCharsets.US_ASCII) : new byte[0];
            if (MessageDigest.isEqual(submittedHash, storedHash)) {
                authorized = true;
            }
        }
        if (!authorized) {
            throw new AccessDeniedException("Only the owning citizen (via OTP session or valid tracking token) can verify resolution.");
        }

        String prev = req.getStatus();
        OffsetDateTime now = OffsetDateTime.now();
        req.setCitizenVerifiedAt(now);

        if (confirmed) {
            if (departmentCoordinationService != null) {
                departmentCoordinationService.assertAllDependenciesCompleted(req.getId());
            }
            req.setStatus("CLOSED");
            req.setClosedAt(now);
            req.setCitizenVerificationStatus("CONFIRMED");
            req.setCitizenVerificationRemarks(remarks);
            CitizenDevelopmentRequest saved = requestRepository.save(req);
            recordStatusHistory(saved.getId(), prev, "CLOSED", "CITIZEN_OWNER", "ROLE_CITIZEN",
                    "Citizen confirmed resolution and closed complaint.");
            notificationService.sendNotification(
                    "ROLE_DISTRICT_REVIEWER", saved.getDistrict(), saved.getState(),
                    "Complaint Confirmed & Closed: " + saved.getReferenceId(),
                    "Citizen verified the outcome and closed complaint " + saved.getReferenceId() + ".",
                    "COMPLAINT_CLOSED", "LOW", "closed-" + saved.getReferenceId());
            auditService.recordEvent("CITIZEN_OWNER", "ROLE_CITIZEN", saved.getDistrict(), saved.getState(),
                    "CITIZEN_VERIFY_CLOSED", "CitizenDevelopmentRequest", saved.getReferenceId(),
                    UUID.randomUUID().toString(), "SUCCESS", "CLOSED");
            return saved;
        } else {
            if (escalationLifecycleService != null) {
                String safeRemarks = remarks != null && !remarks.isBlank()
                        ? remarks.trim()
                        : "Resolution rejected by citizen.";
                escalationLifecycleService.disputeAndReopen(
                        req.getReferenceId(), citizenSessionToken, trackingToken, safeRemarks, null, now);
                return requestRepository.findByReferenceId(req.getReferenceId()).orElse(req);
            }
            req.setStatus("REOPENED");
            req.setReopenedAt(now);
            req.setCitizenVerificationStatus("REOPENED");
            req.setCitizenVerificationRemarks(remarks != null ? remarks : "Resolution rejected by citizen.");
            CitizenDevelopmentRequest saved = requestRepository.save(req);
            recordStatusHistory(saved.getId(), prev, "REOPENED", "CITIZEN_OWNER", "ROLE_CITIZEN",
                    "Citizen rejected resolution and reopened case: " + saved.getCitizenVerificationRemarks());
            notificationService.sendNotification(
                    "ROLE_DISTRICT_REVIEWER", saved.getDistrict(), saved.getState(),
                    "Complaint Reopened by Citizen: " + saved.getReferenceId(),
                    "Citizen rejected resolution for " + saved.getReferenceId() + ": " + saved.getCitizenVerificationRemarks(),
                    "CITIZEN_REJECTED_RESOLUTION", "HIGH",
                    "reopen-" + saved.getReferenceId() + "-" + System.currentTimeMillis());
            auditService.recordEvent("CITIZEN_OWNER", "ROLE_CITIZEN", saved.getDistrict(), saved.getState(),
                    "CITIZEN_REJECT_REOPENED", "CitizenDevelopmentRequest", saved.getReferenceId(),
                    UUID.randomUUID().toString(), "SUCCESS", saved.getCitizenVerificationRemarks());
            return saved;
        }
    }

    @Transactional
    public int runSlaEscalationCheck() {
        OffsetDateTime now = OffsetDateTime.now();
        Set<String> excluded = Set.of("CLOSED", "REJECTED", "AWAITING_CITIZEN_CONFIRMATION",
                "HUMAN_INTERVENTION_REQUIRED", "INVALID_SPAM", "INVALID_TEST", "INVALID_GIBBERISH");
        int escalatedCount = 0;

        // 1. Approaching deadline within 24 hours
        List<CitizenDevelopmentRequest> approaching = requestRepository
                .findByResponseDeadlineAtBetweenAndStatusNotIn(now, now.plusHours(24), excluded);
        for (CitizenDevelopmentRequest req : approaching) {
            String warningKey = "sla-warn-24h-" + req.getReferenceId();
            if (!escalationRepository.existsByIdempotencyKey(warningKey)) {
                ComplaintEscalation warning = new ComplaintEscalation();
                warning.setRequestId(req.getId());
                warning.setEscalationLevel("DEADLINE_WARNING");
                warning.setEscalatedFromRole(req.getAssignedDepartmentCode() != null
                        ? req.getAssignedDepartmentCode() : "DEPARTMENT");
                warning.setEscalatedToRole("ROLE_DISTRICT_REVIEWER");
                warning.setDistrict(req.getDistrict());
                warning.setState(req.getState());
                warning.setReason("Category response deadline is within 24 hours.");
                warning.setIdempotencyKey(warningKey);
                escalationRepository.save(warning);
                notificationService.sendNotification(
                        "ROLE_DISTRICT_REVIEWER", req.getDistrict(), req.getState(),
                        "Response Deadline Approaching: " + req.getReferenceId(),
                        warning.getReason(), "RESPONSE_DEADLINE_APPROACHING", req.getPriorityLevel(), warningKey);
                auditService.recordEvent("sla-scheduler", "SYSTEM_SCHEDULER", req.getDistrict(), req.getState(),
                        "SLA_DEADLINE_WARNING", "CitizenDevelopmentRequest", req.getReferenceId(),
                        warningKey, "WARNING", warning.getReason());
            }
        }

        // 2. Overdue complaints: District Reviewer first, then State Risk Analyst (never Ministry Admin automatically)
        List<CitizenDevelopmentRequest> overdue = requestRepository
                .findByResponseDeadlineAtBeforeAndStatusNotIn(now, excluded);
        for (CitizenDevelopmentRequest req : overdue) {
            long overdueHours = Math.max(1, Duration.between(req.getResponseDeadlineAt(), now).toHours());
            String distKey = "sla-dist-overdue-" + req.getReferenceId();
            if (!escalationRepository.existsByIdempotencyKey(distKey)) {
                ComplaintEscalation esc = new ComplaintEscalation();
                esc.setRequestId(req.getId());
                esc.setEscalationLevel("DISTRICT_OVERDUE");
                esc.setEscalatedFromRole(req.getAssignedDepartmentCode() != null ? req.getAssignedDepartmentCode() : "DEPARTMENT");
                esc.setEscalatedToRole("ROLE_DISTRICT_REVIEWER");
                esc.setDistrict(req.getDistrict());
                esc.setState(req.getState());
                esc.setReason("Category response SLA breached (" + overdueHours + "h overdue).");
                esc.setIdempotencyKey(distKey);
                escalationRepository.save(esc);
                escalatedCount++;

                notificationService.sendNotification(
                        "ROLE_DISTRICT_REVIEWER", req.getDistrict(), req.getState(),
                        "Overdue Complaint Escalated: " + req.getReferenceId(),
                        esc.getReason(), "COMPLAINT_OVERDUE", "HIGH", distKey);
                auditService.recordEvent("sla-scheduler", "SYSTEM_SCHEDULER", req.getDistrict(), req.getState(),
                        "SLA_ESCALATE_DISTRICT", "CitizenDevelopmentRequest", req.getReferenceId(),
                        distKey, "ESCALATED", esc.getReason());
            } else if (overdueHours >= 48) {
                String stateKey = "sla-state-overdue-" + req.getReferenceId();
                if (!escalationRepository.existsByIdempotencyKey(stateKey)) {
                    ComplaintEscalation esc = new ComplaintEscalation();
                    esc.setRequestId(req.getId());
                    esc.setEscalationLevel("STATE_ESCALATION");
                    esc.setEscalatedFromRole("ROLE_DISTRICT_REVIEWER");
                    esc.setEscalatedToRole("ROLE_RISK_ANALYST");
                    esc.setDistrict(req.getDistrict());
                    esc.setState(req.getState());
                    esc.setReason("Unresolved category-SLA breach escalated to State Risk Analyst (" + overdueHours + "h overdue).");
                    esc.setIdempotencyKey(stateKey);
                    escalationRepository.save(esc);
                    escalatedCount++;

                    notificationService.sendNotification(
                            "ROLE_RISK_ANALYST", req.getDistrict(), req.getState(),
                            "State Escalation (Overdue District Case): " + req.getReferenceId(),
                            esc.getReason(), "COMPLAINT_OVERDUE_STATE", "CRITICAL", stateKey);
                    auditService.recordEvent("sla-scheduler", "SYSTEM_SCHEDULER", req.getDistrict(), req.getState(),
                            "SLA_ESCALATE_STATE", "CitizenDevelopmentRequest", req.getReferenceId(),
                            stateKey, "ESCALATED", esc.getReason());
                }
            }
        }
        return escalatedCount;
    }

    public SlaStatusDto toSlaStatus(CitizenDevelopmentRequest req) {
        OffsetDateTime now = OffsetDateTime.now();
        OffsetDateTime deadline = req.getResponseDeadlineAt() != null
                ? req.getResponseDeadlineAt()
                : (req.getCreatedAt() != null ? req.getCreatedAt().plusDays(7) : now.plusDays(7));
        long diffHours = Duration.between(now, deadline).toHours();
        boolean isDone = "CLOSED".equalsIgnoreCase(req.getStatus()) || "AWAITING_CITIZEN_CONFIRMATION".equalsIgnoreCase(req.getStatus());
        long remaining = isDone ? 0 : Math.max(0, diffHours);
        long overdue = (!isDone && diffHours < 0) ? Math.abs(diffHours) : 0;
        return new SlaStatusDto(
                req.getReferenceId(),
                req.getStatus(),
                req.getPriorityLevel(),
                req.isConfidential(),
                req.getCreatedAt(),
                req.getAcknowledgedAt(),
                deadline,
                req.getGovernmentResponseAt(),
                req.getInspectorVerifiedAt(),
                req.getDistrictApprovedAt(),
                req.getCitizenVerifiedAt(),
                req.getClosedAt(),
                req.getReopenedAt(),
                remaining,
                overdue,
                overdue > 0,
                req.getAssignedDepartmentCode(),
                req.getAssignedAuthorityRef(),
                req.getCitizenVerificationStatus(),
                req.getGovernmentResponseText()
        );
    }

    private void notifyCitizenAndLinked(CitizenDevelopmentRequest req, String title, String message, String eventType) {
        if (req.getCitizenAccountId() != null) {
            notificationService.sendNotification(
                    "CITIZEN:" + req.getCitizenAccountId(), req.getDistrict(), req.getState(),
                    title, message, eventType, req.getPriorityLevel(),
                    eventType.toLowerCase(Locale.ROOT) + "-" + req.getReferenceId() + "-" + System.currentTimeMillis());
        }
        if (req.getDuplicateGroupId() != null) {
            List<CitizenDevelopmentRequest> linked = requestRepository.findByDuplicateGroupId(req.getDuplicateGroupId());
            for (CitizenDevelopmentRequest member : linked) {
                if (member.getCitizenAccountId() != null && !member.getId().equals(req.getId())) {
                    notificationService.sendNotification(
                            "CITIZEN:" + member.getCitizenAccountId(), member.getDistrict(), member.getState(),
                            "Linked Issue Update (" + member.getReferenceId() + ")",
                            "Public-safe update on related issue: " + message,
                            eventType, member.getPriorityLevel(),
                            "linked-" + member.getReferenceId() + "-" + System.currentTimeMillis());
                }
            }
        }
    }

    private void recordStatusHistory(UUID requestId, String prev, String next, String actor, String role, String reason) {
        RequestStatusHistory h = new RequestStatusHistory();
        h.setRequestId(requestId);
        h.setPreviousStatus(prev);
        h.setNewStatus(next);
        h.setChangedByActor(actor);
        h.setChangedByRole(role);
        h.setReason(reason);
        historyRepository.save(h);
    }

    private byte[] sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8))).getBytes(StandardCharsets.US_ASCII);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable.", e);
        }
    }

    private static Set<String> tokenize(String s) {
        if (s == null) return Set.of();
        String[] parts = s.toLowerCase(Locale.ROOT).split("[^a-z0-9\\u0900-\\u097F]+");
        Set<String> out = new HashSet<>();
        for (String p : parts) {
            if (p.length() >= 3) out.add(p);
        }
        return out;
    }

    private static double jaccard(Set<String> a, Set<String> b) {
        if (a.isEmpty() || b.isEmpty()) return 0.0;
        Set<String> inter = new HashSet<>(a);
        inter.retainAll(b);
        Set<String> union = new HashSet<>(a);
        union.addAll(b);
        return (double) inter.size() / union.size();
    }
}
