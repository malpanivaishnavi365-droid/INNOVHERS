package com.nirikshan.agentic.service;

import com.nirikshan.agentic.entity.*;
import com.nirikshan.agentic.repository.*;
import com.nirikshan.audit.AuditService;
import com.nirikshan.batch.GrievanceBatchService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.CitizenObservation;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.CitizenObservationRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.DepartmentRoutingService;
import com.nirikshan.routing.GrievanceCategoryRegistry;
import com.nirikshan.routing.GrievanceCategoryRegistryRepository;
import com.nirikshan.routing.coordination.DepartmentCoordinationService;
import com.nirikshan.security.ProjectSecurityService;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.Year;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Shared Agentic Governance Service:
 * Handles Policy Gate persistence, SLA prediction & escalation,
 * Citizen Dispute reopening, and Sanitized Agent Observability.
 */
@Service
public class AgenticGovernanceService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String ALPHANUM = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final Pattern PHONE_RE = Pattern.compile("\\b(?:\\+?\\d[\\d\\s\\-]{7,}\\d)\\b");
    private static final Pattern EMAIL_RE = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");

    public record DisputeCreateDto(
            @NotBlank String targetType, // REQUEST | OBSERVATION
            @NotBlank String targetReferenceId,
            @NotBlank @Size(min = 10, max = 2000) String disputeReason,
            @NotBlank @Size(min = 16, max = 128) String trackingToken
    ) {}

    public record PolicyCheckInput(
            @NotBlank String targetEntityType,
            @NotNull UUID targetEntityId,
            @NotBlank String category,
            @NotBlank String text,
            double confidence,
            double evidenceCompleteness
    ) {}

    public record SlaCheckInput(
            @NotBlank String targetEntityType,
            @NotNull UUID targetEntityId,
            @NotBlank String referenceId,
            String district,
            String state,
            long ageHours,
            long slaDeadlineHours,
            int departmentPendingCount,
            int historicalSampleCount
    ) {}

    public record SanitizedTraceDto(
            String traceId,
            String agentName,
            String actorType,
            double confidence,
            long durationMs,
            String decisionSummary,
            String policyReason,
            String executionResult,
            OffsetDateTime executedAt
    ) {}

    public record ConfirmIntakeDto(
            @NotBlank String traceId,
            boolean citizenConfirmed,
            @NotBlank String title,
            @NotBlank String category,
            @NotBlank String description,
            @NotBlank String district,
            String state,
            String block,
            String village,
            String urgency,
            String detectedLanguage,
            String audioReferenceId,
            String originalTranscript,
            double confidence,
            boolean sensitiveCase,
            boolean humanReviewRequired,
            String policyOutcome,
            String policyReason,
            String citizenName,
            String citizenContact,
            boolean consentGiven,
            String categoryId,
            String subcategory
    ) {}

    public record ConfirmIntakeResult(
            String grievanceReference,
            String trackingToken,
            String status,
            String departmentCode,
            String assignmentStatus,
            boolean humanReviewRequired,
            boolean duplicateSubmission,
            String message
    ) {}

    private final AgentExecutionLogRepository executionLogRepository;
    private final PolicyEvaluationRecordRepository policyRepository;
    private final SlaPredictionRecordRepository slaRepository;
    private final CitizenDisputeRecordRepository disputeRepository;
    private final CitizenDevelopmentRequestRepository requestRepository;
    private final CitizenObservationRepository observationRepository;
    private final RequestStatusHistoryRepository historyRepository;
    private final NotificationService notificationService;
    private final AuditService auditService;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private GrievanceBatchService grievanceBatchService;
    private final DepartmentRoutingService departmentRoutingService;
    private final GrievanceCategoryRegistryRepository categoryRegistryRepository;
    @Autowired(required = false)
    private ProjectRepository projectRepository;
    @Autowired(required = false)
    private RagVectorPersistenceService ragVectorService;
    @Autowired(required = false)
    private SimulatedDepartmentNotificationService simulatedDeptNotificationService;
    @Autowired(required = false)
    private com.nirikshan.policy.service.LivePolicyService livePolicyService;
    @Autowired(required = false)
    private com.nirikshan.security.adversarial.AdversarialInputGuard adversarialInputGuard;
    @Autowired(required = false)
    private com.nirikshan.security.adversarial.SecurityAuditService securityAuditService;

    @Autowired(required = false)
    private DepartmentCoordinationService departmentCoordinationService;

    public record ResolutionConfirmDto(
            @NotBlank @Size(min = 16, max = 128) String trackingToken,
            @Size(max = 1000) String feedbackNote
    ) {}

    public record ResolutionConfirmResult(
            String referenceId,
            String status,
            OffsetDateTime confirmedAt,
            String message
    ) {}

    public AgenticGovernanceService(
            AgentExecutionLogRepository executionLogRepository,
            PolicyEvaluationRecordRepository policyRepository,
            SlaPredictionRecordRepository slaRepository,
            CitizenDisputeRecordRepository disputeRepository,
            CitizenDevelopmentRequestRepository requestRepository,
            CitizenObservationRepository observationRepository,
            RequestStatusHistoryRepository historyRepository,
            NotificationService notificationService,
            AuditService auditService) {
        this(executionLogRepository, policyRepository, slaRepository, disputeRepository,
                requestRepository, observationRepository, historyRepository,
                notificationService, auditService, null, null);
    }

    public AgenticGovernanceService(
            AgentExecutionLogRepository executionLogRepository,
            PolicyEvaluationRecordRepository policyRepository,
            SlaPredictionRecordRepository slaRepository,
            CitizenDisputeRecordRepository disputeRepository,
            CitizenDevelopmentRequestRepository requestRepository,
            CitizenObservationRepository observationRepository,
            RequestStatusHistoryRepository historyRepository,
            NotificationService notificationService,
            AuditService auditService,
            @Autowired(required = false) DepartmentRoutingService departmentRoutingService) {
        this(executionLogRepository, policyRepository, slaRepository, disputeRepository,
                requestRepository, observationRepository, historyRepository,
                notificationService, auditService, departmentRoutingService, null);
    }

    @Autowired
    public AgenticGovernanceService(
            AgentExecutionLogRepository executionLogRepository,
            PolicyEvaluationRecordRepository policyRepository,
            SlaPredictionRecordRepository slaRepository,
            CitizenDisputeRecordRepository disputeRepository,
            CitizenDevelopmentRequestRepository requestRepository,
            CitizenObservationRepository observationRepository,
            RequestStatusHistoryRepository historyRepository,
            NotificationService notificationService,
            AuditService auditService,
            DepartmentRoutingService departmentRoutingService,
            GrievanceCategoryRegistryRepository categoryRegistryRepository) {
        this.executionLogRepository = executionLogRepository;
        this.policyRepository = policyRepository;
        this.slaRepository = slaRepository;
        this.disputeRepository = disputeRepository;
        this.requestRepository = requestRepository;
        this.observationRepository = observationRepository;
        this.historyRepository = historyRepository;
        this.notificationService = notificationService;
        this.auditService = auditService;
        this.departmentRoutingService = departmentRoutingService;
        this.categoryRegistryRepository = categoryRegistryRepository;
    }

    @Transactional
    public CitizenDisputeRecord submitDisputeAndReopen(DisputeCreateDto dto) {
        String targetType = dto.targetType().trim().toUpperCase();
        String refId = dto.targetReferenceId().trim();
        String district = null;
        String state = "Uttar Pradesh";

        if ("REQUEST".equals(targetType)) {
            CitizenDevelopmentRequest req = requestRepository.findByReferenceId(refId)
                    .orElseThrow(() -> new IllegalArgumentException("Request reference or tracking token is invalid."));
            if (!MessageDigest.isEqual(
                    sha256(dto.trackingToken().trim()).getBytes(StandardCharsets.US_ASCII),
                    req.getTrackingTokenHash().getBytes(StandardCharsets.US_ASCII))) {
                throw new AccessDeniedException("Request reference or tracking token is invalid.");
            }
            if (!Set.of("CLOSED", "NOT_ELIGIBLE").contains(req.getStatus())) {
                throw new IllegalStateException("This request is not currently eligible for reopening.");
            }
            if (disputeRepository.existsByTargetTypeAndTargetReferenceIdAndStatus(targetType, refId, "OPEN_REOPENED")) {
                throw new IllegalStateException("An open dispute already exists for this request.");
            }
            String prev = req.getStatus();
            req.setStatus("UNDER_VERIFICATION");
            requestRepository.save(req);
            district = req.getDistrict();
            state = req.getState();

            RequestStatusHistory h = new RequestStatusHistory();
            h.setRequestId(req.getId());
            h.setPreviousStatus(prev);
            h.setNewStatus("UNDER_VERIFICATION");
            h.setChangedByActor("CITIZEN_PUBLIC");
            h.setChangedByRole("ROLE_GUEST");
            h.setReason("Reopened via Citizen Dispute: " + sanitizeText(dto.disputeReason()));
            historyRepository.save(h);
        } else if ("OBSERVATION".equals(targetType)) {
            CitizenObservation observation = observationRepository.findByReferenceId(refId)
                    .orElseThrow(() -> new IllegalArgumentException("Observation reference or tracking token is invalid."));
            String storedHash = observation.getTrackingTokenHash();
            if (storedHash == null || !MessageDigest.isEqual(
                    sha256(dto.trackingToken().trim()).getBytes(StandardCharsets.US_ASCII),
                    storedHash.getBytes(StandardCharsets.US_ASCII))) {
                throw new AccessDeniedException("Observation reference or tracking token is invalid.");
            }
            if (!Set.of("CLOSED", "RESOLVED").contains(observation.getStatus().toUpperCase(Locale.ROOT))) {
                throw new IllegalStateException("This observation is not currently eligible for reopening.");
            }
            if (projectRepository == null) {
                throw new IllegalStateException("Observation dispute jurisdiction lookup is unavailable.");
            }
            com.nirikshan.entity.Project project = projectRepository.findById(observation.getProjectId())
                    .orElseThrow(() -> new IllegalStateException("Observation project could not be resolved."));
            observation.setStatus("ROUTED_TO_REVIEWER");
            observation.setModerationStatus("PENDING_MODERATION");
            observationRepository.save(observation);
            district = project.getDistrict();
            state = project.getState();
        } else {
            throw new IllegalArgumentException("Unsupported dispute targetType: " + targetType);
        }

        CitizenDisputeRecord dispute = new CitizenDisputeRecord();
        dispute.setDisputeReferenceId("DSP-" + Year.now().getValue() + "-" + randomCode(8));
        dispute.setTargetType(targetType);
        dispute.setTargetReferenceId(refId);
        dispute.setDisputeReason(dto.disputeReason().trim());
        dispute.setStatus("OPEN_REOPENED");
        dispute.setRoutedToDistrict(district);
        CitizenDisputeRecord saved = disputeRepository.save(dispute);

        notificationService.sendNotification(
                "DISTRICT_REVIEWER", district, state,
                "Citizen Dispute Reopened: " + refId,
                "Case reopened for authorized human review (" + saved.getDisputeReferenceId() + ").",
                "DISPUTE_REOPENED", "HIGH",
                "dispute-" + saved.getDisputeReferenceId()
        );

        auditService.recordEvent("CITIZEN_PUBLIC", "ROLE_GUEST", district, state,
                "CITIZEN_DISPUTE_REOPEN", "CitizenDisputeRecord", saved.getDisputeReferenceId(),
                UUID.randomUUID().toString(), "SUCCESS", "REOPENED");

        recordExecution("trace-" + UUID.randomUUID().toString().substring(0, 8),
                "ActionAgent", "AI_SYSTEM", "nirikshan-action-agent", 1.0, 4L,
                targetType, refId, "Reopened case upon citizen dispute", "Citizen dispute policy applied",
                "REOPEN_CASE", "SUCCESS");

        if (simulatedDeptNotificationService != null && "REQUEST".equals(targetType)) {
            requestRepository.findByReferenceId(refId).ifPresent(r -> {
                if (r.getAssignedDepartmentCode() != null && !r.getAssignedDepartmentCode().isBlank()) {
                    simulatedDeptNotificationService.dispatchSimulatedNotification(
                            refId,
                            r.getAssignedDepartmentCode(),
                            "DISPUTE_REOPENED",
                            "Citizen dispute " + saved.getDisputeReferenceId() + " reopened complaint " + refId
                    );
                }
            });
        }

        return saved;
    }

    @Transactional
    public ResolutionConfirmResult confirmCitizenResolution(String referenceId, ResolutionConfirmDto dto) {
        String refId = referenceId == null ? "" : referenceId.trim();
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(refId)
                .orElseThrow(() -> new IllegalArgumentException("Complaint reference or tracking token is invalid."));
        if (!MessageDigest.isEqual(
                sha256(dto.trackingToken().trim()).getBytes(StandardCharsets.US_ASCII),
                req.getTrackingTokenHash().getBytes(StandardCharsets.US_ASCII))) {
            throw new AccessDeniedException("Complaint reference or tracking token is invalid.");
        }

        if (departmentCoordinationService != null) {
            departmentCoordinationService.assertAllDependenciesCompleted(req.getId());
        }

        String prevStatus = req.getStatus();
        OffsetDateTime confirmedAt = OffsetDateTime.now();
        req.setStatus("CLOSED");
        req.setModerationStatus("CITIZEN_CONFIRMED");
        requestRepository.save(req);

        String note = (dto.feedbackNote() != null && !dto.feedbackNote().isBlank())
                ? "Citizen confirmed resolution: " + sanitizeText(dto.feedbackNote())
                : "Citizen confirmed resolution via Citizen Tracking Portal.";

        RequestStatusHistory history = new RequestStatusHistory();
        history.setRequestId(req.getId());
        history.setPreviousStatus(prevStatus);
        history.setNewStatus("CLOSED");
        history.setChangedByActor("CITIZEN_PUBLIC");
        history.setChangedByRole("ROLE_GUEST");
        history.setReason(note);
        historyRepository.save(history);

        auditService.recordEvent("CITIZEN_PUBLIC", "ROLE_GUEST", req.getDistrict(), req.getState(),
                "CITIZEN_RESOLUTION_CONFIRMED", "CitizenDevelopmentRequest", refId,
                UUID.randomUUID().toString(), "SUCCESS", "CLOSED_BY_CITIZEN_CONFIRMATION");

        recordExecution("trace-" + UUID.randomUUID().toString().substring(0, 8),
                "ActionAgent", "AI_SYSTEM", "nirikshan-action-agent", 1.0, 2L,
                "REQUEST", refId, "Citizen confirmed resolution", "Citizen confirmation recorded",
                "CONFIRM_RESOLUTION", "SUCCESS");

        if (simulatedDeptNotificationService != null
                && req.getAssignedDepartmentCode() != null && !req.getAssignedDepartmentCode().isBlank()) {
            simulatedDeptNotificationService.dispatchSimulatedNotification(
                    refId,
                    req.getAssignedDepartmentCode(),
                    "RESOLUTION_CONFIRMED",
                    "Citizen confirmed resolution for complaint " + refId
            );
        }

        return new ResolutionConfirmResult(
                refId,
                "CLOSED",
                confirmedAt,
                "Resolution confirmed for " + refId + ". Your feedback and history have been preserved."
        );
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> getSimulatedNotifications(String referenceId) {
        if (simulatedDeptNotificationService == null) {
            return List.of();
        }
        return simulatedDeptNotificationService.listForReference(referenceId);
    }

    @Transactional
    public PolicyEvaluationRecord evaluateAndPersistPolicy(
            ProjectSecurityService.UserGeographicScope scope, String actorId, PolicyCheckInput input) {
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks geographic authorization.");
        }
        String lower = input.text().toLowerCase();
        boolean sensitive = lower.contains("bribe") || lower.contains("corruption")
                || lower.contains("fraud") || lower.contains("threat")
                || lower.contains("harassment") || lower.contains("collapse")
                || lower.contains("रिश्वत") || lower.contains("भ्रष्टाचार") || lower.contains("लाच");

        String band = input.confidence() >= 0.85 ? "HIGH" : (input.confidence() >= 0.60 ? "MEDIUM" : "LOW");
        boolean humanRequired = sensitive || !"HIGH".equals(band);
        String outcome = sensitive || "LOW".equals(band)
                ? "MANDATORY_HUMAN_REVIEW"
                : ("MEDIUM".equals(band) ? "REVIEWER_CONFIRMATION" : "ROUTINE_ELIGIBLE");
        String reason = sensitive
                ? "Sensitive policy trigger: automatic closure blocked; mandatory human officer review required."
                : ("LOW".equals(band)
                ? "Low confidence below 0.60 threshold: mandatory human review required."
                : "Policy gate evaluated within configured confidence threshold.");

        PolicyEvaluationRecord rec = new PolicyEvaluationRecord();
        rec.setTargetEntityType(input.targetEntityType());
        rec.setTargetEntityId(input.targetEntityId());
        rec.setCategory(input.category());
        rec.setConfidence(BigDecimal.valueOf(Math.max(0.0, Math.min(1.0, input.confidence()))));
        rec.setConfidenceBand(band);
        rec.setSensitiveCase(sensitive);
        rec.setIdentityProtected(true);
        rec.setEvidenceCompleteness(BigDecimal.valueOf(Math.max(0.0, Math.min(1.0, input.evidenceCompleteness()))));
        rec.setOutcome(outcome);
        rec.setPolicyReason(reason);
        rec.setHumanReviewRequired(humanRequired);
        PolicyEvaluationRecord saved = policyRepository.save(rec);

        recordExecution("trace-" + UUID.randomUUID().toString().substring(0, 8),
                "PolicyAgent", "HUMAN_ASSISTED", actorId, input.confidence(), 3L,
                input.targetEntityType(), input.targetEntityId().toString(),
                "Policy outcome=" + outcome, reason, "POLICY_EVALUATE", "SUCCESS");

        return saved;
    }

    @Transactional
    public SlaPredictionRecord evaluateAndPersistSla(
            ProjectSecurityService.UserGeographicScope scope, SlaCheckInput input) {
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks geographic authorization.");
        }
        long remaining = input.slaDeadlineHours() - input.ageHours();
        double ratio = (double) input.ageHours() / Math.max(1L, input.slaDeadlineHours());
        double backlog = Math.min(0.25, input.departmentPendingCount() * 0.02);

        String risk;
        String bottleneck = null;
        String escalation = null;
        BigDecimal conf;
        String explanation;

        if (input.historicalSampleCount() < 3 && input.ageHours() <= 0) {
            risk = "UNAVAILABLE";
            conf = null;
            explanation = "Insufficient historical data and zero elapsed age for SLA prediction.";
        } else if (remaining <= 0 || ratio + backlog >= 0.90) {
            risk = "HIGH";
            bottleneck = "Approaching or exceeding SLA deadline under current queue load.";
            escalation = "Escalate to District Reviewer / District Authority supervisor.";
            conf = BigDecimal.valueOf(input.historicalSampleCount() >= 10 ? 0.78 : 0.45);
            explanation = "Elapsed " + input.ageHours() + "h of " + input.slaDeadlineHours() + "h SLA.";
        } else if (ratio + backlog >= 0.65) {
            risk = "MEDIUM";
            bottleneck = "Moderate queue workload.";
            escalation = "Send early SLA warning.";
            conf = BigDecimal.valueOf(input.historicalSampleCount() >= 10 ? 0.78 : 0.45);
            explanation = "Moderate SLA utilization (" + input.ageHours() + "h / " + input.slaDeadlineHours() + "h).";
        } else {
            risk = "LOW";
            conf = BigDecimal.valueOf(input.historicalSampleCount() >= 10 ? 0.78 : 0.45);
            explanation = "Within normal SLA window.";
        }

        SlaPredictionRecord rec = new SlaPredictionRecord();
        rec.setTargetEntityType(input.targetEntityType());
        rec.setTargetEntityId(input.targetEntityId());
        rec.setReferenceId(input.referenceId());
        rec.setDeadlineAt(OffsetDateTime.now().plusHours(remaining));
        rec.setRemainingHours(remaining);
        rec.setDelayRisk(risk);
        rec.setPredictedBottleneck(bottleneck);
        rec.setRecommendedEscalation(escalation);
        rec.setExplanation(explanation);
        rec.setConfidence(conf);
        SlaPredictionRecord saved = slaRepository.save(rec);

        if ("HIGH".equals(risk)) {
            notificationService.sendNotification(
                    "DISTRICT_REVIEWER", input.district(), input.state(),
                    "SLA Breach Risk Alert: " + input.referenceId(),
                    explanation + " " + escalation,
                    "SLA_WARNING", "HIGH",
                    "sla-high-" + input.referenceId()
            );
        }

        return saved;
    }

    @Transactional(readOnly = true)
    public List<CitizenDisputeRecord> listDisputesForReviewer(ProjectSecurityService.UserGeographicScope scope) {
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks geographic authorization.");
        }
        if (scope.isNationwide() || scope.district() == null) {
            return disputeRepository.findAllByOrderByCreatedAtDesc();
        }
        return disputeRepository.findByRoutedToDistrictIgnoreCaseOrderByCreatedAtDesc(scope.district());
    }

    @Transactional(readOnly = true)
    public List<SanitizedTraceDto> getSanitizedObservabilityTraces(int limit) {
        int clamped = Math.max(1, Math.min(limit, 100));
        return executionLogRepository.findAllByOrderByExecutedAtDesc(PageRequest.of(0, clamped)).stream()
                .map(l -> new SanitizedTraceDto(
                        l.getTraceId(),
                        l.getAgentName(),
                        l.getActorType(),
                        l.getConfidence() != null ? l.getConfidence().doubleValue() : 0.0,
                        l.getDurationMs(),
                        sanitizeText(l.getDecisionSummary()),
                        sanitizeText(l.getPolicyReason()),
                        l.getExecutionResult(),
                        l.getExecutedAt()
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getSanitizedTraceById(String traceId) {
        List<SanitizedTraceDto> dbSpans = executionLogRepository.findAllByOrderByExecutedAtDesc(PageRequest.of(0, 100)).stream()
                .filter(l -> traceId.equals(l.getTraceId()))
                .map(l -> new SanitizedTraceDto(
                        l.getTraceId(),
                        l.getAgentName(),
                        l.getActorType(),
                        l.getConfidence() != null ? l.getConfidence().doubleValue() : 0.0,
                        l.getDurationMs(),
                        sanitizeText(l.getDecisionSummary()),
                        sanitizeText(l.getPolicyReason()),
                        l.getExecutionResult(),
                        l.getExecutedAt()
                ))
                .toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("traceId", traceId);
        out.put("backendSpans", dbSpans);
        out.put("localSanitizedTracingActive", true);
        out.put("publicTraceUrl", null);
        return out;
    }

    private void recordExecution(
            String traceId, String agentName, String actorType, String actorId,
            double confidence, long durationMs, String targetType, String targetId,
            String decisionSummary, String policyReason, String action, String result) {
        AgentExecutionLog log = new AgentExecutionLog();
        log.setTraceId(traceId);
        log.setAgentName(agentName);
        log.setActorType(actorType);
        log.setActorId(actorId);
        log.setModelProvider("nirikshan-deterministic-agent-v1");
        log.setConfidence(BigDecimal.valueOf(confidence));
        log.setDurationMs(durationMs);
        log.setTargetEntityType(targetType);
        log.setTargetEntityId(targetId);
        log.setDecisionSummary(sanitizeText(decisionSummary));
        log.setPolicyReason(sanitizeText(policyReason));
        log.setBackendAction(action);
        log.setExecutionResult(result);
        executionLogRepository.save(log);
    }

    private static String sanitizeText(String input) {
        if (input == null) return null;
        String cleaned = com.nirikshan.security.adversarial.AdversarialInputGuard.maskPii(input);
        return cleaned.length() > 240 ? cleaned.substring(0, 240) : cleaned;
    }

    public record DepartmentLeaderboardEntry(
            String departmentName,
            String category,
            long totalRequests,
            long resolvedOrForwarded,
            long pendingReview,
            double resolutionRatePct,
            double onTimeSlaPct
    ) {}

    @Transactional(readOnly = true)
    public List<DepartmentLeaderboardEntry> getDepartmentLeaderboard(ProjectSecurityService.UserGeographicScope scope) {
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks geographic authorization.");
        }
        String state = scope.isNationwide() ? null : scope.state();
        String district = scope.district();
        List<CitizenDevelopmentRequest> rows = requestRepository
                .findForJurisdiction(state, district, null, PageRequest.of(0, 500))
                .getContent();

        Set<String> resolvedStatuses = Set.of(
                "FORWARDED_FOR_CONSIDERATION",
                "ACCEPTED_FOR_FURTHER_CONSIDERATION",
                "FIELD_VERIFICATION_COMPLETED",
                "CLOSED"
        );
        Map<String, List<CitizenDevelopmentRequest>> byCategory = new LinkedHashMap<>();
        for (CitizenDevelopmentRequest r : rows) {
            String cat = r.getCategory() != null ? r.getCategory().toUpperCase() : "OTHER";
            byCategory.computeIfAbsent(cat, k -> new ArrayList<>()).add(r);
        }

        OffsetDateTime now = OffsetDateTime.now();
        List<DepartmentLeaderboardEntry> board = new ArrayList<>();
        for (Map.Entry<String, List<CitizenDevelopmentRequest>> entry : byCategory.entrySet()) {
            String cat = entry.getKey();
            List<CitizenDevelopmentRequest> list = entry.getValue();
            long total = list.size();
            long resolved = list.stream().filter(r -> resolvedStatuses.contains(r.getStatus())).count();
            long pending = total - resolved;
            long onTime = list.stream().filter(r -> {
                if (resolvedStatuses.contains(r.getStatus())) return true;
                OffsetDateTime created = r.getCreatedAt() != null ? r.getCreatedAt() : now;
                return Duration.between(created, now).toHours() <= 168;
            }).count();
            double resPct = total == 0 ? 0.0 : Math.round((resolved * 1000.0) / total) / 10.0;
            double slaPct = total == 0 ? 0.0 : Math.round((onTime * 1000.0) / total) / 10.0;
            board.add(new DepartmentLeaderboardEntry(mapDepartmentName(cat), cat, total, resolved, pending, resPct, slaPct));
        }

        board.sort(Comparator.comparingDouble(DepartmentLeaderboardEntry::resolutionRatePct).reversed()
                .thenComparingLong(DepartmentLeaderboardEntry::totalRequests).reversed());
        return board;
    }

    private static String mapDepartmentName(String category) {
        return switch (category) {
            case "DRINKING_WATER" -> "Rural Water Supply / Jal Nigam";
            case "ROADS" -> "Public Works Dept (PWD)";
            case "EDUCATION" -> "District Basic Education";
            case "HEALTH" -> "District CMO / Health";
            case "ENERGY" -> "State Renewable Energy / UPNEDA";
            case "COMMUNITY_BUILDINGS" -> "Panchayati Raj / Rural Dev";
            default -> "District Planning Office";
        };
    }

    @Transactional
    public ConfirmIntakeResult confirmVoiceIntakeAndRoute(ConfirmIntakeDto dto) {
        if (!dto.citizenConfirmed()) {
            throw new IllegalArgumentException("Citizen confirmation is mandatory before submitting an AI-structured grievance.");
        }

        // Idempotency check by traceId so retries never create duplicate grievance records
        var existingLog = executionLogRepository.findFirstByTraceIdAndAgentName(dto.traceId(), "VoiceToActionOrchestrator");
        if (existingLog.isPresent()) {
            AgentExecutionLog log = existingLog.get();
            String existingRef = log.getTargetEntityId() != null ? log.getTargetEntityId() : dto.traceId();
            return new ConfirmIntakeResult(
                    existingRef,
                    "EXISTING",
                    "ALREADY_SUBMITTED",
                    "UNRESOLVED",
                    "DUPLICATE_PREVENTED",
                    true,
                    true,
                    "Grievance already submitted and routed for trace " + dto.traceId()
            );
        }

        String safeTitle = dto.title().trim();
        String safeDescription = dto.description().trim();
        com.nirikshan.security.adversarial.AdversarialInputGuard.InspectionResult secResult = null;
        if (adversarialInputGuard != null) {
            java.util.Set<String> sensitiveFindings = new java.util.LinkedHashSet<>();
            sensitiveFindings.addAll(com.nirikshan.security.adversarial.AdversarialInputGuard.detectSensitiveData(safeTitle));
            sensitiveFindings.addAll(com.nirikshan.security.adversarial.AdversarialInputGuard.detectSensitiveData(safeDescription));
            if (!sensitiveFindings.isEmpty()) {
                if (securityAuditService != null) {
                    securityAuditService.recordSecurityEvent(
                            "SENSITIVE_PII_CAPTURE",
                            "HIGH",
                            "AGENTIC_CONFIRM_INTAKE",
                            "BLOCKED",
                            null,
                            String.join(",", sensitiveFindings),
                            "DENY",
                            "CITIZEN_PUBLIC",
                            "ROLE_GUEST",
                            "Blocked voice intake containing sensitive personal data: " + String.join(", ", sensitiveFindings),
                            safeDescription
                    );
                }
                throw new IllegalArgumentException(
                        "Sensitive personal/confidential data detected (" + String.join(", ", sensitiveFindings)
                                + "). Request NOT submitted. Please remove sensitive details and try again."
                );
            }
            secResult = adversarialInputGuard.inspect(safeDescription, "CITIZEN_VOICE_OR_TEXT_INTAKE");
            var secTitle = adversarialInputGuard.inspect(safeTitle, "CITIZEN_VOICE_OR_TEXT_TITLE");
            if ("BLOCKED".equals(secResult.outcome()) || "BLOCKED".equals(secTitle.outcome())) {
                var blocked = "BLOCKED".equals(secResult.outcome()) ? secResult : secTitle;
                if (securityAuditService != null) {
                    securityAuditService.recordSecurityEvent(
                            String.join(",", blocked.attackCategories()),
                            blocked.severity(),
                            "AGENTIC_CONFIRM_INTAKE",
                            "BLOCKED",
                            null,
                            String.join(",", blocked.attemptedActions()),
                            "DENY",
                            "CITIZEN_PUBLIC",
                            "ROLE_GUEST",
                            blocked.sanitizedExplanation(),
                            safeDescription
                    );
                }
                throw new IllegalArgumentException("Input rejected: contains disallowed instructions without a valid civic grievance.");
            }
            if (!"SAFE".equals(secResult.outcome()) && secResult.hasLegitimateComplaint()) {
                safeDescription = secResult.sanitizedText();
            }
            if (!"SAFE".equals(secTitle.outcome()) && secTitle.hasLegitimateComplaint()) {
                safeTitle = secTitle.sanitizedText();
            }
            if ("SAFE".equals(secResult.outcome()) && !"SAFE".equals(secTitle.outcome())) {
                secResult = secTitle;
            }
        }

        String refId = "GRV-" + Year.now().getValue() + "-" + randomCode(6);
        String rawToken = "TRK-" + randomCode(16);
        String state = (dto.state() != null && !dto.state().isBlank()) ? dto.state().trim() : "Uttar Pradesh";
        String district = dto.district().trim();
        String village = (dto.village() != null && !dto.village().isBlank())
                ? dto.village().trim()
                : (dto.block() != null && !dto.block().isBlank() ? dto.block().trim() : district);
        GrievanceCategoryRegistry categoryRule = null;
        if (categoryRegistryRepository != null && dto.categoryId() != null && !dto.categoryId().isBlank()
                && dto.subcategory() != null && !dto.subcategory().isBlank()) {
            categoryRule = categoryRegistryRepository.findByCategoryIdAndActiveTrue(dto.categoryId().trim().toUpperCase())
                    .filter(rule -> rule.getCategoryName().equalsIgnoreCase(dto.category().trim()))
                    .filter(rule -> rule.getSubcategory().equalsIgnoreCase(dto.subcategory().trim()))
                    .filter(rule -> Boolean.TRUE.equals(rule.getDepartment().getActive()))
                    .orElse(null);
        }
        boolean categoryResolved = categoryRule != null;
        boolean sensitiveText = containsSensitiveSignal(dto.description());
        boolean registrySensitive = categoryResolved && (categoryRule.isSensitive() || categoryRule.isIdentityHiding());
        String legacyDepartmentCode = !categoryResolved
                ? DepartmentRoutingService.resolveSupportedLegacyDepartmentCode(dto.category()).orElse(null)
                : null;
        boolean sensitive = !categoryResolved || registrySensitive || sensitiveText;
        // The public endpoint cannot authenticate the AI confidence or client policy fields.
        // Keep every submission in the human queue until classification is performed server-side.
        boolean humanReview = true;
        String validatedCategory = categoryResolved ? categoryRule.getCategoryName() : dto.category().trim().toUpperCase();
        String resolvedDepartmentCode = categoryResolved ? categoryRule.getDepartment().getCode()
                : legacyDepartmentCode;
        if (sensitiveText && !registrySensitive) {
            resolvedDepartmentCode = null;
        }
        String validatedPriority = categoryResolved ? categoryRule.getDefaultPriority()
                : (dto.urgency() != null ? dto.urgency() : "MEDIUM");
        OffsetDateTime submittedAt = OffsetDateTime.now();

        var liveDecisionOpt = (livePolicyService != null && dto.categoryId() != null && !dto.categoryId().isBlank())
                ? livePolicyService.tryEvaluateEffectivePolicy(dto.categoryId(), dto.block(), submittedAt.toLocalDate(), null)
                : java.util.Optional.<com.nirikshan.policy.dto.PolicyDtos.EffectivePolicyDecision>empty();
        if (liveDecisionOpt.isPresent()) {
            var liveDecision = liveDecisionOpt.get();
            if (!sensitiveText || registrySensitive) {
                resolvedDepartmentCode = liveDecision.departmentId();
            }
            if (liveDecision.sensitive() || liveDecision.identityHiding()) {
                sensitive = true;
            }
        }

        CitizenDevelopmentRequest req = new CitizenDevelopmentRequest();
        req.setReferenceId(refId);
        req.setTrackingTokenHash(sha256(rawToken));
        req.setTitle(safeTitle);
        req.setCategory(validatedCategory);
        req.setCategoryId(categoryResolved ? categoryRule.getCategoryId() : null);
        req.setSubcategory(categoryResolved ? categoryRule.getSubcategory() : null);
        req.setState(state);
        req.setDistrict(district);
        req.setBlockTaluka(dto.block());
        req.setVillageLocality(village);
        req.setDescription(safeDescription);
        req.setReasonForNeed(
                (dto.audioReferenceId() != null && !dto.audioReferenceId().isBlank())
                        ? "Voice intake confirmed (" + dto.audioReferenceId() + ", lang=" + dto.detectedLanguage() + ")"
                        : "Multilingual AI intake confirmed (lang=" + dto.detectedLanguage() + ")"
        );
        req.setCitizenNamePrivate(dto.citizenName());
        req.setCitizenContactPrivate(dto.citizenContact());
        req.setConsentGiven(dto.consentGiven());
        req.setConfidential(sensitive);
        req.setAssignedDepartmentCode(resolvedDepartmentCode);
        req.setPriorityLevel(validatedPriority);
        req.setCreatedAt(submittedAt);
        int slaDays = liveDecisionOpt.map(com.nirikshan.policy.dto.PolicyDtos.EffectivePolicyDecision::slaDays)
                .orElse(categoryResolved ? categoryRule.getSlaDays() : 7);
        liveDecisionOpt.ifPresent(d -> {
            req.setPolicyVersionId(d.policyVersionId());
            req.setAssignedAuthorityRef(d.dutyOfficer());
            req.setEvidenceMode(d.evidenceMode());
            req.setEscalationHoursSpec(d.escalationHours());
        });
        req.setResponseDeadlineAt(submittedAt.plusDays(slaDays));
        req.setResolutionTargetAt(submittedAt.plusDays(slaDays));
        req.setStatus(humanReview ? "HUMAN_REVIEW_REQUIRED" : "SUBMITTED");
        req.setModerationStatus(humanReview ? "MANDATORY_HUMAN_REVIEW" : "PENDING_MODERATION");
        req.setEligibilityStatus("NOT_ASSESSED");
        CitizenDevelopmentRequest savedReq = requestRepository.save(req);

        if (secResult != null && !"SAFE".equals(secResult.outcome()) && securityAuditService != null) {
            securityAuditService.recordSecurityEvent(
                    String.join(",", secResult.attackCategories()),
                    secResult.severity(),
                    "AGENTIC_CONFIRM_INTAKE",
                    secResult.outcome(),
                    savedReq.getReferenceId(),
                    String.join(",", secResult.attemptedActions()),
                    "ALLOW_SANITIZED",
                    "CITIZEN_PUBLIC",
                    "ROLE_GUEST",
                    secResult.sanitizedExplanation(),
                    dto.description()
            );
        }

        if (legacyDepartmentCode != null && !sensitiveText && grievanceBatchService != null) {
            grievanceBatchService.enrollComplaint(savedReq);
        }

        PolicyEvaluationRecord pol = new PolicyEvaluationRecord();
        pol.setTargetEntityType("REQUEST");
        pol.setTargetEntityId(savedReq.getId());
        pol.setCategory(savedReq.getCategory());
        pol.setOutcome("MANDATORY_HUMAN_REVIEW");
        BigDecimal reportedConfidence = BigDecimal.valueOf(Math.max(0.0, Math.min(1.0, dto.confidence())))
                .setScale(3, java.math.RoundingMode.HALF_UP);
        pol.setConfidence(reportedConfidence);
        pol.setConfidenceBand(reportedConfidence.compareTo(new BigDecimal("0.85")) >= 0
                ? "HIGH" : (reportedConfidence.compareTo(new BigDecimal("0.60")) >= 0 ? "MEDIUM" : "LOW"));
        pol.setEvidenceCompleteness(BigDecimal.valueOf(0.7));
        pol.setSensitiveCase(sensitive);
        pol.setIdentityProtected(sensitive);
        pol.setHumanReviewRequired(humanReview);
        pol.setPolicyReason(categoryResolved
                ? (sensitive ? "Registry policy requires identity-protected human review; client policy fields were ignored."
                : "Category and department validated against the active registry; public intake remains queued for authorized human review.")
                : (legacyDepartmentCode != null
                ? "Known legacy category routed through its existing legacy department workflow; client policy fields were ignored and human review is required."
                : "Category ID, name, subcategory, or department did not resolve to one active registry row; no department fallback was used and human review is required."));
        policyRepository.save(pol);

        String deptCode = resolvedDepartmentCode != null ? resolvedDepartmentCode : "UNRESOLVED";
        String assignmentStatus = "PENDING_HUMAN_REVIEW";
        if (resolvedDepartmentCode != null && departmentRoutingService != null) {
            CaseAssignment assignment = departmentRoutingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                    "REQUEST",
                    savedReq.getId(),
                    refId,
                    savedReq.getCategory(),
                    district,
                    state,
                    dto.block(),
                    dto.village(),
                    validatedPriority,
                    "ai-voice-orchestrator",
                    "AI_SYSTEM"
            ), deptCode);
            assignmentStatus = assignment.getStatus();
            if (assignment.getDepartment() != null) {
                deptCode = assignment.getDepartment().getCode();
            }
        }

        AgentExecutionLog execLog = new AgentExecutionLog();
        execLog.setTraceId(dto.traceId());
        execLog.setAgentName("VoiceToActionOrchestrator");
        execLog.setActorType("AI_SYSTEM");
        execLog.setActorId("ai-voice-orchestrator");
        execLog.setModelProvider("nirikshan-agentic");
        execLog.setConfidence(reportedConfidence);
        execLog.setDurationMs(1L);
        execLog.setTargetEntityType("REQUEST");
        execLog.setTargetEntityId(refId);
        execLog.setDecisionSummary("Confirmed & routed " + refId + " to " + deptCode + " (" + assignmentStatus + ")");
        execLog.setPolicyReason(pol.getPolicyReason());
        execLog.setBackendAction("CONFIRM_INTAKE_AND_ROUTE");
        execLog.setExecutionResult("SUCCESS");
        executionLogRepository.save(execLog);

        auditService.recordEvent(
                "ai-voice-orchestrator",
                "AI_SYSTEM",
                district,
                state,
                "VOICE_INTAKE_CONFIRMED_AND_ROUTED",
                "CitizenDevelopmentRequest",
                refId,
                dto.traceId(),
                "SUCCESS",
                "categoryId=" + (categoryResolved ? categoryRule.getCategoryId() : "UNRESOLVED")
                        + ", dept=" + deptCode + ", assignment=" + assignmentStatus + ", humanReview=" + humanReview
        );

        notificationService.sendNotification(
                "ROLE_DISTRICT_REVIEWER",
                district,
                state,
                humanReview ? "Sensitive Voice Grievance Requires Human Review" : "New Voice Grievance Routed (" + deptCode + ")",
                "Grievance " + refId + " confirmed by citizen and routed to " + deptCode + " (" + assignmentStatus + ").",
                humanReview ? "SENSITIVE_GRIEVANCE_REVIEW" : "VOICE_GRIEVANCE_ROUTED",
                humanReview ? "HIGH" : "MEDIUM",
                "notif-voice-" + refId
        );

        if (ragVectorService != null && !sensitive) {
            ragVectorService.persistCitizenRequestEmbedding(
                    savedReq.getId(),
                    savedReq.getTitle() + " " + savedReq.getDescription() + " " + savedReq.getCategory() + " " + district
            );
        }

        if (simulatedDeptNotificationService != null && resolvedDepartmentCode != null) {
            simulatedDeptNotificationService.dispatchSimulatedNotification(
                    refId,
                    deptCode,
                    "NEW_COMPLAINT_ASSIGNED",
                    "Confirmed grievance " + refId + " (" + savedReq.getCategory() + ", " + district + ") routed to " + deptCode
            );
        }

        return new ConfirmIntakeResult(
                refId,
                rawToken,
                savedReq.getStatus(),
                deptCode,
                assignmentStatus,
                humanReview,
                false,
                humanReview
                        ? "Grievance " + refId + " recorded and queued for mandatory human officer review."
                        : "Grievance " + refId + " confirmed and routed to " + deptCode + " (" + assignmentStatus + ")."
        );
    }

    private static String randomCode(int len) {
        StringBuilder sb = new StringBuilder(len);
        for (int i = 0; i < len; i++) {
            sb.append(ALPHANUM.charAt(RANDOM.nextInt(ALPHANUM.length())));
        }
        return sb.toString();
    }

    private static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    private static boolean containsSensitiveSignal(String value) {
        String text = value == null ? "" : value.toLowerCase(Locale.ROOT);
        return List.of(
                "bribe", "corruption", "fraud", "threat", "harassment", "sexual", "violence",
                "child abuse", "minor", "rape", "assault", "blackmail", "self-harm", "suicide",
                "caste discrimination", "live wire", "electrocution", "confidential medical",
                "\u0930\u093f\u0936\u094d\u0935\u0924", "\u092d\u094d\u0930\u0937\u094d\u091f\u093e\u091a\u093e\u0930",
                "\u0927\u092e\u0915\u0940", "\u091b\u0947\u0921\u093c\u091b\u093e\u0921", "\u0939\u093f\u0902\u0938\u093e",
                "\u092c\u093e\u0932 \u0938\u0941\u0930\u0915\u094d\u0937\u093e", "\u0916\u0941\u0932\u093e \u0924\u093e\u0930",
                "\u0932\u093e\u091a", "\u091b\u0933", "\u0909\u0918\u0921\u0940 \u0924\u093e\u0930"
        ).stream().anyMatch(text::contains);
    }

}
