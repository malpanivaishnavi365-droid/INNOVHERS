package com.nirikshan.batch;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenComplaintPhoto;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.DuplicateIssueGroup;
import com.nirikshan.citizen.entity.RequestAttachment;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenComplaintPhotoRepository;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.DuplicateIssueGroupRepository;
import com.nirikshan.citizen.repository.RequestAttachmentRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.DepartmentRoutingService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Manages automatic 7-day Jan Aavashyakta complaint batching, private temporary CSV file
 * generation, batch rollover, FastAPI AI batch processing, and category-wise inspector routing.
 */
@Service
public class GrievanceBatchService {

    private static final Logger log = LoggerFactory.getLogger(GrievanceBatchService.class);

    private final GrievanceBatchRepository batchRepository;
    private final GrievanceBatchItemRepository itemRepository;
    private final CitizenDevelopmentRequestRepository requestRepository;
    private final RequestAttachmentRepository attachmentRepository;
    private final CitizenComplaintPhotoRepository photoRepository;
    private final DuplicateIssueGroupRepository duplicateGroupRepository;
    private final RequestStatusHistoryRepository historyRepository;
    private final DepartmentRoutingService departmentRoutingService;
    private final NotificationService notificationService;
    private final AuditService auditService;
    private final RestClient aiRestClient;
    private final Path storageDir;

    @Autowired
    public GrievanceBatchService(
            GrievanceBatchRepository batchRepository,
            GrievanceBatchItemRepository itemRepository,
            CitizenDevelopmentRequestRepository requestRepository,
            RequestAttachmentRepository attachmentRepository,
            CitizenComplaintPhotoRepository photoRepository,
            DuplicateIssueGroupRepository duplicateGroupRepository,
            RequestStatusHistoryRepository historyRepository,
            @Autowired(required = false) DepartmentRoutingService departmentRoutingService,
            NotificationService notificationService,
            AuditService auditService,
            RestClient.Builder restClientBuilder,
            @Value("${nirikshan.ai-service.base-url:http://localhost:8000}") String aiBaseUrl,
            @Value("${nirikshan.batch.storage-dir:storage/grievance-batches}") String storageDirPath) {
        this.batchRepository = batchRepository;
        this.itemRepository = itemRepository;
        this.requestRepository = requestRepository;
        this.attachmentRepository = attachmentRepository;
        this.photoRepository = photoRepository;
        this.duplicateGroupRepository = duplicateGroupRepository;
        this.historyRepository = historyRepository;
        this.departmentRoutingService = departmentRoutingService;
        this.notificationService = notificationService;
        this.auditService = auditService;
        this.aiRestClient = restClientBuilder.baseUrl(aiBaseUrl).build();
        this.storageDir = Paths.get(storageDirPath).toAbsolutePath().normalize();
    }

    @Transactional
    public synchronized GrievanceBatch getOrCreateActiveBatch() {
        return batchRepository.findFirstByStatusOrderByBatchNumberDesc("COLLECTING")
                .orElseGet(this::createNextCollectingBatch);
    }

    private GrievanceBatch createNextCollectingBatch() {
        int nextNum = batchRepository.findTopByOrderByBatchNumberDesc()
                .map(b -> b.getBatchNumber() + 1)
                .orElse(1);
        String code = String.format("BATCH-%03d", nextNum);
        OffsetDateTime now = OffsetDateTime.now();

        GrievanceBatch batch = new GrievanceBatch();
        batch.setBatchNumber(nextNum);
        batch.setBatchCode(code);
        batch.setPeriodStart(now);
        batch.setPeriodEnd(now.plusDays(7));
        batch.setStatus("COLLECTING");
        batch.setRecordCount(0);
        batch.setProcessedCount(0);
        batch.setRetryCount(0);
        batch.setFileFormat("CSV");

        Path filePath = storageDir.resolve(code + ".csv");
        batch.setTempFilePath(filePath.toString());
        GrievanceBatch saved = batchRepository.save(batch);
        writeBatchCsvFile(saved, List.of());

        auditService.recordEvent("SYSTEM_BATCH_SCHEDULER", "SYSTEM", null, null,
                "GRIEVANCE_BATCH_CREATED", "GrievanceBatch", code, saved.getId().toString(),
                "SUCCESS", "Created 7-day collection batch " + code);
        return saved;
    }

