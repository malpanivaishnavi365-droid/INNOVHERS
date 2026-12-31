package com.nirikshan.citizen.service;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.auth.CitizenAuthService;
import com.nirikshan.citizen.entity.CitizenAccount;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.GrievanceEscalationEvent;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.GrievanceEscalationEventRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.security.ProjectSecurityService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Extension 07: Reopening & Missed-Deadline Escalation Hierarchy.
 *
 * Hierarchy (strictly one level per trigger, never skips):
 *   DUTY_OFFICER (0) -> SUPERVISOR (1) -> SENIOR_OFFICER (2) -> HUMAN_INTERVENTION_REQUIRED (3)
 *
 * Guarantees:
 *   - Citizen dispute reopens the SAME grievance ID & referenceId.
 *   - Preserves createdAt (original age), original evidence/attachments, and all previous deadlines.
 *   - Idempotent under repeated/concurrent triggers via unique idempotency_key.
 *   - Senior Officer missed deadline flags HUMAN_INTERVENTION_REQUIRED (no 4th officer tier).
 */
@Service
public class EscalationLifecycleService {

    public static final String TIER_DUTY_OFFICER = "DUTY_OFFICER";
    public static final String TIER_SUPERVISOR = "SUPERVISOR";
    public static final String TIER_SENIOR_OFFICER = "SENIOR_OFFICER";
    public static final String TIER_HUMAN_INTERVENTION = "HUMAN_INTERVENTION_REQUIRED";

    private static final Set<String> ELIGIBLE_DISPUTE_STATUSES = Set.of(
            "CLOSED", "AWAITING_CITIZEN_CONFIRMATION", "RESOLVED", "COMPLETED",
            "FIELD_VERIFICATION_COMPLETED"
    );

    private static final Set<String> EXCLUDED_SLA_STATUSES = Set.of(
            "CLOSED", "REJECTED", "AWAITING_CITIZEN_CONFIRMATION",
            "HUMAN_INTERVENTION_REQUIRED", "INVALID_SPAM", "INVALID_TEST", "INVALID_GIBBERISH"
    );

    public record EscalationEventDto(
            UUID id,
            UUID requestId,
            String referenceId,
            String previousOwner,
            String newOwner,
            String previousLevel,
            String newLevel,
            String triggerType,
            String triggerReason,
            OffsetDateTime previousDeadline,
            OffsetDateTime newDeadline,
            OffsetDateTime triggeredAt,
            String actor,
            String notificationStatus,
            String humanReviewStatus
    ) {}

    public record EscalationTimelineDto(
            UUID requestId,
            String referenceId,
            String status,
            OffsetDateTime createdAt,
            OffsetDateTime reopenedAt,
            String currentEscalationTier,
            int escalationLevel,
            String currentOwnerRef,
            String currentOwnerRole,
            OffsetDateTime currentDeadline,
            boolean humanInterventionRequired,
            String humanInterventionReason,
            List<EscalationEventDto> events
    ) {}

    private final CitizenDevelopmentRequestRepository requestRepository;
    private final GrievanceEscalationEventRepository eventRepository;
    private final RequestStatusHistoryRepository historyRepository;
    private final NotificationService notificationService;
    private final AuditService auditService;
    private final CitizenAuthService citizenAuthService;

    @Autowired(required = false)
    private com.nirikshan.security.adversarial.AdversarialInputGuard adversarialInputGuard;

    public EscalationLifecycleService(
            CitizenDevelopmentRequestRepository requestRepository,
            GrievanceEscalationEventRepository eventRepository,
            RequestStatusHistoryRepository historyRepository,
            NotificationService notificationService,
            AuditService auditService,
            CitizenAuthService citizenAuthService) {
        this.requestRepository = requestRepository;
        this.eventRepository = eventRepository;
        this.historyRepository = historyRepository;
        this.notificationService = notificationService;
        this.auditService = auditService;
        this.citizenAuthService = citizenAuthService;
    }

