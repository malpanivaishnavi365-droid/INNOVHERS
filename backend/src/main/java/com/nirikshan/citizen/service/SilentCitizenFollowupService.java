package com.nirikshan.citizen.service;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.auth.CitizenAuthService;
import com.nirikshan.citizen.entity.CitizenAccount;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.CitizenFollowupRequest;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.CitizenFollowupRequestRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.security.ProjectSecurityService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.util.*;

/**
 * Extension 05: Silent Citizen Follow-Up, Reminder & Human-Attention Escalation Service.
 *
 * Core safety invariants:
 *  - Silence is NEVER agreement, confirmation of repair, or grounds to close a grievance.
 *  - Expired follow-ups transition to CITIZEN_RESPONSE_PENDING while preserving referenceId.
 *  - Urgent / sensitive / expired cases are flagged for human attention under existing RBAC & jurisdiction.
 */
@Service
public class SilentCitizenFollowupService {

    private static final Set<String> URGENT_PRIORITIES = Set.of("HIGH", "CRITICAL", "URGENT");

    public record FollowupDto(
            UUID id,
            UUID requestId,
            String referenceId,
            String requestedByActor,
            String requestedByRole,
            String reason,
            OffsetDateTime requestDate,
            OffsetDateTime reminderDueAt,
            OffsetDateTime responseDeadlineAt,
            OffsetDateTime reminderSentAt,
            int reminderCount,
            String responseStatus,
            String citizenResponseText,
            OffsetDateTime citizenRespondedAt,
            boolean escalatedForAttention,
            String escalationReason,
            OffsetDateTime escalatedAt,
            String complaintStatus,
            String priorityLevel,
            boolean confidential
    ) {}

    public record FollowupMonitorResult(int remindersSent, int markedSilentPending, int urgentEscalated) {}

    private final CitizenDevelopmentRequestRepository requestRepository;
    private final CitizenFollowupRequestRepository followupRepository;
    private final RequestStatusHistoryRepository historyRepository;
    private final NotificationService notificationService;
    private final AuditService auditService;
    private final CitizenAuthService citizenAuthService;

    @Autowired(required = false)
    private com.nirikshan.security.adversarial.AdversarialInputGuard adversarialInputGuard;

    public SilentCitizenFollowupService(
            CitizenDevelopmentRequestRepository requestRepository,
            CitizenFollowupRequestRepository followupRepository,
            RequestStatusHistoryRepository historyRepository,
            NotificationService notificationService,
            AuditService auditService,
            CitizenAuthService citizenAuthService) {
        this.requestRepository = requestRepository;
        this.followupRepository = followupRepository;
        this.historyRepository = historyRepository;
        this.notificationService = notificationService;
        this.auditService = auditService;
        this.citizenAuthService = citizenAuthService;
    }