    /**
     * Automatically enrolls a submitted Jan Aavashyakta complaint into the currently active 7-day batch,
     * updates the private temporary CSV file, and triggers immediate AI routing if urgent (CRITICAL/HIGH).
     */
    @Transactional
    public GrievanceBatchItem enrollComplaint(CitizenDevelopmentRequest req) {
        if (req == null || req.getId() == null) {
            throw new IllegalArgumentException("CitizenDevelopmentRequest must be persisted before batch enrollment.");
        }
        Optional<GrievanceBatchItem> existing = itemRepository.findByRequestId(req.getId());
        if (existing.isPresent()) {
            return existing.get();
        }

        GrievanceBatch activeBatch = getOrCreateActiveBatch();
        GrievanceBatchItem item = new GrievanceBatchItem();
        item.setBatchId(activeBatch.getId());
        item.setRequestId(req.getId());
        item.setReferenceId(req.getReferenceId());
        item = itemRepository.save(item);

        req.setBatchId(activeBatch.getId());
        if ("SUBMITTED".equalsIgnoreCase(req.getStatus()) || "RECEIVED".equalsIgnoreCase(req.getStatus())) {
            recordStatusTransition(req, "ADDED_TO_BATCH", "SYSTEM_BATCH",
                    "Complaint added to 7-day processing batch " + activeBatch.getBatchCode());
        }
        requestRepository.save(req);

        refreshBatchFile(activeBatch);

        // Urgent complaints must not wait 7 days for normal batch processing
        String priority = req.getPriorityLevel() != null ? req.getPriorityLevel().toUpperCase(Locale.ROOT) : "NORMAL";
        if ("CRITICAL".equals(priority) || "HIGH".equals(priority)) {
            processSingleUrgentComplaint(req, item);
        }

        return item;
    }

    @Transactional
    public void refreshBatchFile(GrievanceBatch batch) {
        List<GrievanceBatchItem> items = itemRepository.findByBatchIdOrderByIncludedAtAsc(batch.getId());
        List<UUID> reqIds = items.stream().map(GrievanceBatchItem::getRequestId).toList();
        Map<UUID, CitizenDevelopmentRequest> reqMap = requestRepository.findAllById(reqIds).stream()
                .collect(Collectors.toMap(CitizenDevelopmentRequest::getId, r -> r));

        List<CitizenDevelopmentRequest> ordered = items.stream()
                .map(i -> reqMap.get(i.getRequestId()))
                .filter(Objects::nonNull)
                .toList();

        String checksum = writeBatchCsvFile(batch, ordered);
        batch.setRecordCount(ordered.size());
        batch.setFileChecksum(checksum);
        batchRepository.save(batch);
    }

    /**
     * Closes the specified collecting batch, finalizes its temporary file, immediately creates
     * the next 7-day batch so citizen submissions never interrupt, and runs AI + inspector routing.
     */
    @Transactional
    public GrievanceBatch closeBatchAndStartNext(UUID batchId) {
        GrievanceBatch batch = batchRepository.findById(batchId)
                .orElseThrow(() -> new IllegalArgumentException("Batch not found: " + batchId));

        if (!"COLLECTING".equalsIgnoreCase(batch.getStatus())) {
            return batch;
        }

        batch.setStatus("PROCESSING");
        batch.setClosedAt(OffsetDateTime.now());
        refreshBatchFile(batch);
        batchRepository.save(batch);

        // Immediately start next 7-day batch so submissions continue uninterrupted
        createNextCollectingBatch();

        return processClosedBatch(batch.getId());
    }

