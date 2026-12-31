package com.nirikshan.citizen.service;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenComplaintPhoto;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.FieldEvidenceAssessment;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenComplaintPhotoRepository;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.FieldEvidenceAssessmentRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.CaseAssignmentRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.List;

/**
 * Extension 04: Before/After Field Evidence Comparison, Anti-Spoofing Checks,
 * and Authorized Human Review Workflow.
 * Reuses VisualEvidenceConsistencyEngine (/ai/agents/compare-evidence) with
 * deterministic local fallback when ai-service is offline.
 */
@Service
public class FieldEvidenceComparisonService {

    private static final Set<String> VALID_REVIEW_DECISIONS = Set.of("APPROVED", "REJECTED", "ADDITIONAL_EVIDENCE_REQUESTED");

    public record PhotoSummaryDto(
            UUID id,
            String fileName,
            String evidencePhase,
            Double latitude,
            Double longitude,
            boolean gpsAvailable,
            OffsetDateTime capturedAt,
            boolean exifTimestampPresent,
            String perceptualHash,
            Double blurScore,
            Double brightnessScore,
            Integer imageWidth,
            Integer imageHeight
    ) {}

    public record EvidenceAssessmentDto(
            UUID id,
            String referenceId,
            String overallStatus,
            String visualComparisonStatus,
            String duplicateReuseStatus,
            String croppedCopyStatus,
            String locationConsistencyStatus,
            String timestampConsistencyStatus,
            String imageQualityStatus,
            String visualChangeSummary,
            List<String> matchedChecks,
            List<String> concernChecks,
            List<String> missingMetadata,
            String explanation,
            boolean additionalEvidenceRequested,
            boolean humanReviewRequired,
            String reviewerDecision,
            String reviewerActor,
            String reviewerNotes,
            OffsetDateTime reviewedAt,
            OffsetDateTime createdAt,
            PhotoSummaryDto beforePhoto,
            PhotoSummaryDto afterPhoto
    ) {}

    private final CitizenDevelopmentRequestRepository requestRepository;
    private final CitizenComplaintPhotoRepository photoRepository;
    private final FieldEvidenceAssessmentRepository assessmentRepository;
    private final RequestStatusHistoryRepository historyRepository;
    private final CaseAssignmentRepository assignmentRepository;
    private final NotificationService notificationService;
    private final AuditService auditService;
    private final RestClient aiRestClient;

    @Autowired
    public FieldEvidenceComparisonService(
            CitizenDevelopmentRequestRepository requestRepository,
            CitizenComplaintPhotoRepository photoRepository,
            FieldEvidenceAssessmentRepository assessmentRepository,
            RequestStatusHistoryRepository historyRepository,
            CaseAssignmentRepository assignmentRepository,
            NotificationService notificationService,
            AuditService auditService,
            RestClient.Builder restClientBuilder,
            @Value("${nirikshan.ai-service.base-url:http://localhost:8000}") String aiBaseUrl) {
        this.requestRepository = requestRepository;
        this.photoRepository = photoRepository;
        this.assessmentRepository = assessmentRepository;
        this.historyRepository = historyRepository;
        this.assignmentRepository = assignmentRepository;
        this.notificationService = notificationService;
        this.auditService = auditService;
        this.aiRestClient = restClientBuilder.baseUrl(aiBaseUrl).build();
    }