    @Transactional
    public FollowupDto createFollowupRequest(
            String referenceId,
            ProjectSecurityService.UserGeographicScope scope,
            String actor,
            String actorRole,
            String reason,
            Integer reminderHours,
            Integer deadlineHours) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));
        enforceJurisdiction(req, scope);

        if (reason == null || reason.isBlank()) {
            throw new IllegalArgumentException("Follow-up reason is required.");
        }
        String cleanReason = reason.trim();
        int remH = (reminderHours != null && reminderHours >= 0) ? reminderHours : 24;
        int deadH = (deadlineHours != null && deadlineHours >= 0) ? deadlineHours : 72;
        if (deadH < remH) deadH = remH;

        OffsetDateTime now = OffsetDateTime.now();
        CitizenFollowupRequest f = new CitizenFollowupRequest();
        f.setRequestId(req.getId());
        f.setReferenceId(req.getReferenceId());
        f.setRequestedByActor(actor != null ? actor : "officer");
        f.setRequestedByRole(actorRole != null ? actorRole : "ROLE_DISTRICT_REVIEWER");
        f.setReason(cleanReason);
        f.setRequestDate(now);
        f.setReminderDueAt(now.plusHours(remH));
        f.setResponseDeadlineAt(now.plusHours(deadH));
        f.setResponseStatus("AWAITING_CITIZEN_RESPONSE");
        f = followupRepository.save(f);

        String prev = req.getStatus();
        if (!"CLOSED".equalsIgnoreCase(prev)) {
            req.setStatus("CLARIFICATION_REQUIRED");
            requestRepository.save(req);
        }

        appendHistory(req.getId(), prev, req.getStatus(), f.getRequestedByActor(), f.getRequestedByRole(),
                "Additional citizen information requested: " + cleanReason);

        if (req.getCitizenAccountId() != null) {
            notificationService.sendNotification(
                    "CITIZEN:" + req.getCitizenAccountId(),
                    req.getDistrict(),
                    req.getState(),
                    "Additional Information Needed: " + req.getReferenceId(),
                    cleanReason,
                    "CITIZEN_FOLLOWUP_REQUESTED",
                    req.getPriorityLevel(),
                    "followup-req-" + f.getId()
            );
        } else {
            notificationService.sendNotification(
                    "CITIZEN_PUBLIC:" + req.getReferenceId(),
                    req.getDistrict(),
                    req.getState(),
                    "Additional Information Needed: " + req.getReferenceId(),
                    cleanReason,
                    "CITIZEN_FOLLOWUP_REQUESTED",
                    req.getPriorityLevel(),
                    "followup-req-" + f.getId()
            );
        }

        auditService.recordEvent(
                f.getRequestedByActor(),
                f.getRequestedByRole(),
                req.getDistrict(),
                req.getState(),
                "CITIZEN_FOLLOWUP_REQUESTED",
                "CitizenFollowupRequest",
                req.getReferenceId(),
                "followup-req-" + f.getId(),
                "AWAITING_CITIZEN_RESPONSE",
                cleanReason
        );

        return toDto(f, req);
    }

    @Transactional
    public FollowupMonitorResult runFollowupMonitor() {
        OffsetDateTime now = OffsetDateTime.now();
        int reminders = 0;
        int silentPending = 0;
        int escalated = 0;

        // 1. Send single reminder if reminderDueAt passed and not yet reminded
        List<CitizenFollowupRequest> dueReminders = followupRepository
                .findByResponseStatusInAndReminderCountAndReminderDueAtBefore(
                        List.of("AWAITING_CITIZEN_RESPONSE"), 0, now);
        for (CitizenFollowupRequest f : dueReminders) {
            CitizenDevelopmentRequest req = requestRepository.findById(f.getRequestId()).orElse(null);
            if (req == null || "CLOSED".equalsIgnoreCase(req.getStatus())) continue;

            f.setReminderCount(1);
            f.setReminderSentAt(now);
            f.setResponseStatus("REMINDER_SENT");
            followupRepository.save(f);
            reminders++;

            String remKey = "followup-reminder-" + f.getId();
            if (req.getCitizenAccountId() != null) {
                notificationService.sendNotification(
                        "CITIZEN:" + req.getCitizenAccountId(),
                        req.getDistrict(),
                        req.getState(),
                        "Reminder: Response Needed for " + req.getReferenceId(),
                        "Follow-up requested: " + f.getReason(),
                        "CITIZEN_FOLLOWUP_REMINDER",
                        req.getPriorityLevel(),
                        remKey
                );
            } else {
                notificationService.sendNotification(
                        "CITIZEN_PUBLIC:" + req.getReferenceId(),
                        req.getDistrict(),
                        req.getState(),
                        "Reminder: Response Needed for " + req.getReferenceId(),
                        "Follow-up requested: " + f.getReason(),
                        "CITIZEN_FOLLOWUP_REMINDER",
                        req.getPriorityLevel(),
                        remKey
                );
            }

            appendHistory(req.getId(), req.getStatus(), req.getStatus(), "followup-scheduler", "SYSTEM_SCHEDULER",
                    "Automated reminder dispatched for pending citizen follow-up (" + f.getReferenceId() + ").");
            auditService.recordEvent("followup-scheduler", "SYSTEM_SCHEDULER", req.getDistrict(), req.getState(),
                    "CITIZEN_FOLLOWUP_REMINDER_SENT", "CitizenFollowupRequest", req.getReferenceId(),
                    remKey, "REMINDER_SENT", "Reminder dispatched; duplicate reminders suppressed.");
        }

        // 2. Mark expired deadlines as CITIZEN_RESPONSE_PENDING (NEVER close on silence!)
        List<CitizenFollowupRequest> expired = followupRepository
                .findByResponseStatusInAndResponseDeadlineAtBefore(
                        List.of("AWAITING_CITIZEN_RESPONSE", "REMINDER_SENT"), now);
        for (CitizenFollowupRequest f : expired) {
            CitizenDevelopmentRequest req = requestRepository.findById(f.getRequestId()).orElse(null);
            if (req == null || "CLOSED".equalsIgnoreCase(req.getStatus())) continue;

            f.setResponseStatus("CITIZEN_UNRESPONSIVE");
            String prev = req.getStatus();
            req.setStatus("CITIZEN_RESPONSE_PENDING");
            silentPending++;

            boolean isUrgentOrSensitive = req.isConfidential()
                    || (req.getPriorityLevel() != null && URGENT_PRIORITIES.contains(req.getPriorityLevel().trim().toUpperCase(Locale.ROOT)));
            if (isUrgentOrSensitive || !f.isEscalatedForAttention()) {
                String escReason = isUrgentOrSensitive
                        ? "Urgent/sensitive grievance flagged for human attention after citizen follow-up deadline expired without reply. Silence is not treated as resolution."
                        : "Citizen follow-up deadline expired without reply; case remains open as CITIZEN_RESPONSE_PENDING for human review.";
                f.setEscalatedForAttention(true);
                f.setEscalationReason(escReason);
                f.setEscalatedAt(now);
                req.setHumanInterventionFlagged(true);
                req.setFollowupAttentionRequired(true);
                req.setFollowupAttentionReason(escReason);
                escalated++;

                String escKey = "followup-silent-escalate-" + f.getId();
                notificationService.sendNotification(
                        "ROLE_DISTRICT_REVIEWER",
                        req.getDistrict(),
                        req.getState(),
                        "Silent Citizen Attention Required: " + req.getReferenceId(),
                        escReason,
                        "SILENT_CITIZEN_ATTENTION",
                        isUrgentOrSensitive ? "CRITICAL" : "HIGH",
                        escKey
                );
                auditService.recordEvent("followup-scheduler", "SYSTEM_SCHEDULER", req.getDistrict(), req.getState(),
                        "SILENT_CITIZEN_ESCALATION", "CitizenDevelopmentRequest", req.getReferenceId(),
                        escKey, "CITIZEN_RESPONSE_PENDING", escReason);
            }

            followupRepository.save(f);
            requestRepository.save(req);

            appendHistory(req.getId(), prev, "CITIZEN_RESPONSE_PENDING", "followup-scheduler", "SYSTEM_SCHEDULER",
                    "Citizen did not respond before follow-up deadline. Case marked CITIZEN_RESPONSE_PENDING; original reference preserved and case kept open.");
        }

        return new FollowupMonitorResult(reminders, silentPending, escalated);
    }

    @Transactional
    public FollowupDto submitCitizenReply(
            String referenceId,
            String citizenToken,
            String trackingToken,
            String responseText) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));
        verifyCitizenOwnership(req, citizenToken, trackingToken);

        if (responseText == null || responseText.isBlank()) {
            throw new IllegalArgumentException("Citizen reply text is required.");
        }
        String safeReply = responseText.trim();
        if (adversarialInputGuard != null) {
            var guard = adversarialInputGuard.inspect(safeReply, "CITIZEN_FOLLOWUP_REPLY");
            if ("BLOCKED".equals(guard.outcome())) {
                throw new IllegalArgumentException("Reply contains disallowed instructions.");
            }
            if (!"SAFE".equals(guard.outcome()) && guard.hasLegitimateComplaint()) {
                safeReply = guard.sanitizedText();
            }
        }

        CitizenFollowupRequest f = followupRepository.findFirstByRequestIdOrderByCreatedAtDesc(req.getId())
                .orElseThrow(() -> new IllegalArgumentException("No follow-up request found for: " + referenceId));

        OffsetDateTime now = OffsetDateTime.now();
        f.setCitizenResponseText(safeReply);
        f.setCitizenRespondedAt(now);
        f.setResponseStatus("CITIZEN_RESPONDED");
        f = followupRepository.save(f);

        String prev = req.getStatus();
        if ("CLARIFICATION_REQUIRED".equalsIgnoreCase(prev) || "CITIZEN_RESPONSE_PENDING".equalsIgnoreCase(prev)) {
            req.setStatus("UNDER_VERIFICATION");
        }
        req.setFollowupAttentionRequired(false);
        requestRepository.save(req);

        appendHistory(req.getId(), prev, req.getStatus(), "CITIZEN_PUBLIC", "ROLE_CITIZEN",
                "Citizen replied to follow-up request: " + safeReply);

        notificationService.sendNotification(
                "ROLE_DISTRICT_REVIEWER",
                req.getDistrict(),
                req.getState(),
                "Citizen Replied to Follow-Up: " + req.getReferenceId(),
                "Citizen submitted requested information; ready for continued review.",
                "CITIZEN_FOLLOWUP_REPLIED",
                req.getPriorityLevel(),
                "followup-reply-" + f.getId() + "-" + now.toEpochSecond()
        );

        auditService.recordEvent("CITIZEN_PUBLIC", "ROLE_CITIZEN", req.getDistrict(), req.getState(),
                "CITIZEN_FOLLOWUP_REPLIED", "CitizenFollowupRequest", req.getReferenceId(),
                "followup-reply-" + f.getId(), "CITIZEN_RESPONDED", "Citizen reply attached to original grievance.");

        return toDto(f, req);
    }

    @Transactional(readOnly = true)
    public List<FollowupDto> listForCitizen(String referenceId, String citizenToken, String trackingToken) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));
        verifyCitizenOwnership(req, citizenToken, trackingToken);
        return followupRepository.findByRequestIdOrderByCreatedAtDesc(req.getId())
                .stream().map(f -> toDto(f, req)).toList();
    }

    @Transactional(readOnly = true)
    public List<FollowupDto> listForOfficer(String referenceId, ProjectSecurityService.UserGeographicScope scope) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));
        enforceJurisdiction(req, scope);
        return followupRepository.findByRequestIdOrderByCreatedAtDesc(req.getId())
                .stream().map(f -> toDto(f, req)).toList();
    }

    @Transactional(readOnly = true)
    public List<FollowupDto> listPendingAttention(ProjectSecurityService.UserGeographicScope scope) {
        List<CitizenFollowupRequest> items = followupRepository.findAll().stream()
                .filter(f -> "CITIZEN_UNRESPONSIVE".equalsIgnoreCase(f.getResponseStatus())
                        || "AWAITING_CITIZEN_RESPONSE".equalsIgnoreCase(f.getResponseStatus())
                        || "REMINDER_SENT".equalsIgnoreCase(f.getResponseStatus())
                        || f.isEscalatedForAttention())
                .sorted(Comparator.comparing(CitizenFollowupRequest::getCreatedAt).reversed())
                .toList();
        List<FollowupDto> out = new ArrayList<>();
        for (CitizenFollowupRequest f : items) {
            CitizenDevelopmentRequest req = requestRepository.findById(f.getRequestId()).orElse(null);
            if (req == null) continue;
            if (scope != null && !scope.isNationwide()) {
                if (scope.district() != null && !scope.district().equalsIgnoreCase(req.getDistrict())) continue;
                if (scope.state() != null && !scope.state().equalsIgnoreCase(req.getState())) continue;
            }
            out.add(toDto(f, req));
        }
        return out;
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
            byte[] actual = sha256(trackingToken.trim());
            if (MessageDigest.isEqual(expected, actual)) {
                return;
            }
        }
        throw new AccessDeniedException("Valid citizen authentication or tracking token is required.");
    }

    private static void enforceJurisdiction(CitizenDevelopmentRequest req, ProjectSecurityService.UserGeographicScope scope) {
        if (scope == null || scope.isNationwide()) return;
        if (scope.district() != null && !scope.district().equalsIgnoreCase(req.getDistrict())) {
            throw new AccessDeniedException("Cross-district follow-up access is denied.");
        }
        if (scope.state() != null && !scope.state().equalsIgnoreCase(req.getState())) {
            throw new AccessDeniedException("Cross-state follow-up access is denied.");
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

    private static byte[] sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8))).getBytes(StandardCharsets.US_ASCII);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static FollowupDto toDto(CitizenFollowupRequest f, CitizenDevelopmentRequest req) {
        return new FollowupDto(
                f.getId(),
                f.getRequestId(),
                f.getReferenceId(),
                f.getRequestedByActor(),
                f.getRequestedByRole(),
                f.getReason(),
                f.getRequestDate(),
                f.getReminderDueAt(),
                f.getResponseDeadlineAt(),
                f.getReminderSentAt(),
                f.getReminderCount(),
                f.getResponseStatus(),
                f.getCitizenResponseText(),
                f.getCitizenRespondedAt(),
                f.isEscalatedForAttention(),
                f.getEscalationReason(),
                f.getEscalatedAt(),
                req.getStatus(),
                req.getPriorityLevel(),
                req.isConfidential()
        );
    }
}