    /**
     * Reads the finalized batch file/records, invokes FastAPI batch grievance AI processor,
     * preserves every original complaint reference ID, groups duplicates, and routes to inspectors.
     */
    @Transactional
    public GrievanceBatch processClosedBatch(UUID batchId) {
        GrievanceBatch batch = batchRepository.findById(batchId)
                .orElseThrow(() -> new IllegalArgumentException("Batch not found: " + batchId));

        if ("PROCESSED".equalsIgnoreCase(batch.getStatus())) {
            return batch;
        }

        List<GrievanceBatchItem> items = itemRepository.findByBatchIdOrderByIncludedAtAsc(batch.getId());
        if (items.isEmpty()) {
            batch.setStatus("PROCESSED");
            batch.setProcessedCount(0);
            batch.setProcessedAt(OffsetDateTime.now());
            batch.setLastError(null);
            return batchRepository.save(batch);
        }

        // Recover file if missing or corrupted
        if (batch.getTempFilePath() == null || !Files.exists(Paths.get(batch.getTempFilePath()))) {
            log.warn("Batch file missing for {}; regenerating from PostgreSQL source of truth.", batch.getBatchCode());
            refreshBatchFile(batch);
        }

        try {
            List<Map<String, Object>> payloadRecords = readBatchPayloadFromFileOrDb(batch, items);
            Map<String, Object> aiRequest = Map.of(
                    "batchCode", batch.getBatchCode(),
                    "records", payloadRecords
            );

            Map<String, Object> aiResponse = aiRestClient.post()
                    .uri("/api/v1/ai/grievances/process-batch")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(aiRequest)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});

            if (aiResponse == null) {
                throw new IllegalStateException("Empty response from AI batch grievance processor.");
            }

            @SuppressWarnings("unchecked")
            List<Map<String, Object>> results = (List<Map<String, Object>>) aiResponse.getOrDefault("results", List.of());
            Map<String, Map<String, Object>> resultByRef = results.stream()
                    .collect(Collectors.toMap(
                            r -> String.valueOf(r.getOrDefault("referenceId", "")),
                            r -> r,
                            (a, b) -> a
                    ));

            Map<UUID, CitizenDevelopmentRequest> reqMap = requestRepository.findAllById(
                    items.stream().map(GrievanceBatchItem::getRequestId).toList()
            ).stream().collect(Collectors.toMap(CitizenDevelopmentRequest::getId, r -> r));

            int processed = 0;
            for (GrievanceBatchItem item : items) {
                if (item.isAiProcessed()) {
                    processed++;
                    continue;
                }
                CitizenDevelopmentRequest req = reqMap.get(item.getRequestId());
                Map<String, Object> res = resultByRef.get(item.getReferenceId());
                if (req == null || res == null) continue;

                applyAiResultAndRoute(req, item, res);
                processed++;
            }

            batch.setStatus("PROCESSED");
            batch.setProcessedCount(processed);
            batch.setProcessedAt(OffsetDateTime.now());
            batch.setLastError(null);
            batchRepository.save(batch);