    @Transactional
    public EvidenceAssessmentDto compareForAssignment(UUID assignmentId, String actorId, String actorRole, String actorDistrict) {
        CaseAssignment assignment = assignmentRepository.findById(assignmentId)
                .orElseThrow(() -> new IllegalArgumentException("Assignment not found: " + assignmentId));
        if ("ROLE_FIELD_INSPECTOR".equals(actorRole) && !actorId.equals(assignment.getInspectorActorRef())) {
            throw new AccessDeniedException("Inspector is not assigned to this task.");
        }
        CitizenDevelopmentRequest req = requestRepository.findById(assignment.getTargetId())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + assignment.getTargetId()));
        checkJurisdiction(req, actorRole, actorDistrict);

        List<CitizenComplaintPhoto> photos = photoRepository.findByRequestIdOrderByCreatedAtDesc(req.getId());
        UUID afterPhotoId = photos.stream()
                .filter(p -> "AFTER".equalsIgnoreCase(p.getEvidencePhase()))
                .map(CitizenComplaintPhoto::getId)
                .findFirst()
                .orElse(null);

        return compareAndRecord(req.getId(), afterPhotoId, actorId);
    }

    @Transactional
    public EvidenceAssessmentDto compareForRequest(String referenceId, String actorId, String actorRole, String actorDistrict) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));
        checkJurisdiction(req, actorRole, actorDistrict);

        List<CitizenComplaintPhoto> photos = photoRepository.findByRequestIdOrderByCreatedAtDesc(req.getId());
        UUID afterPhotoId = photos.stream()
                .filter(p -> "AFTER".equalsIgnoreCase(p.getEvidencePhase()))
                .map(CitizenComplaintPhoto::getId)
                .findFirst()
                .orElse(null);

        return compareAndRecord(req.getId(), afterPhotoId, actorId);
    }

    @Transactional
    public EvidenceAssessmentDto compareAndRecord(UUID requestId, UUID afterPhotoId, String actorId) {
        CitizenDevelopmentRequest req = requestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + requestId));

        List<CitizenComplaintPhoto> requestPhotos = photoRepository.findByRequestIdOrderByCreatedAtDesc(requestId);
        List<CitizenComplaintPhoto> beforePhotos = requestPhotos.stream()
                .filter(p -> !"AFTER".equalsIgnoreCase(p.getEvidencePhase()))
                .toList();
        CitizenComplaintPhoto afterPhoto = afterPhotoId != null
                ? requestPhotos.stream().filter(p -> p.getId().equals(afterPhotoId)).findFirst().orElse(null)
                : requestPhotos.stream().filter(p -> "AFTER".equalsIgnoreCase(p.getEvidencePhase())).findFirst().orElse(null);

        // Cross-complaint photo pool (bounded to recent 200 photos for reuse/cropped-copy checks)
        List<CitizenComplaintPhoto> otherPhotos = photoRepository.findAll().stream()
                .filter(p -> !p.getRequestId().equals(requestId))
                .limit(200)
                .toList();

        Map<String, Object> result = evaluateViaAiOrFallback(req, beforePhotos, afterPhoto, otherPhotos);

        FieldEvidenceAssessment entity = new FieldEvidenceAssessment();
        entity.setRequestId(req.getId());
        entity.setReferenceId(req.getReferenceId());
        entity.setBeforePhotoId(beforePhotos.isEmpty() ? null : beforePhotos.get(0).getId());
        entity.setAfterPhotoId(afterPhoto != null ? afterPhoto.getId() : null);
        entity.setOverallStatus(str(result.get("overallStatus")));
        entity.setVisualComparisonStatus(str(result.get("visualComparisonStatus")));
        entity.setDuplicateReuseStatus(str(result.get("duplicateReuseStatus")));
        entity.setCroppedCopyStatus(str(result.get("croppedCopyStatus")));
        entity.setLocationConsistencyStatus(str(result.get("locationConsistencyStatus")));
        entity.setTimestampConsistencyStatus(str(result.get("timestampConsistencyStatus")));
        entity.setImageQualityStatus(str(result.get("imageQualityStatus")));
        entity.setVisualChangeSummary(str(result.get("visualChangeSummary")));
        entity.setMatchedChecks(asStringList(result.get("matchedChecks")));
        entity.setConcernChecks(asStringList(result.get("concernChecks")));
        entity.setMissingMetadata(asStringList(result.get("missingMetadata")));
        entity.setExplanation(str(result.get("explanation")));
        entity.setAdditionalEvidenceRequested(Boolean.TRUE.equals(result.get("additionalEvidenceRequested")));
        entity.setHumanReviewRequired(true);
        entity.setReviewerDecision("PENDING");
        entity.setCreatedBy(actorId != null ? actorId : "SYSTEM");
        entity = assessmentRepository.save(entity);

        if ("INCONSISTENT".equals(entity.getOverallStatus()) || "INSUFFICIENT_EVIDENCE".equals(entity.getOverallStatus())) {
            notificationService.sendNotification(
                    "ROLE_DISTRICT_REVIEWER",
                    req.getDistrict(),
                    req.getState(),
                    "Evidence Review Needed: " + req.getReferenceId(),
                    "Field verification evidence requires human review (" + entity.getOverallStatus() + ").",
                    "EVIDENCE_REVIEW_REQUIRED",
                    "HIGH",
                    "notif-ev-" + entity.getId()
            );
        }

        auditService.recordEvent(
                actorId != null ? actorId : "SYSTEM",
                "AI_SYSTEM",
                req.getDistrict(),
                req.getState(),
                "FIELD_EVIDENCE_COMPARED",
                "FieldEvidenceAssessment",
                entity.getId().toString(),
                UUID.randomUUID().toString(),
                entity.getOverallStatus(),
                entity.getExplanation()
        );

        return toDto(entity, beforePhotos.isEmpty() ? null : beforePhotos.get(0), afterPhoto);
    }

    @Transactional(readOnly = true)
    public List<EvidenceAssessmentDto> listAssessmentsForRequest(String referenceId, String actorRole, String actorDistrict) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + referenceId));
        checkJurisdiction(req, actorRole, actorDistrict);

        Map<UUID, CitizenComplaintPhoto> photoMap = new HashMap<>();
        photoRepository.findByRequestIdOrderByCreatedAtDesc(req.getId()).forEach(p -> photoMap.put(p.getId(), p));

        return assessmentRepository.findByRequestIdOrderByCreatedAtDesc(req.getId()).stream()
                .map(a -> toDto(
                        a,
                        a.getBeforePhotoId() != null ? photoMap.get(a.getBeforePhotoId()) : null,
                        a.getAfterPhotoId() != null ? photoMap.get(a.getAfterPhotoId()) : null
                ))
                .toList();
    }

    @Transactional
    public EvidenceAssessmentDto submitReviewerDecision(
            UUID assessmentId,
            String decision,
            String notes,
            String actorId,
            String actorRole,
            String actorDistrict) {
        if (!"ROLE_NIRIKSHAN_ADMIN".equals(actorRole) && !"ROLE_DISTRICT_REVIEWER".equals(actorRole)) {
            throw new AccessDeniedException("Only District Reviewer or Ministry Admin can approve or reject evidence.");
        }
        String normDecision = decision != null ? decision.trim().toUpperCase(Locale.ROOT) : "";
        if (!VALID_REVIEW_DECISIONS.contains(normDecision)) {
            throw new IllegalArgumentException("Invalid reviewer decision: " + decision);
        }

        FieldEvidenceAssessment assessment = assessmentRepository.findById(assessmentId)
                .orElseThrow(() -> new IllegalArgumentException("Evidence assessment not found: " + assessmentId));
        UUID reqId = assessment.getRequestId();
        CitizenDevelopmentRequest req = requestRepository.findById(reqId)
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + reqId));
        checkJurisdiction(req, actorRole, actorDistrict);

        assessment.setReviewerDecision(normDecision);
        assessment.setReviewerActor(actorId);
        assessment.setReviewerNotes(notes != null && !notes.isBlank() ? notes.trim() : normDecision);
        assessment.setReviewedAt(OffsetDateTime.now());
        if ("ADDITIONAL_EVIDENCE_REQUESTED".equals(normDecision)) {
            assessment.setAdditionalEvidenceRequested(true);
        }
        assessment = assessmentRepository.save(assessment);

        RequestStatusHistory hist = new RequestStatusHistory();
        hist.setRequestId(req.getId());
        hist.setPreviousStatus(req.getStatus());
        hist.setNewStatus(req.getStatus());
        hist.setChangedByActor(actorId);
        hist.setChangedByRole(actorRole);
        hist.setReason("Evidence review decision: " + normDecision + (notes != null && !notes.isBlank() ? " — " + notes.trim() : ""));
        historyRepository.save(hist);

        auditService.recordEvent(
                actorId,
                actorRole,
                req.getDistrict(),
                req.getState(),
                "FIELD_EVIDENCE_REVIEWED",
                "FieldEvidenceAssessment",
                assessment.getId().toString(),
                UUID.randomUUID().toString(),
                normDecision,
                hist.getReason()
        );

        CitizenComplaintPhoto before = assessment.getBeforePhotoId() != null
                ? photoRepository.findById(assessment.getBeforePhotoId()).orElse(null) : null;
        CitizenComplaintPhoto after = assessment.getAfterPhotoId() != null
                ? photoRepository.findById(assessment.getAfterPhotoId()).orElse(null) : null;
        return toDto(assessment, before, after);
    }

    /**
     * Reproducible in-memory demonstration using clearly labelled SYNTHETIC DEMO DATA.
     * Never writes synthetic demonstration records into production tables.
     */
    public Map<String, Object> runSyntheticDemoComparison() {
        ImageForensicsExtractor extractor = new ImageForensicsExtractor();

        // Synthetic BEFORE image (dark pothole rectangle on road)
        byte[] beforeBytes = renderSyntheticRoadPng(false, false);
        var beforeForensics = extractor.extract(beforeBytes);

        // Demo Case A: Plausible repair AFTER image (repaired bright surface + distinct scene)
        byte[] afterPlausibleBytes = renderSyntheticRoadPng(true, false);
        var afterPlausibleForensics = extractor.extract(afterPlausibleBytes);

        Map<String, Object> beforeMap = Map.of(
                "fileName", "SYNTHETIC_DEMO_BEFORE_POTHOLE.png",
                "sha256", "demo-sha-before-001",
                "perceptualHash", beforeForensics.perceptualHash(),
                "cropSignature", beforeForensics.cropSignature(),
                "latitude", 19.1383,
                "longitude", 77.3210,
                "capturedAt", "2026-12-28T10:00:00Z"
        );
        Map<String, Object> afterPlausibleMap = Map.of(
                "fileName", "SYNTHETIC_DEMO_AFTER_REPAIRED.png",
                "sha256", "demo-sha-after-plausible-002",
                "perceptualHash", afterPlausibleForensics.perceptualHash(),
                "cropSignature", afterPlausibleForensics.cropSignature(),
                "blurScore", afterPlausibleForensics.blurScore(),
                "brightnessScore", afterPlausibleForensics.brightnessScore(),
                "latitude", 19.1385,
                "longitude", 77.3211,
                "capturedAt", "2026-12-29T11:30:00Z"
        );
        Map<String, Object> caseAResult = evaluateLocally(
                19.1383, 77.3210, OffsetDateTime.of(2026, 12, 28, 9, 0, 0, 0, ZoneOffset.UTC),
                List.of(beforeMap), afterPlausibleMap, List.of()
        );

        // Demo Case B: Reused BEFORE photo submitted as AFTER + distant GPS
        Map<String, Object> afterReusedMap = Map.of(
                "fileName", "SYNTHETIC_DEMO_REUSED_AFTER.png",
                "sha256", "demo-sha-before-001",
                "perceptualHash", beforeForensics.perceptualHash(),
                "cropSignature", beforeForensics.cropSignature(),
                "blurScore", beforeForensics.blurScore(),
                "brightnessScore", beforeForensics.brightnessScore(),
                "latitude", 19.2500,
                "longitude", 77.4500,
                "capturedAt", "2026-12-29T12:00:00Z"
        );
        Map<String, Object> caseBResult = evaluateLocally(
                19.1383, 77.3210, OffsetDateTime.of(2026, 12, 28, 9, 0, 0, 0, ZoneOffset.UTC),
                List.of(beforeMap), afterReusedMap, List.of()
        );

        return Map.of(
                "dataOrigin", "SYNTHETIC_DEMO_DATA",
                "persistedToProduction", false,
                "demoCaseA_plausibleRepair", Map.of(
                        "complaintContext", "SYNTHETIC DEMO: C001 pothole repair in Nanded",
                        "beforePhoto", beforeMap.get("fileName"),
                        "afterPhoto", afterPlausibleMap.get("fileName"),
                        "assessment", caseAResult
                ),
                "demoCaseB_reusedOrMismatched", Map.of(
                        "complaintContext", "SYNTHETIC DEMO: C001 pothole repair in Nanded (reused photo + distant GPS)",
                        "beforePhoto", beforeMap.get("fileName"),
                        "afterPhoto", afterReusedMap.get("fileName"),
                        "assessment", caseBResult
                )
        );
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> evaluateViaAiOrFallback(
            CitizenDevelopmentRequest req,
            List<CitizenComplaintPhoto> beforePhotos,
            CitizenComplaintPhoto afterPhoto,
            List<CitizenComplaintPhoto> otherPhotos) {
        List<Map<String, Object>> beforeList = beforePhotos.stream().map(this::toPhotoPayload).toList();
        Map<String, Object> afterMap = afterPhoto != null ? toPhotoPayload(afterPhoto) : null;
        List<Map<String, Object>> otherList = otherPhotos.stream().map(this::toPhotoPayload).toList();

        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("beforePhotos", beforeList);
            body.put("afterPhoto", afterMap);
            body.put("otherComplaintPhotos", otherList);
            body.put("complaintLatitude", req.getLatitude() != null ? req.getLatitude().doubleValue() : null);
            body.put("complaintLongitude", req.getLongitude() != null ? req.getLongitude().doubleValue() : null);
            body.put("complaintSubmittedAt", req.getCreatedAt() != null ? req.getCreatedAt().toString() : null);

            Map<String, Object> resp = aiRestClient.post()
                    .uri("/api/v1/ai/agents/compare-evidence")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(Map.class);
            if (resp != null && resp.containsKey("overallStatus")) {
                return resp;
            }
        } catch (Exception ignored) {
            // Safe deterministic fallback when ai-service is offline
        }

        return evaluateLocally(
                req.getLatitude() != null ? req.getLatitude().doubleValue() : null,
                req.getLongitude() != null ? req.getLongitude().doubleValue() : null,
                req.getCreatedAt(),
                beforeList,
                afterMap,
                otherList
        );
    }

    private Map<String, Object> evaluateLocally(
            Double complaintLat,
            Double complaintLon,
            OffsetDateTime complaintSubmittedAt,
            List<Map<String, Object>> beforePhotos,
            Map<String, Object> afterPhoto,
            List<Map<String, Object>> otherPhotos) {
        List<String> matched = new ArrayList<>();
        List<String> concerns = new ArrayList<>();
        List<String> missing = new ArrayList<>();

        if (afterPhoto == null) {
            missing.add("AFTER photograph not submitted");
            return mapResult("INSUFFICIENT_EVIDENCE", "INSUFFICIENT_EVIDENCE", "NOT_EVALUATED", "NOT_EVALUATED",
                    "LOCATION_UNAVAILABLE", "TIMESTAMP_MISSING", "INSUFFICIENT_EVIDENCE",
                    "No AFTER photograph was provided for comparison.",
                    matched, concerns, missing,
                    "Additional AFTER photograph evidence is required before comparison can be completed.", true);
        }

        String afterSha = str(afterPhoto.get("sha256")).toLowerCase(Locale.ROOT);
        String afterPhash = str(afterPhoto.get("perceptualHash")).toLowerCase(Locale.ROOT);
        Double afterLat = asDouble(afterPhoto.get("latitude"));
        Double afterLon = asDouble(afterPhoto.get("longitude"));
        OffsetDateTime afterTs = parseTs(afterPhoto.get("capturedAt"));
        Double afterBlur = asDouble(afterPhoto.get("blurScore"));
        Double afterBright = asDouble(afterPhoto.get("brightnessScore"));

        String qualityStatus = "QUALITY_ACCEPTABLE";
        if (afterBlur != null && afterBlur < 4.0) {
            qualityStatus = "UNCLEAR_PHOTO_QUALITY";
            concerns.add(String.format(Locale.ROOT, "AFTER photo appears too blurry for reliable visual inspection (clarity=%.2f).", afterBlur));
        }
        if (afterBright != null) {
            if (afterBright < 35.0) {
                qualityStatus = "UNCLEAR_PHOTO_QUALITY";
                concerns.add(String.format(Locale.ROOT, "AFTER photo appears too dark for clear verification (brightness=%.1f/255).", afterBright));
            } else if (afterBright > 235.0) {
                qualityStatus = "UNCLEAR_PHOTO_QUALITY";
                concerns.add(String.format(Locale.ROOT, "AFTER photo appears overexposed (brightness=%.1f/255).", afterBright));
            }
        }
        if ("QUALITY_ACCEPTABLE".equals(qualityStatus)) {
            matched.add("AFTER photo clarity and lighting are acceptable for inspection.");
        }

        String dupStatus = "NO_REUSE_DETECTED";
        String cropStatus = "NO_CROPPED_COPY_DETECTED";
        List<Map.Entry<Map<String, Object>, String>> pool = new ArrayList<>();
        beforePhotos.forEach(p -> pool.add(Map.entry(p, "BEFORE")));
        otherPhotos.forEach(p -> pool.add(Map.entry(p, "OTHER_COMPLAINT")));

        for (var entry : pool) {
            Map<String, Object> ref = entry.getKey();
            String label = entry.getValue();
            String refSha = str(ref.get("sha256")).toLowerCase(Locale.ROOT);
            String refPhash = str(ref.get("perceptualHash")).toLowerCase(Locale.ROOT);
            String refCrop = str(ref.get("cropSignature"));
            String refName = str(ref.get("fileName"));

            if (!afterSha.isEmpty() && afterSha.equals(refSha)) {
                dupStatus = "REUSED_PHOTO_DETECTED";
                concerns.add("AFTER photo matches exact checksum of " + label + " photo (" + refName + ").");
                break;
            }
            if (hasInformativePhash(afterPhash) && hasInformativePhash(refPhash)) {
                Integer dist = ImageForensicsExtractor.hammingDistance(afterPhash, refPhash);
                if (dist != null && dist <= 4) {
                    dupStatus = "REUSED_PHOTO_DETECTED";
                    concerns.add("AFTER photo is visually identical to " + label + " photo (" + refName + ", pHash distance=" + dist + ").");
                    break;
                }
            }
            if (!refCrop.isEmpty() && hasInformativePhash(afterPhash)) {
                for (String sub : refCrop.split("\\|")) {
                    String subClean = sub.trim().toLowerCase(Locale.ROOT);
                    if (hasInformativePhash(subClean)) {
                        Integer cdist = ImageForensicsExtractor.hammingDistance(afterPhash, subClean);
                        if (cdist != null && cdist <= 6) {
                            cropStatus = "CROPPED_COPY_SUSPECTED";
                            concerns.add("AFTER photo closely matches a cropped/sub-region of " + label + " photo (" + refName + ", distance=" + cdist + ").");
                            break;
                        }
                    }
                }
                if ("CROPPED_COPY_SUSPECTED".equals(cropStatus)) break;
            }
        }
        if ("NO_REUSE_DETECTED".equals(dupStatus)) matched.add("No exact or near-identical photograph reuse detected.");
        if ("NO_CROPPED_COPY_DETECTED".equals(cropStatus)) matched.add("No cropped-copy match detected against prior evidence.");

        String visualStatus;
        String visualSummary;
        if (beforePhotos.isEmpty()) {
            visualStatus = "INSUFFICIENT_EVIDENCE";
            visualSummary = "No original BEFORE photograph was attached; AFTER photograph was evaluated independently.";
            missing.add("Original BEFORE photograph unavailable for side-by-side comparison.");
        } else if (!"NO_REUSE_DETECTED".equals(dupStatus)) {
            visualStatus = "INCONSISTENT";
            visualSummary = "AFTER photograph appears to reuse an earlier photograph rather than showing a new post-repair state.";
        } else if (!"NO_CROPPED_COPY_DETECTED".equals(cropStatus)) {
            visualStatus = "INCONSISTENT";
            visualSummary = "AFTER photograph appears similar to a cropped region of prior evidence; human review required.";
        } else {
            String bPhash = str(beforePhotos.get(0).get("perceptualHash")).toLowerCase(Locale.ROOT);
            Integer dist = ImageForensicsExtractor.hammingDistance(afterPhash, bPhash);
            if (dist != null) {
                visualStatus = "VISUAL_CHANGE_OBSERVED";
                visualSummary = "Visible structural/scene differences detected between BEFORE and AFTER photographs (pHash distance=" + dist + "/64 bits). This indicates visual change, not conclusive proof of repair.";
                matched.add("Visible differences observed between BEFORE and AFTER photographs.");
            } else {
                visualStatus = "POSSIBLE_MATCH";
                visualSummary = "BEFORE and AFTER photographs were compared; perceptual hash metadata was partial.";
            }
        }

        Double targetLat = complaintLat != null ? complaintLat : (beforePhotos.isEmpty() ? null : asDouble(beforePhotos.get(0).get("latitude")));
        Double targetLon = complaintLon != null ? complaintLon : (beforePhotos.isEmpty() ? null : asDouble(beforePhotos.get(0).get("longitude")));
        String locStatus;
        if (afterLat == null || afterLon == null) {
            locStatus = "LOCATION_UNAVAILABLE";
            missing.add("GPS coordinates unavailable on AFTER photograph (not treated as fraud).");
        } else if (targetLat == null || targetLon == null) {
            locStatus = "LOCATION_UNCERTAIN";
            missing.add("Reference complaint/BEFORE GPS coordinates unavailable for distance verification.");
        } else {
            Double meters = ImageForensicsExtractor.haversineMeters(afterLat, afterLon, targetLat, targetLon);
            if (meters == null) {
                locStatus = "LOCATION_UNCERTAIN";
            } else if (meters <= 250.0) {
                locStatus = "LOCATION_CONSISTENT";
                matched.add(String.format(Locale.ROOT, "Reported GPS metadata (not independently verified) is within %.0fm of complaint/BEFORE location.", meters));
            } else if (meters <= 1000.0) {
                locStatus = "LOCATION_UNCERTAIN";
                concerns.add(String.format(Locale.ROOT, "AFTER photo GPS is %.0fm from reference location (moderate offset).", meters));
            } else {
                locStatus = "LOCATION_POTENTIALLY_INCONSISTENT";
                concerns.add(String.format(Locale.ROOT, "AFTER photo GPS is %.0fm away from complaint/BEFORE location (> 1000m).", meters));
            }
        }

        OffsetDateTime beforeTs = beforePhotos.isEmpty() ? null : parseTs(beforePhotos.get(0).get("capturedAt"));
        String tsStatus;
        if (afterTs == null) {
            tsStatus = "TIMESTAMP_MISSING";
            missing.add("EXIF/capture timestamp unavailable on AFTER photograph (not treated as fraud).");
        } else if (afterTs.isAfter(OffsetDateTime.now(ZoneOffset.UTC).plusHours(2))) {
            tsStatus = "TIMESTAMP_POTENTIALLY_INCONSISTENT";
            concerns.add("AFTER photo timestamp is in the future relative to server UTC time.");
        } else if (beforeTs != null && afterTs.isBefore(beforeTs)) {
            tsStatus = "TIMESTAMP_POTENTIALLY_INCONSISTENT";
            concerns.add("AFTER photo timestamp precedes BEFORE photo timestamp.");
        } else if (complaintSubmittedAt != null && afterTs.isBefore(complaintSubmittedAt.minusDays(1))) {
            tsStatus = "TIMESTAMP_POTENTIALLY_INCONSISTENT";
            concerns.add("AFTER photo timestamp predates original complaint submission.");
        } else {
            tsStatus = "TIMESTAMP_CONSISTENT";
            matched.add("AFTER photo timestamp is chronologically consistent.");
        }

        boolean addEv = "UNCLEAR_PHOTO_QUALITY".equals(qualityStatus) || beforePhotos.isEmpty();
        String overall;
        String explanation;
        if (!"NO_REUSE_DETECTED".equals(dupStatus)
                || !"NO_CROPPED_COPY_DETECTED".equals(cropStatus)
                || "LOCATION_POTENTIALLY_INCONSISTENT".equals(locStatus)
                || "TIMESTAMP_POTENTIALLY_INCONSISTENT".equals(tsStatus)) {
            overall = "INCONSISTENT";
            addEv = true;
            explanation = "Submitted AFTER evidence raised consistency concerns (" + String.join("; ", concerns)
                    + "). Evidence requires authorized human review; automated checks do not establish fraud.";
        } else if ("UNCLEAR_PHOTO_QUALITY".equals(qualityStatus)) {
            overall = "INSUFFICIENT_EVIDENCE";
            explanation = "Submitted AFTER photograph is unclear (" + String.join("; ", concerns)
                    + "). Please submit an additional clear photograph for human review.";
        } else if (beforePhotos.isEmpty() || "LOCATION_UNAVAILABLE".equals(locStatus) || "LOCATION_UNCERTAIN".equals(locStatus) || "TIMESTAMP_MISSING".equals(tsStatus)) {
            overall = beforePhotos.isEmpty() ? "HUMAN_REVIEW_REQUIRED" : "POSSIBLE_MATCH";
            explanation = "Evidence appears plausible based on available checks, though some metadata is missing/uncertain. Authorized human reviewer confirmation is required.";
        } else {
            overall = "MATCHED";
            explanation = "Evidence appears consistent across visual change, location, timestamp, and clarity checks. Human officer confirmation is still required to verify repair completion.";
        }

        return mapResult(overall, visualStatus, dupStatus, cropStatus, locStatus, tsStatus, qualityStatus,
                visualSummary, matched, concerns, missing, explanation, addEv);
    }

    private static boolean hasInformativePhash(String hex) {
        if (hex == null || hex.length() != 16) return false;
        try {
            long val = Long.parseUnsignedLong(hex, 16);
            int bits = Long.bitCount(val);
            return bits >= 4 && bits <= 60;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private static Map<String, Object> mapResult(
            String overall, String visual, String dup, String crop, String loc, String ts, String qual,
            String visualSummary, List<String> matched, List<String> concerns, List<String> missing,
            String explanation, boolean additionalRequested) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("overallStatus", overall);
        m.put("visualComparisonStatus", visual);
        m.put("duplicateReuseStatus", dup);
        m.put("croppedCopyStatus", crop);
        m.put("locationConsistencyStatus", loc);
        m.put("timestampConsistencyStatus", ts);
        m.put("imageQualityStatus", qual);
        m.put("visualChangeSummary", visualSummary);
        m.put("matchedChecks", matched);
        m.put("concernChecks", concerns);
        m.put("missingMetadata", missing);
        m.put("explanation", explanation);
        m.put("additionalEvidenceRequested", additionalRequested);
        m.put("humanReviewRequired", true);
        return m;
    }

    private Map<String, Object> toPhotoPayload(CitizenComplaintPhoto p) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", p.getId().toString());
        m.put("fileName", p.getFileName());
        m.put("sha256", p.getSha256Checksum());
        m.put("perceptualHash", p.getPerceptualHash());
        m.put("cropSignature", p.getCropSignature());
        m.put("blurScore", p.getBlurScore());
        m.put("brightnessScore", p.getBrightnessScore());
        m.put("latitude", p.getLatitude());
        m.put("longitude", p.getLongitude());
        m.put("capturedAt", p.getCapturedAt() != null ? p.getCapturedAt().toString() : null);
        return m;
    }

    private EvidenceAssessmentDto toDto(FieldEvidenceAssessment a, CitizenComplaintPhoto before, CitizenComplaintPhoto after) {
        return new EvidenceAssessmentDto(
                a.getId(), a.getReferenceId(), a.getOverallStatus(), a.getVisualComparisonStatus(),
                a.getDuplicateReuseStatus(), a.getCroppedCopyStatus(), a.getLocationConsistencyStatus(),
                a.getTimestampConsistencyStatus(), a.getImageQualityStatus(), a.getVisualChangeSummary(),
                a.getMatchedChecks(), a.getConcernChecks(), a.getMissingMetadata(), a.getExplanation(),
                a.isAdditionalEvidenceRequested(), a.isHumanReviewRequired(), a.getReviewerDecision(),
                a.getReviewerActor(), a.getReviewerNotes(), a.getReviewedAt(), a.getCreatedAt(),
                toSummary(before), toSummary(after)
        );
    }

    private PhotoSummaryDto toSummary(CitizenComplaintPhoto p) {
        if (p == null) return null;
        return new PhotoSummaryDto(
                p.getId(), p.getFileName(), p.getEvidencePhase(), p.getLatitude(), p.getLongitude(),
                p.isGpsAvailable(), p.getCapturedAt(), p.isExifTimestampPresent(), p.getPerceptualHash(),
                p.getBlurScore(), p.getBrightnessScore(), p.getImageWidth(), p.getImageHeight()
        );
    }

    private void checkJurisdiction(CitizenDevelopmentRequest req, String role, String district) {
        if ("ROLE_GUEST".equals(role)) {
            throw new AccessDeniedException("Citizens cannot access internal evidence verification assessments.");
        }
        if (("ROLE_DISTRICT_REVIEWER".equals(role) || "ROLE_FIELD_INSPECTOR".equals(role))
                && district != null && !district.isBlank()) {
            String reqDist = req.getDistrict() != null ? req.getDistrict().trim().toLowerCase() : "";
            String userDist = district.trim().toLowerCase();
            if (!reqDist.equals(userDist) && !reqDist.contains(userDist)) {
                throw new AccessDeniedException("Cross-district evidence access denied for " + req.getDistrict());
            }
        }
    }

    private static byte[] renderSyntheticRoadPng(boolean repaired, boolean dark) {
        BufferedImage img = new BufferedImage(120, 90, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        if (dark) {
            g.setColor(new Color(10, 10, 12));
            g.fillRect(0, 0, 120, 90);
        } else if (!repaired) {
            // Road with dark pothole & cracks
            g.setColor(new Color(110, 115, 120));
            g.fillRect(0, 0, 120, 90);
            g.setColor(new Color(28, 22, 18));
            g.fillOval(30, 25, 60, 42);
            g.setColor(new Color(70, 60, 50));
            g.drawLine(10, 15, 110, 75);
        } else {
            // Repaired asphalt road with crisp curb, aggregate texture, and white lane markings
            g.setPaint(new GradientPaint(120, 0, new Color(185, 195, 205), 0, 90, new Color(125, 138, 150)));
            g.fillRect(0, 0, 120, 90);
            g.setColor(new Color(40, 110, 80));
            for (int x = 4; x < 116; x += 16) {
                g.fillRect(x, 0, 9, 18);
                g.fillRect(x, 72, 9, 18);
            }
            g.setColor(Color.WHITE);
            g.fillRect(10, 38, 35, 10);
            g.fillRect(70, 38, 35, 10);
            g.setColor(new Color(65, 72, 80));
            for (int y = 24; y < 68; y += 10) {
                for (int x = 6; x < 114; x += 14) {
                    g.fillRect(x, y, 3, 2);
                }
            }
        }
        g.dispose();
        try (ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            ImageIO.write(img, "png", baos);
            return baos.toByteArray();
        } catch (Exception e) {
            return new byte[0];
        }
    }

    @SuppressWarnings("unchecked")
    private static List<String> asStringList(Object obj) {
        if (obj instanceof List<?> list) {
            return list.stream().map(String::valueOf).toList();
        }
        return List.of();
    }

    private static Double asDouble(Object obj) {
        if (obj instanceof Number n) return n.doubleValue();
        return null;
    }

    private static OffsetDateTime parseTs(Object obj) {
        if (obj == null) return null;
        try {
            return OffsetDateTime.parse(String.valueOf(obj));
        } catch (Exception e) {
            return null;
        }
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }
}
