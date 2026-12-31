package com.nirikshan.citizen.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.audit.AuditService;
import com.nirikshan.agentic.entity.PolicyEvaluationRecord;
import com.nirikshan.agentic.repository.PolicyEvaluationRecordRepository;
import com.nirikshan.batch.GrievanceBatchService;
import com.nirikshan.citizen.auth.CitizenAuthService;
import com.nirikshan.citizen.dto.CitizenDtos.*;
import com.nirikshan.citizen.entity.*;
import com.nirikshan.citizen.repository.*;
import com.nirikshan.evidence.FileValidationService;
import com.nirikshan.evidence.LocalStorageService;
import com.nirikshan.routing.DepartmentRoutingService;
import com.nirikshan.routing.coordination.DepartmentCoordinationService;
import com.nirikshan.security.ProjectSecurityService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.time.Year;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Service managing Jan Aavashyakta (Citizen Development Request Board).
 * Strictly separated from Citizen Ground Observations and official MPLADS sanctions.
 */
@Service
public class JanAavashyaktaService {

    private static final Logger log = LoggerFactory.getLogger(JanAavashyaktaService.class);

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String ALPHANUM = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final Set<String> ALLOWED_STATUSES = Set.of(
            "SUBMITTED", "RECEIVED", "INITIAL_REVIEW", "CLARIFICATION_REQUIRED",
            "UNDER_VERIFICATION", "FIELD_VERIFICATION_COMPLETED",
            "UNDER_ELIGIBILITY_ASSESSMENT", "FORWARDED_FOR_CONSIDERATION",
            "ACCEPTED_FOR_FURTHER_CONSIDERATION", "NOT_ELIGIBLE", "CLOSED"
    );

    private final CitizenDevelopmentRequestRepository requestRepository;
    private final RequestAttachmentRepository attachmentRepository;
    private final RequestSupportRepository supportRepository;
    private final RequestStatusHistoryRepository historyRepository;
    private final RequestReviewRepository reviewRepository;
    private final RequestVerificationRepository verificationRepository;
    private final FileValidationService fileValidationService;
    private final LocalStorageService localStorageService;
    private final AuditService auditService;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private PolicyEvaluationRecordRepository policyEvaluationRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private GrievanceBatchService grievanceBatchService;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private DepartmentRoutingService departmentRoutingService;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nirikshan.policy.service.LivePolicyService livePolicyService;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nirikshan.security.adversarial.AdversarialInputGuard adversarialInputGuard;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nirikshan.security.adversarial.SecurityAuditService securityAuditService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private DepartmentCoordinationService departmentCoordinationService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ObjectMapper objectMapper;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nirikshan.citizen.auth.CitizenAuthService citizenAuthService;

    public JanAavashyaktaService(
            CitizenDevelopmentRequestRepository requestRepository,
            RequestAttachmentRepository attachmentRepository,
            RequestSupportRepository supportRepository,
            RequestStatusHistoryRepository historyRepository,
            RequestReviewRepository reviewRepository,
            RequestVerificationRepository verificationRepository,
            FileValidationService fileValidationService,
            LocalStorageService localStorageService,
            AuditService auditService) {
        this.requestRepository = requestRepository;
        this.attachmentRepository = attachmentRepository;
        this.supportRepository = supportRepository;
        this.historyRepository = historyRepository;
        this.reviewRepository = reviewRepository;
        this.verificationRepository = verificationRepository;
        this.fileValidationService = fileValidationService;
        this.localStorageService = localStorageService;
        this.auditService = auditService;
    }

    @Transactional
    public CitizenRequestCreationResponse createRequest(CreateCitizenRequestDto dto) {
        return createRequest(dto, null);
    }