    @Transactional
    public EscalationTimelineDto disputeAndReopen(
            String referenceId,
            String citizenSessionToken,
            String trackingToken,
            String disputeReason,
            String idempotencyKey,
            OffsetDateTime effectiveNow) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));

        verifyCitizenOwnership(req, citizenSessionToken, trackingToken);

        if (disputeReason == null || disputeReason.isBlank()) {
            throw new IllegalArgumentException("Dispute reason is required.");
        }
        String safeReason = disputeReason.trim();
        if (adversarialInputGuard != null) {
            var guard = adversarialInputGuard.inspect(safeReason, "CITIZEN_DISPUTE");
            if ("BLOCKED".equals(guard.outcome())) {
                throw new IllegalArgumentException("Dispute text contains disallowed instructions.");
            }
            if (!"SAFE".equals(guard.outcome()) && guard.hasLegitimateComplaint()) {
                safeReason = guard.sanitizedText();
            }
        }

        String resolvedIdemKey = (idempotencyKey != null && !idempotencyKey.isBlank())
                ? "dispute-" + req.getReferenceId() + "-" + idempotencyKey.trim()
                : "dispute-" + req.getReferenceId() + "-" + sha256Hex(safeReason).substring(0, 16);

        if (eventRepository.existsByIdempotencyKey(resolvedIdemKey)) {
            return toTimelineDto(req);
        }

        if (TIER_HUMAN_INTERVENTION.equalsIgnoreCase(req.getCurrentEscalationTier())
                || req.isHumanInterventionFlagged()) {
            return toTimelineDto(req);
        }

        String statusUpper = req.getStatus() != null ? req.getStatus().toUpperCase(Locale.ROOT) : "";
        if (!ELIGIBLE_DISPUTE_STATUSES.contains(statusUpper)) {
            throw new IllegalStateException("Grievance is not in a resolved/eligible state for dispute: " + req.getStatus());
        }

        OffsetDateTime now = effectiveNow != null ? effectiveNow : OffsetDateTime.now();
        String prevStatus = req.getStatus();
        String maskedReason = com.nirikshan.security.adversarial.AdversarialInputGuard.maskPii(safeReason);
        req.setStatus("REOPENED");
        req.setReopenedAt(now);
        req.setCitizenVerificationStatus("DISPUTED_REOPENED");
        req.setCitizenVerificationRemarks(safeReason);
        // Preserve original createdAt, referenceId, id, and all existing evidence!

        boolean escalated = applySingleLevelEscalation(
                req,
                "CITIZEN_DISPUTE",
                "Citizen disputed resolution: " + maskedReason,
                "CITIZEN_OWNER",
                now,
                resolvedIdemKey
        );

        if (escalated) {
            appendHistory(req.getId(), prevStatus, req.getStatus(), "CITIZEN_OWNER", "ROLE_CITIZEN",
                    "Citizen disputed resolution on same grievance " + req.getReferenceId() + ": " + maskedReason);
        }

        return toTimelineDto(req);
    }

    @Transactional
    public int processMissedDeadlines(OffsetDateTime asOf, ProjectSecurityService.UserGeographicScope scope) {
        OffsetDateTime now = asOf != null ? asOf : OffsetDateTime.now();
        List<CitizenDevelopmentRequest> candidates = requestRepository.findAll().stream()
                .filter(r -> withinScope(r.getState(), r.getDistrict(), scope))
                .filter(r -> r.getStatus() == null || !EXCLUDED_SLA_STATUSES.contains(r.getStatus().toUpperCase(Locale.ROOT)))
                .filter(r -> !TIER_HUMAN_INTERVENTION.equalsIgnoreCase(r.getCurrentEscalationTier()))
                .filter(r -> {
                    OffsetDateTime dl = effectiveDeadline(r);
                    return dl != null && dl.isBefore(now);
                })
                .toList();

        int count = 0;
        for (CitizenDevelopmentRequest req : candidates) {
            String fromTier = normalizeTier(req.getCurrentEscalationTier());
            OffsetDateTime dl = effectiveDeadline(req);
            String idemKey = "sla-miss-" + req.getReferenceId() + "-" + fromTier + "-" + dl.toEpochSecond();
            if (eventRepository.existsByIdempotencyKey(idemKey)) {
                continue;
            }
            String prevStatus = req.getStatus();
            boolean escalated = applySingleLevelEscalation(
                    req,
                    "SLA_BREACH",
                    "Missed " + fromTier + " SLA deadline (" + dl + ") checked at " + now,
                    "sla-escalation-scheduler",
                    now,
                    idemKey
            );
            if (escalated) {
                appendHistory(req.getId(), prevStatus, req.getStatus(), "sla-escalation-scheduler", "SYSTEM_SCHEDULER",
                        "Missed " + fromTier + " deadline; escalated to " + req.getCurrentEscalationTier() + ".");
                count++;
            }
        }
        return count;
    }

    @Transactional(readOnly = true)
    public EscalationTimelineDto getTimelineForCitizen(String referenceId, String citizenSessionToken, String trackingToken) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));
        verifyCitizenOwnership(req, citizenSessionToken, trackingToken);
        return toTimelineDto(req);
    }

    @Transactional(readOnly = true)
    public EscalationTimelineDto getTimelineForOfficer(String referenceId, ProjectSecurityService.UserGeographicScope scope) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));
        enforceJurisdiction(req, scope);
        return toTimelineDto(req);
    }

    @Transactional(readOnly = true)
    public List<EscalationTimelineDto> listHumanInterventionCases(ProjectSecurityService.UserGeographicScope scope) {
        return requestRepository.findAll().stream()
                .filter(r -> withinScope(r.getState(), r.getDistrict(), scope))
                .filter(r -> r.isHumanInterventionFlagged()
                        || TIER_HUMAN_INTERVENTION.equalsIgnoreCase(r.getCurrentEscalationTier()))
                .sorted(Comparator.comparing(CitizenDevelopmentRequest::getUpdatedAt).reversed())
                .map(this::toTimelineDto)
                .toList();
    }

    /**
     * Reproducible in-memory simulated-clock demonstration (SYNTHETIC_DEMO_DATA).
     * Never modifies the system clock or writes to production grievance tables.
     */
    public Map<String, Object> runSimulatedClockDemo() {
        String ref = "GRV-SIM-2026-001";
        OffsetDateTime t0Created = OffsetDateTime.of(2026, 12, 1, 9, 0, 0, 0, ZoneOffset.UTC);
        OffsetDateTime dutyDeadline = t0Created.plusDays(3);
        OffsetDateTime t1Dispute = OffsetDateTime.of(2026, 12, 3, 10, 0, 0, 0, ZoneOffset.UTC);
        OffsetDateTime supDeadline = t1Dispute.plusHours(48);
        OffsetDateTime t2SupMissed = supDeadline.plusHours(2);
        OffsetDateTime seniorDeadline = t2SupMissed.plusHours(24);
        OffsetDateTime t3SeniorMissed = seniorDeadline.plusHours(2);

        List<Map<String, Object>> timeline = List.of(
                Map.of(
                        "step", 1,
                        "simulatedClock", t0Created.toString(),
                        "event", "CREATED_AND_ASSIGNED_TO_DUTY_OFFICER",
                        "grievanceId", ref,
                        "owner", "duty-officer-nanded-water",
                        "level", TIER_DUTY_OFFICER,
                        "deadline", dutyDeadline.toString(),
                        "evidencePreserved", List.of("SYNTHETIC_BEFORE_PHOTO.png")
                ),
                Map.of(
                        "step", 2,
                        "simulatedClock", t1Dispute.minusHours(4).toString(),
                        "event", "DUTY_OFFICER_MARKED_RESOLVED",
                        "grievanceId", ref,
                        "status", "AWAITING_CITIZEN_CONFIRMATION"
                ),
                Map.ofEntries(
                        Map.entry("step", 3),
                        Map.entry("simulatedClock", t1Dispute.toString()),
                        Map.entry("event", "CITIZEN_DISPUTE_REOPENED_AND_ESCALATED"),
                        Map.entry("grievanceId", ref),
                        Map.entry("triggerType", "CITIZEN_DISPUTE"),
                        Map.entry("previousOwner", "duty-officer-nanded-water"),
                        Map.entry("newOwner", "supervisor-nanded-reviewer"),
                        Map.entry("previousLevel", TIER_DUTY_OFFICER),
                        Map.entry("newLevel", TIER_SUPERVISOR),
                        Map.entry("previousDeadline", dutyDeadline.toString()),
                        Map.entry("newDeadline", supDeadline.toString()),
                        Map.entry("notificationStatus", "DISPATCHED_TO_SUPERVISOR")
                ),
                Map.ofEntries(
                        Map.entry("step", 4),
                        Map.entry("simulatedClock", t2SupMissed.toString()),
                        Map.entry("event", "SUPERVISOR_SLA_MISSED_ESCALATED"),
                        Map.entry("grievanceId", ref),
                        Map.entry("triggerType", "SLA_BREACH"),
                        Map.entry("previousOwner", "supervisor-nanded-reviewer"),
                        Map.entry("newOwner", "senior-officer-state-analyst"),
                        Map.entry("previousLevel", TIER_SUPERVISOR),
                        Map.entry("newLevel", TIER_SENIOR_OFFICER),
                        Map.entry("previousDeadline", supDeadline.toString()),
                        Map.entry("newDeadline", seniorDeadline.toString()),
                        Map.entry("notificationStatus", "DISPATCHED_TO_SENIOR_OFFICER")
                ),
                Map.ofEntries(
                        Map.entry("step", 5),
                        Map.entry("simulatedClock", t3SeniorMissed.toString()),
                        Map.entry("event", "SENIOR_OFFICER_SLA_MISSED_HUMAN_INTERVENTION"),
                        Map.entry("grievanceId", ref),
                        Map.entry("triggerType", "SLA_BREACH"),
                        Map.entry("previousOwner", "senior-officer-state-analyst"),
                        Map.entry("newOwner", "HUMAN_INTERVENTION_AUTHORITY"),
                        Map.entry("previousLevel", TIER_SENIOR_OFFICER),
                        Map.entry("newLevel", TIER_HUMAN_INTERVENTION),
                        Map.entry("previousDeadline", seniorDeadline.toString()),
                        Map.entry("humanReviewStatus", "HUMAN_INTERVENTION_REQUIRED"),
                        Map.entry("notificationStatus", "DISPATCHED_TO_ADMIN_AND_REVIEWER")
                )
        );

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dataOrigin", "SYNTHETIC_DEMO_DATA");
        out.put("persistedToProduction", false);
        out.put("grievanceId", ref);
        out.put("originalCreatedAt", t0Created.toString());
        out.put("finalStatus", TIER_HUMAN_INTERVENTION);
        out.put("timeline", timeline);
        return out;
    }

    // --- Internal single-step escalation helper ---

    private boolean applySingleLevelEscalation(
            CitizenDevelopmentRequest req,
            String triggerType,
            String triggerReason,
            String actor,
            OffsetDateTime now,
            String idempotencyKey) {
        String prevTier = normalizeTier(req.getCurrentEscalationTier());
        if (TIER_HUMAN_INTERVENTION.equals(prevTier)) {
            return false;
        }
        String prevOwner = req.getEscalationOwnerRef() != null
                ? req.getEscalationOwnerRef()
                : (req.getAssignedAuthorityRef() != null ? req.getAssignedAuthorityRef() : "duty-officer-" + safeSlug(req.getDistrict()));
        OffsetDateTime prevDeadline = effectiveDeadline(req);

        String nextTier;
        String nextRole;
        String nextOwner;
        OffsetDateTime nextDeadline;
        String humanReviewStatus = "NOT_REQUIRED";

        if (TIER_DUTY_OFFICER.equals(prevTier)) {
            nextTier = TIER_SUPERVISOR;
            nextRole = "ROLE_DISTRICT_REVIEWER";
            nextOwner = "supervisor-" + safeSlug(req.getDistrict());
            nextDeadline = now.plusHours(48);
            req.setEscalationLevel(1);
            req.setEscalationTimerStartedAt(now);
            req.setEscalationDeadlineAt(nextDeadline);
            req.setResponseDeadlineAt(nextDeadline);
        } else if (TIER_SUPERVISOR.equals(prevTier)) {
            nextTier = TIER_SENIOR_OFFICER;
            nextRole = "ROLE_RISK_ANALYST";
            nextOwner = "senior-officer-" + safeSlug(req.getState());
            nextDeadline = now.plusHours(24);
            req.setEscalationLevel(2);
            req.setEscalationTimerStartedAt(now);
            req.setEscalationDeadlineAt(nextDeadline);
            req.setResponseDeadlineAt(nextDeadline);
        } else if (TIER_SENIOR_OFFICER.equals(prevTier)) {
            // SENIOR_OFFICER missed deadline -> HUMAN_INTERVENTION_REQUIRED (never a 4th tier, never auto-closed)
            nextTier = TIER_HUMAN_INTERVENTION;
            nextRole = "ROLE_NIRIKSHAN_ADMIN";
            nextOwner = "human-intervention-authority-" + safeSlug(req.getState());
            nextDeadline = null;
            humanReviewStatus = "HUMAN_INTERVENTION_REQUIRED";
            req.setEscalationLevel(3);
            req.setStatus(TIER_HUMAN_INTERVENTION);
            req.setHumanInterventionFlagged(true);
            req.setHumanInterventionReason("Senior Officer deadline missed or disputed at highest tier: " + triggerReason);
        } else {
            return false;
        }

        GrievanceEscalationEvent ev = new GrievanceEscalationEvent();
        ev.setRequestId(req.getId());
        ev.setReferenceId(req.getReferenceId());
        ev.setPreviousOwner(prevOwner);
        ev.setNewOwner(nextOwner);
        ev.setPreviousLevel(prevTier);
        ev.setNewLevel(nextTier);
        ev.setTriggerType(triggerType);
        ev.setTriggerReason(triggerReason);
        ev.setPreviousDeadline(prevDeadline);
        ev.setNewDeadline(nextDeadline);
        ev.setTriggeredAt(now);
        ev.setActor(actor);
        ev.setNotificationStatus("DISPATCHED");
        ev.setHumanReviewStatus(humanReviewStatus);
        ev.setIdempotencyKey(idempotencyKey);
        try {
            eventRepository.saveAndFlush(ev);
        } catch (DataIntegrityViolationException dup) {
            return false;
        }

        req.setCurrentEscalationTier(nextTier);
        req.setEscalationOwnerRef(nextOwner);
        req.setEscalationOwnerRole(nextRole);
        req.setAssignedAuthorityRef(nextOwner);
        requestRepository.saveAndFlush(req);

        notificationService.sendNotification(
                nextRole,
                req.getDistrict(),
                req.getState(),
                "Escalation (" + nextTier + "): " + req.getReferenceId(),
                triggerReason,
                "ESCALATION_" + nextTier,
                TIER_HUMAN_INTERVENTION.equals(nextTier) ? "CRITICAL" : "HIGH",
                "notif-" + idempotencyKey
        );
        if (TIER_HUMAN_INTERVENTION.equals(nextTier)) {
            notificationService.sendNotification(
                    "ROLE_DISTRICT_REVIEWER",
                    req.getDistrict(),
                    req.getState(),
                    "Human Intervention Required: " + req.getReferenceId(),
                    triggerReason,
                    "ESCALATION_" + nextTier,
                    "CRITICAL",
                    "notif-rev-" + idempotencyKey
            );
        }

        auditService.recordEvent(
                actor,
                "CITIZEN_DISPUTE".equals(triggerType) ? "ROLE_CITIZEN" : "SYSTEM_SCHEDULER",
                req.getDistrict(),
                req.getState(),
                "ESCALATION_" + triggerType,
                "CitizenDevelopmentRequest",
                req.getReferenceId(),
                idempotencyKey,
                nextTier,
                triggerReason
        );
        return true;
    }

    private static String normalizeTier(String tier) {
        if (tier == null || tier.isBlank()) return TIER_DUTY_OFFICER;
        return tier.trim().toUpperCase(Locale.ROOT);
    }

    private static OffsetDateTime effectiveDeadline(CitizenDevelopmentRequest req) {
        return req.getEscalationDeadlineAt() != null ? req.getEscalationDeadlineAt() : req.getResponseDeadlineAt();
    }

    private static String safeSlug(String val) {
        if (val == null || val.isBlank()) return "district";
        return val.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-");
    }

    private void verifyCitizenOwnership(CitizenDevelopmentRequest req, String citizenToken, String trackingToken) {
        if (citizenToken != null && !citizenToken.isBlank()) {
            Optional<CitizenAccount> acc = citizenAuthService.verifySessionToken(citizenToken);
            if (acc.isPresent() && req.getCitizenAccountId() != null && req.getCitizenAccountId().equals(acc.get().getId())) {
                return;
            }
        }
        if (trackingToken != null && !trackingToken.isBlank() && req.getTrackingTokenHash() != null) {
            byte[] expected = req.getTrackingTokenHash().getBytes(StandardCharsets.US_ASCII);
            byte[] actual = sha256Hex(trackingToken.trim()).getBytes(StandardCharsets.US_ASCII);
            if (MessageDigest.isEqual(expected, actual)) {
                return;
            }
        }
        throw new AccessDeniedException("Only the owning citizen can dispute or view private escalation timeline.");
    }

    private static boolean withinScope(String state, String district, ProjectSecurityService.UserGeographicScope scope) {
        if (scope == null || scope.isNationwide()) return true;
        if (scope.district() != null && !scope.district().equalsIgnoreCase(district)) return false;
        if (scope.state() != null && !scope.state().equalsIgnoreCase(state)) return false;
        return true;
    }

    private static void enforceJurisdiction(CitizenDevelopmentRequest req, ProjectSecurityService.UserGeographicScope scope) {
        if (!withinScope(req.getState(), req.getDistrict(), scope)) {
            throw new AccessDeniedException("Cross-jurisdiction escalation access is denied.");
        }
    }

    private void appendHistory(UUID requestId, String prev, String next, String actor, String role, String reason) {
        RequestStatusHistory h = new RequestStatusHistory();
        h.setRequestId(requestId);
        h.setPreviousStatus(prev);
        h.setNewStatus(next);
        h.setChangedByActor(actor);
        h.setChangedByRole(role);
        h.setReason(reason);
        historyRepository.save(h);
    }

    private static String sha256Hex(String val) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(val.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private EscalationTimelineDto toTimelineDto(CitizenDevelopmentRequest req) {
        List<EscalationEventDto> events = eventRepository.findByRequestIdOrderByTriggeredAtAsc(req.getId()).stream()
                .map(e -> new EscalationEventDto(
                        e.getId(), e.getRequestId(), e.getReferenceId(),
                        e.getPreviousOwner(), e.getNewOwner(), e.getPreviousLevel(), e.getNewLevel(),
                        e.getTriggerType(), e.getTriggerReason(), e.getPreviousDeadline(), e.getNewDeadline(),
                        e.getTriggeredAt(), e.getActor(), e.getNotificationStatus(), e.getHumanReviewStatus()
                ))
                .toList();
        return new EscalationTimelineDto(
                req.getId(),
                req.getReferenceId(),
                req.getStatus(),
                req.getCreatedAt(),
                req.getReopenedAt(),
                normalizeTier(req.getCurrentEscalationTier()),
                req.getEscalationLevel(),
                req.getEscalationOwnerRef() != null ? req.getEscalationOwnerRef() : req.getAssignedAuthorityRef(),
                req.getEscalationOwnerRole(),
                effectiveDeadline(req),
                req.isHumanInterventionFlagged(),
                req.getHumanInterventionReason(),
                events
        );
    }
}