            auditService.recordEvent("SYSTEM_BATCH_AI", "AI_SYSTEM", null, null,
                    "GRIEVANCE_BATCH_PROCESSED", "GrievanceBatch", batch.getBatchCode(),
                    batch.getId().toString(), "SUCCESS",
                    "Processed " + processed + " complaints in batch " + batch.getBatchCode());
            return batch;
        } catch (Exception ex) {
            log.error("Batch {} AI processing failed (will retry): {}", batch.getBatchCode(), ex.getMessage(), ex);
            batch.setStatus("FAILED_RETRY_PENDING");
            batch.setRetryCount(batch.getRetryCount() + 1);
            batch.setLastError(ex.getMessage());
            return batchRepository.save(batch);
        }
    }

    private void processSingleUrgentComplaint(CitizenDevelopmentRequest req, GrievanceBatchItem item) {
        try {
            Map<String, Object> aiRequest = Map.of(
                    "batchCode", "URGENT-" + req.getReferenceId(),
                    "records", List.of(toAiRecord(req))
            );
            Map<String, Object> aiResponse = aiRestClient.post()
                    .uri("/api/v1/ai/grievances/process-batch")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(aiRequest)
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            if (aiResponse != null) {
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> results = (List<Map<String, Object>>) aiResponse.getOrDefault("results", List.of());
                if (!results.isEmpty()) {
                    applyAiResultAndRoute(req, item, results.get(0));
                    return;
                }
            }
        } catch (Exception e) {
            log.warn("Immediate AI enrichment unavailable for urgent complaint {}; routing deterministically: {}",
                    req.getReferenceId(), e.getMessage());
        }
        // Fallback deterministic routing for urgent complaint so it never waits 7 days
        routeRequestToInspector(req, item, req.getCategory(), req.getPriorityLevel(), req.isConfidential(),
                "Immediate urgent complaint routing (bypassed 7-day wait).",
                DepartmentRoutingService.resolveSupportedLegacyDepartmentCode(req.getCategory()).orElse(null));
    }

    private void applyAiResultAndRoute(CitizenDevelopmentRequest req, GrievanceBatchItem item, Map<String, Object> res) {
        String aiCat = String.valueOf(res.getOrDefault("category", req.getCategory()));
        String aiValidation = String.valueOf(res.getOrDefault("validationStatus", "VALID"));
        String aiPriority = String.valueOf(res.getOrDefault("priority", req.getPriorityLevel()));
        boolean sensitive = Boolean.parseBoolean(String.valueOf(res.getOrDefault("sensitive", req.isConfidential())));
        String requestedDept = String.valueOf(res.getOrDefault("recommendedDepartment", ""));
        String dept = DepartmentRoutingService.resolveSupportedLegacyDepartmentCode(requestedDept).orElse("UNRESOLVED");
        String dupGroupCode = res.get("duplicateGroupCode") != null ? String.valueOf(res.get("duplicateGroupCode")) : null;
        String summary = String.valueOf(res.getOrDefault("summary", ""));

        item.setAiProcessed(true);
        item.setAiCategory(aiCat);
        item.setAiValidationStatus(aiValidation);
        item.setAiPriority(aiPriority);
        item.setAiSensitivityFlag(sensitive);
        item.setAiDuplicateGroupCode(dupGroupCode);
        item.setAiRecommendedDepartment(dept);
        item.setAiSummary(summary);

        if (aiCat != null && !aiCat.isBlank() && !"OTHER".equalsIgnoreCase(aiCat)) {
            req.setCategory(aiCat);
        }
        req.setValidationStatus(aiValidation);
        req.setPriorityLevel(aiPriority);
        req.setConfidential(sensitive);
        req.setAssignedDepartmentCode("UNRESOLVED".equals(dept) ? null : dept);
        req.setAiVerificationSummary(summary);

        if (dupGroupCode != null && !dupGroupCode.isBlank()) {
            DuplicateIssueGroup group = duplicateGroupRepository.findByGroupCode(dupGroupCode).orElseGet(() -> {
                DuplicateIssueGroup g = new DuplicateIssueGroup();
                g.setGroupCode(dupGroupCode);
                g.setCategory(req.getCategory());
                g.setDistrict(req.getDistrict());
                g.setVillageLocality(req.getVillageLocality());
                g.setCanonicalTitle(req.getTitle());
                g.setMemberCount(1);
                return duplicateGroupRepository.save(g);
            });
            req.setDuplicateGroupId(group.getId());
        }

        recordStatusTransition(req, "AI_VERIFIED", "AI_SYSTEM", summary);

        if ("INVALID_SPAM".equalsIgnoreCase(aiValidation)
                || "INVALID_TEST".equalsIgnoreCase(aiValidation)
                || "INVALID_GIBBERISH".equalsIgnoreCase(aiValidation)) {
            recordStatusTransition(req, "UNDER_REVIEW", "AI_SYSTEM",
                    "Flagged by AI validation (" + aiValidation + ") for human review.");
            item.setRoutingStatus("HUMAN_REVIEW_REQUIRED");
            item.setRoutingReason("Invalid/meaningless complaint flagged for review.");
            itemRepository.save(item);
            requestRepository.save(req);
            return;
        }

        if (sensitive) {
            recordStatusTransition(req, "UNDER_REVIEW", "AI_POLICY_GATE",
                    "Sensitive complaint held for District Reviewer human gate.");
            item.setRoutingStatus("HUMAN_REVIEW_REQUIRED");
            item.setRoutingReason("Sensitive complaint routed to District Reviewer first.");
            notificationService.sendNotification(
                    "ROLE_DISTRICT_REVIEWER", req.getDistrict(), req.getState(),
                    "Sensitive Grievance Requires Review: " + req.getReferenceId(),
                    "AI batch verification flagged " + req.getReferenceId() + " as sensitive.",
                    "SENSITIVE_GRIEVANCE", "HIGH", "sens-" + req.getReferenceId());
            itemRepository.save(item);
            requestRepository.save(req);
            return;
        }

        if ("UNRESOLVED".equals(dept)) {
            recordStatusTransition(req, "UNDER_REVIEW", "AI_POLICY_GATE",
                    "AI did not resolve a supported legacy department; retained for authorized human routing.");
            item.setRoutingStatus("HUMAN_REVIEW_REQUIRED");
            item.setRoutingReason("Department was not resolved; no fallback route was applied.");
            itemRepository.save(item);
            requestRepository.save(req);
            return;
        }

        routeRequestToInspector(req, item, req.getCategory(), aiPriority, false, summary, dept);
    }

    private void routeRequestToInspector(
            CitizenDevelopmentRequest req,
            GrievanceBatchItem item,
            String category,
            String priority,
            boolean sensitive,
            String summary,
            String validatedDepartmentCode) {
        if (departmentRoutingService == null || sensitive) {
            return;
        }
        String departmentCode = DepartmentRoutingService.resolveSupportedLegacyDepartmentCode(validatedDepartmentCode)
                .orElse(null);
        if (departmentCode == null) {
            item.setRoutingStatus("HUMAN_REVIEW_REQUIRED");
            item.setRoutingReason("No supported department code resolved; no fallback route was applied.");
            itemRepository.save(item);
            return;
        }
        CaseAssignment assignment = departmentRoutingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                "CITIZEN_REQUEST",
                req.getId(),
                req.getReferenceId(),
                category,
                req.getDistrict(),
                req.getState(),
                req.getBlockTaluka(),
                req.getVillageLocality(),
                priority,
                "ai-batch-orchestrator",
                "AI_SYSTEM"
        ), departmentCode);

        item.setRoutedInspectorRef(assignment.getInspectorActorRef());
        item.setRoutingStatus(assignment.getStatus());
        item.setRoutingReason(assignment.getRoutingReason());
        itemRepository.save(item);

        String deptCode = assignment.getDepartment() != null
                ? assignment.getDepartment().getCode()
                : departmentCode;
        if (DepartmentRoutingService.STATUS_ASSIGNED.equals(assignment.getStatus())) {
            req.setAssignedDepartmentCode(deptCode);
            req.setAssignedAuthorityRef(assignment.getInspectorActorRef());
            req.setRoutedInspectorRef(assignment.getInspectorActorRef());
            recordStatusTransition(req, "ASSIGNED_TO_INSPECTOR", "SYSTEM_ROUTING",
                    "Auto-assigned to " + deptCode + " inspector (" + assignment.getInspectorActorRef() + ").");
        } else {
            req.setAssignedDepartmentCode(deptCode);
            recordStatusTransition(req, "UNDER_REVIEW", "SYSTEM_ROUTING",
                    "Placed in routing exception queue: " + assignment.getRoutingReason());
        }
        requestRepository.save(req);
    }

    private void recordStatusTransition(CitizenDevelopmentRequest req, String newStatus, String role, String reason) {
        String prev = req.getStatus();
        req.setStatus(newStatus);
        RequestStatusHistory h = new RequestStatusHistory();
        h.setRequestId(req.getId());
        h.setPreviousStatus(prev);
        h.setNewStatus(newStatus);
        h.setChangedByActor(role);
        h.setChangedByRole(role);
        h.setReason(reason);
        historyRepository.save(h);
    }

    private List<Map<String, Object>> readBatchPayloadFromFileOrDb(GrievanceBatch batch, List<GrievanceBatchItem> items) {
        List<UUID> reqIds = items.stream().map(GrievanceBatchItem::getRequestId).toList();
        Map<UUID, CitizenDevelopmentRequest> reqMap = requestRepository.findAllById(reqIds).stream()
                .collect(Collectors.toMap(CitizenDevelopmentRequest::getId, r -> r));
        return items.stream()
                .map(i -> reqMap.get(i.getRequestId()))
                .filter(Objects::nonNull)
                .map(this::toAiRecord)
                .toList();
    }

    private Map<String, Object> toAiRecord(CitizenDevelopmentRequest r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("referenceId", r.getReferenceId());
        m.put("title", r.getTitle());
        m.put("category", r.getCategory());
        m.put("description", r.getDescription());
        m.put("reasonForNeed", r.getReasonForNeed());
        m.put("state", r.getState());
        m.put("district", r.getDistrict());
        m.put("blockTaluka", r.getBlockTaluka());
        m.put("villageLocality", r.getVillageLocality());
        m.put("latitude", r.getLatitude());
        m.put("longitude", r.getLongitude());
        m.put("priorityLevel", r.getPriorityLevel());
        m.put("submittedAt", r.getCreatedAt() != null ? r.getCreatedAt().toString() : "");
        return m;
    }

    private String writeBatchCsvFile(GrievanceBatch batch, List<CitizenDevelopmentRequest> rows) {
        try {
            Files.createDirectories(storageDir);
            Path target = storageDir.resolve(batch.getBatchCode() + ".csv");
            Path tmp = storageDir.resolve(batch.getBatchCode() + ".csv.tmp");

            StringBuilder sb = new StringBuilder();
            sb.append("reference_id,citizen_name,citizen_contact,category,title,description,reason_for_need,state,district,block_taluka,village_locality,latitude,longitude,evidence_refs,submitted_at,priority_level\n");
            for (CitizenDevelopmentRequest r : rows) {
                List<String> evidenceRefs = new ArrayList<>();
                for (RequestAttachment a : attachmentRepository.findByRequestId(r.getId())) {
                    evidenceRefs.add(a.getStorageUri() != null ? a.getStorageUri() : a.getOriginalFilename());
                }
                for (CitizenComplaintPhoto p : photoRepository.findByRequestIdOrderByCreatedAtDesc(r.getId())) {
                    evidenceRefs.add(p.getStoragePath() != null ? p.getStoragePath() : p.getFileName());
                }
                sb.append(csv(r.getReferenceId())).append(',')
                  .append(csv(r.getCitizenNamePrivate())).append(',')
                  .append(csv(r.getCitizenContactPrivate())).append(',')
                  .append(csv(r.getCategory())).append(',')
                  .append(csv(r.getTitle())).append(',')
                  .append(csv(r.getDescription())).append(',')
                  .append(csv(r.getReasonForNeed())).append(',')
                  .append(csv(r.getState())).append(',')
                  .append(csv(r.getDistrict())).append(',')
                  .append(csv(r.getBlockTaluka())).append(',')
                  .append(csv(r.getVillageLocality())).append(',')
                  .append(csv(r.getLatitude() != null ? r.getLatitude().toPlainString() : "")).append(',')
                  .append(csv(r.getLongitude() != null ? r.getLongitude().toPlainString() : "")).append(',')
                  .append(csv(String.join(";", evidenceRefs))).append(',')
                  .append(csv(r.getCreatedAt() != null ? r.getCreatedAt().toString() : "")).append(',')
                  .append(csv(r.getPriorityLevel())).append('\n');
            }

            byte[] content = sb.toString().getBytes(StandardCharsets.UTF_8);
            Files.write(tmp, content, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);

            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(content));
        } catch (IOException | java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException("Failed to write temporary grievance batch file for " + batch.getBatchCode(), e);
        }
    }

    private static String csv(String v) {
        if (v == null) return "";
        String escaped = v.replace("\"", "\"\"");
        return (escaped.contains(",") || escaped.contains("\"") || escaped.contains("\n"))
                ? "\"" + escaped + "\""
                : escaped;
    }

    /**
     * Returns sanitized metadata and CSV content (excluding private citizen PII)
     * for the currently collecting 7-day Jan Aavashyakta temporary batch file.
     */
    @Transactional
    public Map<String, Object> getActiveBatchPublicSummary() {
        GrievanceBatch active = getOrCreateActiveBatch();
        List<GrievanceBatchItem> items = itemRepository.findByBatchIdOrderByIncludedAtAsc(active.getId());
        Map<UUID, CitizenDevelopmentRequest> reqMap = requestRepository.findAllById(
                items.stream().map(GrievanceBatchItem::getRequestId).toList()
        ).stream().collect(Collectors.toMap(CitizenDevelopmentRequest::getId, r -> r));

        StringBuilder sb = new StringBuilder();
        sb.append("project_id,project_name,work_category,state,district,block,village,start_date,expected_completion_date,latitude,longitude,status\n");
        for (GrievanceBatchItem it : items) {
            CitizenDevelopmentRequest r = reqMap.get(it.getRequestId());
            if (r == null) continue;
            String start = r.getCreatedAt() != null ? r.getCreatedAt().toLocalDate().toString() : "";
            String exp = r.getResponseDeadlineAt() != null ? r.getResponseDeadlineAt().toLocalDate().toString() : "";
            sb.append(csv(r.getReferenceId())).append(',')
              .append(csv(r.getTitle())).append(',')
              .append(csv(r.getCategory())).append(',')
              .append(csv(r.getState())).append(',')
              .append(csv(r.getDistrict())).append(',')
              .append(csv(r.getBlockTaluka())).append(',')
              .append(csv(r.getVillageLocality())).append(',')
              .append(csv(start)).append(',')
              .append(csv(exp)).append(',')
              .append(csv(r.getLatitude() != null ? r.getLatitude().toPlainString() : "")).append(',')
              .append(csv(r.getLongitude() != null ? r.getLongitude().toPlainString() : "")).append(',')
              .append(csv(r.getStatus())).append('\n');
        }

        long daysRemaining = Math.max(0, java.time.Duration.between(OffsetDateTime.now(), active.getPeriodEnd()).toDays());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("batchId", active.getId());
        out.put("batchCode", active.getBatchCode());
        out.put("fileName", active.getBatchCode() + ".csv");
        out.put("status", active.getStatus());
        out.put("recordCount", items.size());
        out.put("periodStart", active.getPeriodStart().toString());
        out.put("periodEnd", active.getPeriodEnd().toString());
        out.put("daysRemaining", daysRemaining);
        out.put("sanitizedCsv", sb.toString());
        return out;
    }

    /**
     * Automatically loads the active 7-day temporary batch file into AI verification,
     * runs Delay Prediction, Duplicate Detection, and Cost/Grievance Analysis,
     * routes each complaint by category to its matching Field Inspector, and rolls over to the next 7-day batch.
     */
    @Transactional
    public Map<String, Object> verifyAndRouteActiveBatch(com.nirikshan.bulk.BulkVerificationService bulkService) throws IOException {
        Map<String, Object> summary = getActiveBatchPublicSummary();
        int count = (int) summary.get("recordCount");
        if (count == 0) {
            throw new IllegalStateException("No citizen complaints collected in the current 7-day temporary file yet. Submit a complaint in Jan Aavashyakta first.");
        }
        UUID batchId = (UUID) summary.get("batchId");
        String fileName = String.valueOf(summary.get("fileName"));
        String sanitizedCsv = String.valueOf(summary.get("sanitizedCsv"));

        // 1. Run 5-engine preview/demo (Delay Prediction, Duplicate Works, Cost Anomaly)
        Map<String, Object> demoOut = bulkService.runSandboxDemoVerification(
                fileName, sanitizedCsv.getBytes(StandardCharsets.UTF_8), Map.of());

        // 2. Close current 7-day batch, start next 7-day batch, run AI batch triage & real category-wise inspector routing
        GrievanceBatch closed = closeBatchAndStartNext(batchId);
        GrievanceBatch nextActive = getOrCreateActiveBatch();
        List<GrievanceBatchItem> routedItems = itemRepository.findByBatchIdOrderByIncludedAtAsc(closed.getId());

        Map<String, Long> byDepartment = routedItems.stream()
                .collect(Collectors.groupingBy(
                        i -> i.getAiRecommendedDepartment() != null ? i.getAiRecommendedDepartment() : "COMMUNITY_BUILDINGS",
                        Collectors.counting()));

        Map<String, Object> out = new LinkedHashMap<>(demoOut);
        out.put("batchCode", closed.getBatchCode());
        out.put("nextBatchCode", nextActive.getBatchCode());
        out.put("batchStatus", closed.getStatus());
        out.put("routedCount", routedItems.size());
        out.put("departmentBreakdown", byDepartment);
        out.put("routedItems", routedItems);
        return out;
    }
}