    @Transactional
    public CitizenRequestCreationResponse createRequest(CreateCitizenRequestDto dto, String citizenToken) {
        String clientSubmissionId = trimOrNull(dto.clientSubmissionId());
        if (clientSubmissionId != null) {
            Optional<CitizenDevelopmentRequest> existingOpt = requestRepository.findByClientSubmissionId(clientSubmissionId);
            if (existingOpt.isPresent()) {
                return toIdempotentReplayResponse(existingOpt.get());
            }
        }

        String safeTitle = dto.title().trim();
        String safeDescription = dto.description().trim();
        String safeReason = dto.reasonForNeed().trim();
        com.nirikshan.security.adversarial.AdversarialInputGuard.InspectionResult secDesc = null;

        if (adversarialInputGuard != null) {
            java.util.Set<String> sensitiveFindings = new java.util.LinkedHashSet<>();
            sensitiveFindings.addAll(com.nirikshan.security.adversarial.AdversarialInputGuard.detectSensitiveData(safeTitle));
            sensitiveFindings.addAll(com.nirikshan.security.adversarial.AdversarialInputGuard.detectSensitiveData(safeDescription));
            sensitiveFindings.addAll(com.nirikshan.security.adversarial.AdversarialInputGuard.detectSensitiveData(safeReason));
            if (dto.answersJson() != null && !dto.answersJson().isBlank()) {
                sensitiveFindings.addAll(com.nirikshan.security.adversarial.AdversarialInputGuard.detectSensitiveData(dto.answersJson()));
            }
            if (!sensitiveFindings.isEmpty()) {
                if (securityAuditService != null) {
                    securityAuditService.recordSecurityEvent(
                            "SENSITIVE_PII_CAPTURE",
                            "HIGH",
                            "CITIZEN_INTAKE",
                            "BLOCKED",
                            null,
                            String.join(",", sensitiveFindings),
                            "DENY",
                            "CITIZEN_PUBLIC",
                            "ROLE_GUEST",
                            "Blocked public submission containing sensitive personal data: " + String.join(", ", sensitiveFindings),
                            safeDescription
                    );
                }
                throw new IllegalArgumentException(
                        "Sensitive personal/confidential data detected (" + String.join(", ", sensitiveFindings)
                                + "). Request NOT submitted. Please remove Aadhaar, PAN, bank/card, OTP/password, or contact details from public complaint fields."
                );
            }

            secDesc = adversarialInputGuard.inspect(safeDescription, "CITIZEN_TEXT");
            var secTitle = adversarialInputGuard.inspect(safeTitle, "CITIZEN_TITLE");
            var secReason = adversarialInputGuard.inspect(safeReason, "CITIZEN_REASON");
            if ("BLOCKED".equals(secDesc.outcome()) || "BLOCKED".equals(secTitle.outcome()) || "BLOCKED".equals(secReason.outcome())) {
                if (securityAuditService != null) {
                    var blocked = "BLOCKED".equals(secDesc.outcome()) ? secDesc
                            : ("BLOCKED".equals(secTitle.outcome()) ? secTitle : secReason);
                    securityAuditService.recordSecurityEvent(
                            String.join(",", blocked.attackCategories()),
                            blocked.severity(),
                            "CITIZEN_INTAKE",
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
                throw new IllegalArgumentException("Input could not be accepted as a valid civic complaint.");
            }
            if (!"SAFE".equals(secDesc.outcome()) && secDesc.hasLegitimateComplaint()) {
                safeDescription = secDesc.sanitizedText();
            }
            if (!"SAFE".equals(secTitle.outcome()) && secTitle.hasLegitimateComplaint()) {
                safeTitle = secTitle.sanitizedText();
            }
            if (!"SAFE".equals(secReason.outcome())) {
                safeReason = secReason.hasLegitimateComplaint() ? secReason.sanitizedText() : "Public civic service need reported.";
            }
            if ("SAFE".equals(secDesc.outcome()) && !"SAFE".equals(secTitle.outcome())) {
                secDesc = secTitle;
            } else if ("SAFE".equals(secDesc.outcome()) && !"SAFE".equals(secReason.outcome())) {
                secDesc = secReason;
            }
            if (dto.answersJson() != null && !dto.answersJson().isBlank()) {
                var secAns = adversarialInputGuard.inspect(dto.answersJson(), "DYNAMIC_INTAKE_ANSWERS");
                if ("BLOCKED".equals(secAns.outcome())) {
                    throw new IllegalArgumentException("Intake answers contain disallowed instructions.");
                }
            }
        }

        String referenceId = generateReferenceId("JA");
        String rawTrackingToken = generateRandomCode(16);

        CitizenDevelopmentRequest entity = new CitizenDevelopmentRequest();
        entity.setReferenceId(referenceId);
        entity.setTrackingTokenHash(sha256(rawTrackingToken));
        entity.setClientSubmissionId(clientSubmissionId);
        if (citizenToken != null && !citizenToken.isBlank() && citizenAuthService != null) {
            citizenAuthService.verifySessionToken(citizenToken)
                    .ifPresent(acc -> entity.setCitizenAccountId(acc.getId()));
        }
        entity.setTitle(safeTitle);
        entity.setCategory(dto.category().trim().toUpperCase());
        entity.setCategoryId(trimOrNull(dto.categoryId()));
        entity.setSubcategory(trimOrNull(dto.subcategory()));
        entity.setIntakeAnswersJson(trimOrNull(dto.answersJson()));
        entity.setState(dto.state().trim());
        entity.setDistrict(dto.district().trim());
        entity.setBlockTaluka(trimOrNull(dto.blockTaluka()));
        entity.setGramPanchayat(trimOrNull(dto.gramPanchayat()));
        entity.setVillageLocality(dto.villageLocality().trim());
        entity.setDescription(safeDescription);
        entity.setReasonForNeed(safeReason);
        entity.setEstimatedPeopleAffected(dto.estimatedPeopleAffected());
        entity.setLatitude(dto.latitude());
        entity.setLongitude(dto.longitude());
        entity.setCitizenNamePrivate(trimOrNull(dto.citizenNamePrivate()));
        entity.setCitizenContactPrivate(trimOrNull(dto.citizenContactPrivate()));
        entity.setConsentGiven(dto.consentGiven());
        entity.setStatus("SUBMITTED");
        entity.setModerationStatus("PENDING_MODERATION");
        entity.setEligibilityStatus("NOT_ASSESSED");
        entity.setSupportCount(0);

        CitizenDevelopmentRequest saved = clientSubmissionId != null
                ? requestRepository.saveAndFlush(entity)
                : requestRepository.save(entity);

        if (secDesc != null && !"SAFE".equals(secDesc.outcome()) && securityAuditService != null) {
            securityAuditService.recordSecurityEvent(
                    String.join(",", secDesc.attackCategories()),
                    secDesc.severity(),
                    "CITIZEN_INTAKE",
                    secDesc.outcome(),
                    saved.getReferenceId(),
                    String.join(",", secDesc.attemptedActions()),
                    "ALLOW_SANITIZED",
                    "CITIZEN_PUBLIC",
                    "ROLE_GUEST",
                    secDesc.sanitizedExplanation(),
                    dto.description()
            );
        }

        RequestStatusHistory history = new RequestStatusHistory();
        history.setRequestId(saved.getId());
        history.setPreviousStatus(null);
        history.setNewStatus("SUBMITTED");
        history.setChangedByActor("CITIZEN_PUBLIC");
        history.setChangedByRole("ROLE_GUEST");
        history.setReason("Citizen development request submitted; pending moderation and initial review.");
        historyRepository.save(history);

        auditService.recordEvent("CITIZEN_PUBLIC", "ROLE_GUEST", saved.getDistrict(), saved.getState(),
                "CREATE_CITIZEN_REQUEST", "CitizenDevelopmentRequest", saved.getReferenceId(),
                UUID.randomUUID().toString(), "SUCCESS", "SUBMITTED");

        if (grievanceBatchService != null) {
            grievanceBatchService.enrollComplaint(saved);
        }

        var liveDecisionOpt = livePolicyService != null
                ? livePolicyService.tryEvaluateEffectivePolicy(
                        saved.getCategoryId() != null ? saved.getCategoryId() : saved.getCategory(),
                        saved.getBlockTaluka(),
                        saved.getCreatedAt() != null ? saved.getCreatedAt().toLocalDate() : java.time.LocalDate.now(),
                        saved.getIntakeAnswersJson())
                : Optional.<com.nirikshan.policy.dto.PolicyDtos.EffectivePolicyDecision>empty();

        Optional<String> resolvedDept = liveDecisionOpt
                .map(com.nirikshan.policy.dto.PolicyDtos.EffectivePolicyDecision::departmentId);
        if (resolvedDept.isEmpty()) {
            resolvedDept = DepartmentRoutingService.resolveSupportedLegacyDepartmentCode(saved.getCategory());
        }
        if (resolvedDept.isPresent()) {
            String deptCode = resolvedDept.get();
            saved.setAssignedDepartmentCode(deptCode);
            if (saved.getPriorityLevel() == null || saved.getPriorityLevel().isBlank()) {
                saved.setPriorityLevel("MEDIUM");
            }
            if (liveDecisionOpt.isPresent()) {
                var d = liveDecisionOpt.get();
                saved.setPolicyVersionId(d.policyVersionId());
                saved.setAssignedAuthorityRef(d.dutyOfficer());
                saved.setEvidenceMode(d.evidenceMode());
                saved.setEscalationHoursSpec(d.escalationHours());
                if (d.missingOrInvalidFields() != null && !d.missingOrInvalidFields().isEmpty()) {
                    saved.setMissingOrInvalidFields(String.join("|", d.missingOrInvalidFields()));
                }
                if (d.sensitive() || d.identityHiding()) {
                    saved.setConfidential(true);
                    saved.setStatus("HUMAN_REVIEW_REQUIRED");
                    saved.setModerationStatus("MANDATORY_HUMAN_REVIEW");
                }
                OffsetDateTime base = saved.getCreatedAt() != null ? saved.getCreatedAt() : OffsetDateTime.now();
                saved.setResponseDeadlineAt(base.plusDays(d.slaDays()));
                saved.setResolutionTargetAt(base.plusDays(d.slaDays()));
            }
            if (saved.getResponseDeadlineAt() == null) {
                OffsetDateTime now = OffsetDateTime.now();
                saved.setResponseDeadlineAt(now.plusDays(7));
                saved.setResolutionTargetAt(now.plusDays(7));
            }
            saved = requestRepository.save(saved);
            if (departmentRoutingService != null) {
                try {
                    departmentRoutingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                            "REQUEST",
                            saved.getId(),
                            saved.getReferenceId(),
                            saved.getCategory(),
                            saved.getDistrict(),
                            saved.getState(),
                            saved.getBlockTaluka(),
                            saved.getVillageLocality(),
                            saved.getPriorityLevel(),
                            "jan-aavashyakta-intake",
                            "CITIZEN_PUBLIC"
                    ), deptCode);
                } catch (Exception ex) {
                    log.warn("Auto-routing deferred for request {}: {}", saved.getReferenceId(), ex.getMessage());
                }
            }
        }

        return new CitizenRequestCreationResponse(
                saved.getReferenceId(),
                rawTrackingToken,
                saved.getStatus(),
                saved.getModerationStatus(),
                "This is a citizen development demand submitted for consideration. It is not an official MPLADS sanction or guarantee of funding."
        );
    }

    @Transactional(readOnly = true)
    public Optional<CitizenRequestCreationResponse> findIdempotentReplay(String clientSubmissionId) {
        String clean = trimOrNull(clientSubmissionId);
        if (clean == null) return Optional.empty();
        return requestRepository.findByClientSubmissionId(clean).map(this::toIdempotentReplayResponse);
    }

    private CitizenRequestCreationResponse toIdempotentReplayResponse(CitizenDevelopmentRequest existing) {
        return new CitizenRequestCreationResponse(
                existing.getReferenceId(),
                "IDEMPOTENT_REPLAY",
                existing.getStatus(),
                existing.getModerationStatus(),
                "Existing grievance returned for idempotent retry. Original reference number preserved."
        );
    }

    @Transactional(readOnly = true)
    public Page<PublicRequestDto> listPublicApproved(String district, String category, String status, int page, int size) {
        int clampedSize = Math.min(Math.max(size, 1), 50);
        Page<CitizenDevelopmentRequest> results = requestRepository.findPublicApproved(
                blankToNull(district), blankToNull(category), blankToNull(status), PageRequest.of(Math.max(page, 0), clampedSize));
        return results.map(r -> toPublicDto(r, false));
    }

    @Transactional(readOnly = true)
    public PublicRequestDto trackRequest(String referenceId, String trackingToken) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId)
                .orElseThrow(() -> new IllegalArgumentException("Request reference not found."));
        if (trackingToken == null || !sha256(trackingToken.trim()).equals(req.getTrackingTokenHash())) {
            throw new AccessDeniedException("Invalid tracking token for request reference.");
        }
        return toPublicDto(req, true);
    }

    @Transactional
    public SupportResponseDto supportRequest(String referenceId, String supporterFingerprintRaw) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId)
                .orElseThrow(() -> new IllegalArgumentException("Request reference not found."));
        if (!"APPROVED_FOR_PUBLIC".equalsIgnoreCase(req.getModerationStatus())) {
            throw new IllegalStateException("Only moderated and published requests can receive community support.");
        }

        String fingerprintHash = sha256(supporterFingerprintRaw);
        if (supportRepository.existsByRequestIdAndSupporterFingerprintHash(req.getId(), fingerprintHash)) {
            return new SupportResponseDto(
                    req.getReferenceId(),
                    req.getSupportCount(),
                    true,
                    "Duplicate support prevented. Community support does not determine official priority or MPLADS eligibility."
            );
        }

        RequestSupport support = new RequestSupport();
        support.setRequestId(req.getId());
        support.setSupporterFingerprintHash(fingerprintHash);
        supportRepository.save(support);

        req.setSupportCount(req.getSupportCount() + 1);
        requestRepository.save(req);

        return new SupportResponseDto(
                req.getReferenceId(),
                req.getSupportCount(),
                false,
                "Community support recorded. Support count is a civic signal and does not imply official eligibility."
        );
    }

    @Transactional
    public PublicAttachmentDto uploadAttachment(UUID requestId, String attachmentType, MultipartFile file) {
        CitizenDevelopmentRequest req = requestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Request not found: " + requestId));
        try {
            byte[] bytes = file.getBytes();
            FileValidationService.ValidationResult validation = fileValidationService.validate(file.getOriginalFilename(), bytes);
            if (!validation.isValid()) {
                throw new IllegalArgumentException(validation.errorMessage());
            }
            String relativePath = "requests/" + req.getId() + "/" + validation.sha256Digest() + "_" + validation.sanitizedFilename();
            String storageUri = localStorageService.store(relativePath, new java.io.ByteArrayInputStream(bytes)).toString();

            RequestAttachment att = new RequestAttachment();
            att.setRequestId(req.getId());
            att.setAttachmentType(attachmentType != null ? attachmentType.toUpperCase() : "DOCUMENT");
            att.setOriginalFilename(validation.sanitizedFilename());
            att.setStorageUri(storageUri);
            att.setMimeType(validation.detectedFormat());
            att.setFileSizeBytes(validation.sizeBytes());
            att.setSha256Hash(validation.sha256Digest());
            att.setModerationStatus("PENDING_MODERATION");
            RequestAttachment saved = attachmentRepository.save(att);

            return new PublicAttachmentDto(
                    saved.getId(), saved.getAttachmentType(), saved.getOriginalFilename(),
                    saved.getMimeType(), saved.getFileSizeBytes(), saved.getUploadedAt()
            );
        } catch (java.io.IOException e) {
            throw new IllegalStateException("Failed to read uploaded attachment.", e);
        }
    }

    @Transactional(readOnly = true)
    public Page<PublicRequestDto> listForReviewer(ProjectSecurityService.UserGeographicScope scope, String status, int page, int size) {
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks geographic authorization to review citizen requests.");
        }
        String stateFilter = scope.isNationwide() ? null : scope.state();
        String districtFilter = scope.isNationwide() ? null : scope.district();
        return requestRepository.findForJurisdiction(stateFilter, districtFilter, blankToNull(status),
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 50)))
                .map(r -> toPublicDto(r, true));
    }

    @Transactional
    public PublicRequestDto reviewRequest(
            UUID requestId, ProjectSecurityService.UserGeographicScope scope,
            String actorId, ReviewerDecisionDto dto) {
        CitizenDevelopmentRequest req = requireAuthorizedRequest(requestId, scope);
        String nextStatus = dto.newStatus().trim().toUpperCase();
        if (!ALLOWED_STATUSES.contains(nextStatus)) {
            throw new IllegalArgumentException("Unsupported request status: " + nextStatus);
        }
        if (departmentCoordinationService != null
                && Set.of("RESOLVED", "CLOSED", "APPROVED", "COMPLETED").contains(nextStatus)) {
            departmentCoordinationService.assertAllDependenciesCompleted(req.getId());
        }

        String prevStatus = req.getStatus();
        req.setStatus(nextStatus);
        if (dto.moderationStatus() != null && !dto.moderationStatus().isBlank()) {
            req.setModerationStatus(dto.moderationStatus().trim().toUpperCase());
        }
        if (dto.eligibilityStatus() != null && !dto.eligibilityStatus().isBlank()) {
            req.setEligibilityStatus(dto.eligibilityStatus().trim().toUpperCase());
        }
        CitizenDevelopmentRequest saved = requestRepository.save(req);

        RequestReview review = new RequestReview();
        review.setRequestId(saved.getId());
        review.setReviewerId(actorId);
        review.setReviewerRole(scope.primaryRole());
        review.setReviewerDistrict(scope.district());
        review.setDecision(nextStatus);
        review.setEligibilityNote(dto.eligibilityStatus());
        review.setDecisionReason(dto.reason().trim());
        review.setClarificationPrompt(trimOrNull(dto.clarificationPrompt()));
        review.setForwardedToAuthority(trimOrNull(dto.forwardedToAuthority()));
        reviewRepository.save(review);

        RequestStatusHistory history = new RequestStatusHistory();
        history.setRequestId(saved.getId());
        history.setPreviousStatus(prevStatus);
        history.setNewStatus(nextStatus);
        history.setChangedByActor(actorId);
        history.setChangedByRole(scope.primaryRole());
        history.setReason(dto.reason().trim());
        historyRepository.save(history);

        auditService.recordEvent(actorId, scope.primaryRole(), scope.district(), scope.state(),
                "REVIEW_CITIZEN_REQUEST", "CitizenDevelopmentRequest", saved.getReferenceId(),
                UUID.randomUUID().toString(), "SUCCESS", nextStatus);

        return toPublicDto(saved, true);
    }

    @Transactional
    public void recordVerification(
            UUID requestId, ProjectSecurityService.UserGeographicScope scope,
            String actorId, RequestVerificationInputDto dto) {
        CitizenDevelopmentRequest req = requireAuthorizedRequest(requestId, scope);

        RequestVerification verification = new RequestVerification();
        verification.setRequestId(req.getId());
        verification.setVerifierId(actorId);
        verification.setVerifierRole(scope.primaryRole());
        verification.setVerificationOutcome(dto.verificationOutcome().trim().toUpperCase());
        verification.setSiteNotes(dto.siteNotes().trim());
        verification.setVerifiedLatitude(dto.verifiedLatitude());
        verification.setVerifiedLongitude(dto.verifiedLongitude());
        verificationRepository.save(verification);

        String prevStatus = req.getStatus();
        req.setStatus("FIELD_VERIFICATION_COMPLETED");
        requestRepository.save(req);

        RequestStatusHistory history = new RequestStatusHistory();
        history.setRequestId(req.getId());
        history.setPreviousStatus(prevStatus);
        history.setNewStatus("FIELD_VERIFICATION_COMPLETED");
        history.setChangedByActor(actorId);
        history.setChangedByRole(scope.primaryRole());
        history.setReason("Field verification outcome recorded: " + verification.getVerificationOutcome());
        historyRepository.save(history);

        auditService.recordEvent(actorId, scope.primaryRole(), scope.district(), scope.state(),
                "VERIFY_CITIZEN_REQUEST", "CitizenDevelopmentRequest", req.getReferenceId(),
                UUID.randomUUID().toString(), "SUCCESS", "FIELD_VERIFICATION_COMPLETED");
    }

    private CitizenDevelopmentRequest requireAuthorizedRequest(UUID requestId, ProjectSecurityService.UserGeographicScope scope) {
        if (!scope.isAuthorized()) {
            throw new AccessDeniedException("Caller lacks geographic authorization.");
        }
        CitizenDevelopmentRequest req = requestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Citizen request not found: " + requestId));
        if (!scope.isNationwide()) {
            if (scope.state() != null && !scope.state().equalsIgnoreCase(req.getState())) {
                throw new AccessDeniedException("Cross-state access denied.");
            }
            if (scope.district() != null && !scope.district().equalsIgnoreCase(req.getDistrict())) {
                throw new AccessDeniedException("Cross-district access denied.");
            }
        }
        return req;
    }

    private PublicRequestDto toPublicDto(CitizenDevelopmentRequest r, boolean includeAllAttachments) {
        PolicyEvaluationRecord policy = includeAllAttachments && policyEvaluationRepository != null
                ? policyEvaluationRepository.findFirstByTargetEntityTypeAndTargetEntityIdOrderByEvaluatedAtDesc(
                        "REQUEST", r.getId()).orElse(null)
                : null;
        List<RequestAttachment> rawAttachments = includeAllAttachments
                ? attachmentRepository.findByRequestId(r.getId())
                : attachmentRepository.findByRequestIdAndModerationStatus(r.getId(), "APPROVED_FOR_PUBLIC");

        List<PublicAttachmentDto> attachments = rawAttachments.stream()
                .map(a -> new PublicAttachmentDto(
                        a.getId(), a.getAttachmentType(), a.getOriginalFilename(),
                        a.getMimeType(), a.getFileSizeBytes(), a.getUploadedAt()))
                .toList();

        List<RequestStatusHistoryDto> history = historyRepository.findByRequestIdOrderByChangedAtDesc(r.getId()).stream()
                .map(h -> new RequestStatusHistoryDto(
                        h.getPreviousStatus(), h.getNewStatus(), h.getChangedByRole(),
                        com.nirikshan.security.adversarial.AdversarialInputGuard.maskPii(h.getReason()),
                        h.getChangedAt()))
                .toList();

        String viewTitle = includeAllAttachments ? r.getTitle()
                : com.nirikshan.security.adversarial.AdversarialInputGuard.maskPii(r.getTitle());
        String viewDescription = includeAllAttachments ? r.getDescription()
                : com.nirikshan.security.adversarial.AdversarialInputGuard.maskPii(r.getDescription());
        String viewReason = includeAllAttachments ? r.getReasonForNeed()
                : com.nirikshan.security.adversarial.AdversarialInputGuard.maskPii(r.getReasonForNeed());

        return new PublicRequestDto(
                r.getId(),
                r.getReferenceId(),
                viewTitle,
                r.getCategory(),
                includeAllAttachments ? r.getCategoryId() : null,
                includeAllAttachments ? r.getSubcategory() : null,
                includeAllAttachments ? r.getAssignedDepartmentCode() : null,
                includeAllAttachments ? r.getResponseDeadlineAt() : null,
                includeAllAttachments && r.isConfidential(),
                includeAllAttachments ? r.getDuplicateGroupId() : null,
                policy != null ? policy.getConfidence() : null,
                policy != null ? policy.getOutcome() : null,
                policy != null ? policy.getPolicyReason() : null,
                policy != null ? policy.isHumanReviewRequired() : "HUMAN_REVIEW_REQUIRED".equals(r.getStatus()),
                r.getState(),
                r.getDistrict(),
                r.getBlockTaluka(),
                r.getGramPanchayat(),
                r.getVillageLocality(),
                viewDescription,
                viewReason,
                r.getEstimatedPeopleAffected(),
                r.getLatitude(),
                r.getLongitude(),
                r.getStatus(),
                r.getModerationStatus(),
                r.getEligibilityStatus(),
                r.getSupportCount(),
                r.getOfficialMpRecommendationRef(),
                r.getOfficialSanctionOrderId(),
                r.getLinkedProjectId(),
                r.getCreatedAt(),
                r.getUpdatedAt(),
                attachments,
                history
        );
    }

    public record MissingFieldPromptDto(
            String fieldId,
            String prompt,
            String fieldType,
            String constraintExpr
    ) {}

    public record MissingFieldsStatusDto(
            String referenceId,
            String policyVersionId,
            List<String> missingFieldIds,
            List<MissingFieldPromptDto> missingFields,
            String intakeAnswersJson,
            OffsetDateTime createdAt,
            boolean updated
    ) {}

    @Transactional(readOnly = true)
    public MissingFieldsStatusDto getMissingPolicyFields(
            String referenceId, String trackingToken, String citizenSessionToken) {
        CitizenDevelopmentRequest req = loadOwnedRequest(referenceId, trackingToken, citizenSessionToken);
        List<String> missingIds = parsePipeFields(req.getMissingOrInvalidFields());
        List<MissingFieldPromptDto> prompts = resolveMissingFieldPrompts(missingIds);
        return new MissingFieldsStatusDto(
                req.getReferenceId(),
                req.getPolicyVersionId(),
                missingIds,
                prompts,
                req.getIntakeAnswersJson(),
                req.getCreatedAt(),
                false
        );
    }

    @Transactional
    public MissingFieldsStatusDto submitMissingPolicyFields(
            String referenceId, String trackingToken, String citizenSessionToken, String answersJson) {
        CitizenDevelopmentRequest req = loadOwnedRequest(referenceId, trackingToken, citizenSessionToken);
        if (answersJson == null || answersJson.isBlank()) {
            throw new IllegalArgumentException("answersJson is required.");
        }

        String safeAnswers = answersJson.trim();
        if (adversarialInputGuard != null) {
            var guard = adversarialInputGuard.inspect(safeAnswers, "CITIZEN_MISSING_FIELDS", 4000);
            if ("BLOCKED".equals(guard.outcome())) {
                if (securityAuditService != null) {
                    securityAuditService.recordSecurityEvent(
                            String.join(",", guard.attackCategories()), guard.severity(), "CITIZEN_MISSING_FIELDS",
                            "BLOCKED", req.getReferenceId(), String.join(",", guard.attemptedActions()), "DENY",
                            "CITIZEN_OWNER", "ROLE_CITIZEN", guard.sanitizedExplanation(), safeAnswers
                    );
                }
                throw new IllegalArgumentException("Submitted answers rejected by security policy.");
            }
            if (!"SAFE".equals(guard.outcome()) && !guard.sanitizedText().isBlank()) {
                safeAnswers = guard.sanitizedText();
            }
        }

        String mergedAnswers = mergeAnswersJson(req.getIntakeAnswersJson(), safeAnswers);
        if (livePolicyService != null && req.getCategoryId() != null && !req.getCategoryId().isBlank()) {
            var decisionOpt = livePolicyService.tryEvaluateEffectivePolicy(
                    req.getCategoryId(),
                    req.getBlockTaluka(),
                    req.getCreatedAt() != null ? req.getCreatedAt().toLocalDate() : java.time.LocalDate.now(),
                    mergedAnswers
            );
            if (decisionOpt.isPresent()) {
                var d = decisionOpt.get();
                if (d.missingOrInvalidFields() != null && !d.missingOrInvalidFields().isEmpty()) {
                    throw new IllegalArgumentException(
                            "Missing or invalid required policy fields: " + String.join(", ", d.missingOrInvalidFields())
                    );
                }
            }
        }

        String prevMissing = req.getMissingOrInvalidFields();
        req.setIntakeAnswersJson(mergedAnswers);
        req.setMissingOrInvalidFields(null);
        CitizenDevelopmentRequest saved = requestRepository.save(req);

        RequestStatusHistory h = new RequestStatusHistory();
        h.setRequestId(saved.getId());
        h.setPreviousStatus(saved.getStatus());
        h.setNewStatus(saved.getStatus());
        h.setChangedByActor("CITIZEN_OWNER");
        h.setChangedByRole("ROLE_CITIZEN");
        h.setReason("Citizen submitted missing policy schema fields (" + (prevMissing != null ? prevMissing : "supplemental") + ").");
        historyRepository.save(h);

        auditService.recordEvent("CITIZEN_OWNER", "ROLE_CITIZEN", saved.getDistrict(), saved.getState(),
                "SUBMIT_MISSING_POLICY_FIELDS", "CitizenDevelopmentRequest", saved.getReferenceId(),
                UUID.randomUUID().toString(), "SUCCESS", "CLEARED_MISSING_FIELDS");

        return new MissingFieldsStatusDto(
                saved.getReferenceId(),
                saved.getPolicyVersionId(),
                List.of(),
                List.of(),
                saved.getIntakeAnswersJson(),
                saved.getCreatedAt(),
                true
        );
    }

    private CitizenDevelopmentRequest loadOwnedRequest(
            String referenceId, String trackingToken, String citizenSessionToken) {
        if (referenceId == null || referenceId.isBlank()) {
            throw new IllegalArgumentException("Reference ID is required.");
        }
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint reference or tracking token is invalid."));

        boolean authorized = false;
        if (citizenSessionToken != null && !citizenSessionToken.isBlank() && citizenAuthService != null) {
            var accOpt = citizenAuthService.verifySessionToken(citizenSessionToken.trim());
            if (accOpt.isPresent() && accOpt.get().getId().equals(req.getCitizenAccountId())) {
                authorized = true;
            }
        }
        if (!authorized && trackingToken != null && !trackingToken.isBlank() && req.getTrackingTokenHash() != null) {
            byte[] providedHash = sha256(trackingToken.trim()).getBytes(StandardCharsets.US_ASCII);
            byte[] expectedHash = req.getTrackingTokenHash().getBytes(StandardCharsets.US_ASCII);
            if (MessageDigest.isEqual(providedHash, expectedHash)) {
                authorized = true;
            }
        }
        if (!authorized) {
            throw new AccessDeniedException("Only the authenticated grievance owner or valid tracking token holder can update missing policy fields.");
        }
        return req;
    }

    private List<String> parsePipeFields(String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        return java.util.Arrays.stream(raw.split("\\|"))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
    }

    private List<MissingFieldPromptDto> resolveMissingFieldPrompts(List<String> missingIds) {
        if (missingIds.isEmpty()) return List.of();
        java.util.Map<String, MissingFieldPromptDto> byId = new java.util.LinkedHashMap<>();
        if (livePolicyService != null) {
            var schema = livePolicyService.getPublicActiveIntakeSchema();
            if (schema != null && schema.fields() != null) {
                for (var f : schema.fields()) {
                    byId.put(f.fieldId().toLowerCase(java.util.Locale.ROOT),
                            new MissingFieldPromptDto(f.fieldId(), f.prompt(), f.type(), f.constraint()));
                }
            }
        }
        return missingIds.stream()
                .map(id -> byId.getOrDefault(id.toLowerCase(java.util.Locale.ROOT),
                        new MissingFieldPromptDto(id, "Please provide " + id.replace('_', ' '), "text", null)))
                .toList();
    }

    private String mergeAnswersJson(String existingJson, String newJson) {
        ObjectMapper om = objectMapper != null ? objectMapper : new ObjectMapper();
        try {
            java.util.Map<String, Object> merged = new java.util.LinkedHashMap<>();
            if (existingJson != null && !existingJson.isBlank()) {
                merged.putAll(om.readValue(existingJson, new TypeReference<java.util.Map<String, Object>>() {}));
            }
            java.util.Map<String, Object> incoming = om.readValue(newJson, new TypeReference<java.util.Map<String, Object>>() {});
            merged.putAll(incoming);
            return om.writeValueAsString(merged);
        } catch (Exception ex) {
            throw new IllegalArgumentException("Invalid JSON format for answersJson.");
        }
    }

    private static String generateReferenceId(String prefix) {
        return prefix + "-" + Year.now().getValue() + "-" + generateRandomCode(10);
    }

    private static String generateRandomCode(int len) {
        StringBuilder sb = new StringBuilder(len);
        for (int i = 0; i < len; i++) {
            sb.append(ALPHANUM.charAt(RANDOM.nextInt(ALPHANUM.length())));
        }
        return sb.toString();
    }

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static String trimOrNull(String s) {
        return (s == null || s.isBlank()) ? null : s.trim();
    }

    private static String blankToNull(String s) {
        return (s == null || s.isBlank() || "ALL".equalsIgnoreCase(s)) ? null : s.trim();
    }
}
