package com.nirikshan.bulk;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.audit.AuditService;
import com.nirikshan.entity.Project;
import com.nirikshan.importing.DataImportService;
import com.nirikshan.importing.TabularFileParser;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.DepartmentRoutingService;
import com.nirikshan.routing.InspectorProfile;
import com.nirikshan.routing.InspectorProfileRepository;
import com.nirikshan.security.ProjectSecurityService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

@Service
public class BulkVerificationService {

    private static final Logger log = LoggerFactory.getLogger(BulkVerificationService.class);
    private static final String DISCLAIMER =
            "AI-generated verification findings are decision-support outputs and require authorized government review before official action.";

    private static final Map<String, String> HEADER_SYNONYMS = Map.ofEntries(
            Map.entry("project_id", "workCode"),
            Map.entry("work_code", "workCode"),
            Map.entry("workcode", "workCode"),
            Map.entry("project_name", "title"),
            Map.entry("work_name", "title"),
            Map.entry("project_title", "title"),
            Map.entry("title", "title"),
            Map.entry("work_category", "workCategory"),
            Map.entry("category", "workCategory"),
            Map.entry("state", "state"),
            Map.entry("district", "district"),
            Map.entry("district_name", "district"),
            Map.entry("block", "blockTehsil"),
            Map.entry("taluka", "blockTehsil"),
            Map.entry("block_taluka", "blockTehsil"),
            Map.entry("village", "villageTown"),
            Map.entry("village_town", "villageTown"),
            Map.entry("sanctioned_cost", "sanctionedAmount"),
            Map.entry("sanctioned_amount", "sanctionedAmount"),
            Map.entry("approved_cost", "sanctionedAmount"),
            Map.entry("released_amount", "releasedAmount"),
            Map.entry("expenditure", "cumulativeExpenditure"),
            Map.entry("amount_spent", "cumulativeExpenditure"),
            Map.entry("cumulative_expenditure", "cumulativeExpenditure"),
            Map.entry("start_date", "startDate"),
            Map.entry("expected_completion_date", "expectedCompletionDate"),
            Map.entry("expected_finish", "expectedCompletionDate"),
            Map.entry("actual_completion_date", "actualCompletionDate"),
            Map.entry("reported_progress", "reportedPhysicalProgressPct"),
            Map.entry("completion_pct", "reportedPhysicalProgressPct"),
            Map.entry("physical_progress", "reportedPhysicalProgressPct"),
            Map.entry("latitude", "latitude"),
            Map.entry("longitude", "longitude"),
            Map.entry("contractor_ref", "contractorRef"),
            Map.entry("implementing_agency", "contractorRef"),
            Map.entry("photo_refs", "photoRefs"),
            Map.entry("photo_phash", "photoPHash"),
            Map.entry("photo_latitude", "photoLatitude"),
            Map.entry("photo_longitude", "photoLongitude"),
            Map.entry("status", "status")
    );

    private final BulkVerificationJobRepository jobRepository;
    private final BulkVerificationResultRepository resultRepository;
    private final BulkVerificationFindingRepository findingRepository;
    private final DataImportService dataImportService;
    private final ProjectRepository projectRepository;
    private final DepartmentRoutingService departmentRoutingService;
    @Autowired(required = false)
    private InspectorProfileRepository inspectorProfileRepository;
    private final NotificationService notificationService;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;
    private final RestClient aiRestClient;

    @Autowired
    public BulkVerificationService(
            BulkVerificationJobRepository jobRepository,
            BulkVerificationResultRepository resultRepository,
            BulkVerificationFindingRepository findingRepository,
            DataImportService dataImportService,
            ProjectRepository projectRepository,
            @Autowired(required = false) DepartmentRoutingService departmentRoutingService,
            NotificationService notificationService,
            AuditService auditService,
            ObjectMapper objectMapper,
            RestClient.Builder restClientBuilder,
            @Value("${nirikshan.ai-service.base-url:http://localhost:8000}") String aiBaseUrl) {
        this.jobRepository = jobRepository;
        this.resultRepository = resultRepository;
        this.findingRepository = findingRepository;
        this.dataImportService = dataImportService;
        this.projectRepository = projectRepository;
        this.departmentRoutingService = departmentRoutingService;
        this.notificationService = notificationService;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
        this.aiRestClient = restClientBuilder.baseUrl(aiBaseUrl).build();
    }

    public record RowQualityError(int rowNumber, String field, String message) {}

    public record BulkPreviewDto(
            String fileName,
            String fileFormat,
            String fileChecksum,
            int fileSizeBytes,
            List<String> detectedHeaders,
            Map<String, String> suggestedMapping,
            int totalRecords,
            int validRecords,
            int invalidRecords,
            int duplicateIdsCount,
            List<String> missingColumns,
            List<RowQualityError> errors,
            List<Map<String, Object>> normalizedPreviewRows
    ) {}

    public BulkPreviewDto previewDataset(String filename, byte[] bytes, Map<String, String> userMapping) throws IOException {
        TabularFileParser.ParsedTable parsed = TabularFileParser.parse(filename, bytes);
        Map<String, String> mapping = resolveMapping(parsed.headers(), userMapping);

        List<RowQualityError> errors = new ArrayList<>();
        List<Map<String, Object>> normalizedRows = new ArrayList<>();
        Set<String> seenIds = new HashSet<>();
        int valid = 0;
        int dupIds = 0;

        for (int i = 0; i < parsed.rows().size(); i++) {
            Map<String, String> raw = parsed.rows().get(i);
            Map<String, String> norm = normalizeRow(raw, mapping);
            int rowNum = i + 2;

            String code = norm.getOrDefault("workCode", "").trim();
            String title = norm.getOrDefault("title", "").trim();
            String district = norm.getOrDefault("district", "").trim();

            boolean rowValid = true;
            if (code.isBlank()) {
                errors.add(new RowQualityError(rowNum, "workCode", "Missing Project ID / Work Code."));
                rowValid = false;
            } else if (!seenIds.add(code.toUpperCase(Locale.ROOT))) {
                dupIds++;
                errors.add(new RowQualityError(rowNum, "workCode", "Duplicate Project ID '" + code + "' in uploaded dataset."));
            }
            if (title.isBlank()) {
                errors.add(new RowQualityError(rowNum, "title", "Missing Project Name / Title."));
                rowValid = false;
            }
            if (district.isBlank()) {
                errors.add(new RowQualityError(rowNum, "district", "Missing District."));
            }

            Double lat = parseDouble(norm.get("latitude"));
            Double lon = parseDouble(norm.get("longitude"));
            if ((norm.containsKey("latitude") && !norm.get("latitude").isBlank() && lat == null)
                    || (lat != null && (lat < -90 || lat > 90))) {
                errors.add(new RowQualityError(rowNum, "latitude", "Invalid latitude value."));
                rowValid = false;
            }
            if ((norm.containsKey("longitude") && !norm.get("longitude").isBlank() && lon == null)
                    || (lon != null && (lon < -180 || lon > 180))) {
                errors.add(new RowQualityError(rowNum, "longitude", "Invalid longitude value."));
                rowValid = false;
            }

            LocalDate start = parseDate(norm.get("startDate"));
            LocalDate expected = parseDate(norm.get("expectedCompletionDate"));
            LocalDate actual = parseDate(norm.get("actualCompletionDate"));
            if (start != null && expected != null && expected.isBefore(start)) {
                errors.add(new RowQualityError(rowNum, "expectedCompletionDate", "Expected completion date precedes start date."));
                rowValid = false;
            }
            if (start != null && actual != null && actual.isBefore(start)) {
                errors.add(new RowQualityError(rowNum, "actualCompletionDate", "Actual completion date precedes start date."));
                rowValid = false;
            }

            if (rowValid) valid++;
            if (normalizedRows.size() < 20) {
                Map<String, Object> previewRow = new LinkedHashMap<>(norm);
                previewRow.put("_rowNumber", rowNum);
                previewRow.put("_valid", rowValid);
                normalizedRows.add(previewRow);
            }
        }

        List<String> missingCols = new ArrayList<>();
        if (!mapping.containsValue("workCode")) missingCols.add("Project ID / workCode");
        if (!mapping.containsValue("title")) missingCols.add("Project Name / title");
        if (!mapping.containsValue("district")) missingCols.add("District");

        return new BulkPreviewDto(
                filename != null ? filename : "dataset.csv",
                parsed.fileFormat(),
                parsed.checksumSha256(),
                bytes.length,
                parsed.headers(),
                mapping,
                parsed.rows().size(),
                valid,
                parsed.rows().size() - valid,
                dupIds,
                missingCols,
                errors,
                normalizedRows
        );
    }

    @Transactional(readOnly = true)
    public Map<String, Object> runSandboxDemoVerification(String filename, byte[] bytes, Map<String, String> userMapping) throws IOException {
        BulkPreviewDto preview = previewDataset(filename, bytes, userMapping);
        TabularFileParser.ParsedTable parsed = TabularFileParser.parse(filename, bytes);
        Map<String, String> mapping = preview.suggestedMapping();

        List<Map<String, Object>> aiRows = new ArrayList<>();
        int limit = Math.min(parsed.rows().size(), 50);
        for (int i = 0; i < limit; i++) {
            Map<String, String> norm = normalizeRow(parsed.rows().get(i), mapping);
            if (norm.getOrDefault("workCode", "").isBlank() || norm.getOrDefault("title", "").isBlank()) {
                continue;
            }
            aiRows.add(toAiProjectPayload(norm));
        }

        Map<String, Object> aiResponse = invokeAiBulkAssess(
                preview.fileName(), true, aiRows
        );
        enrichSandboxInspectorAssignments(aiResponse);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("sandboxMode", true);
        out.put("notice", "SYNTHETIC / SANDBOX DEMO ONLY — Not stored as official government verification or routed to officials.");
        out.put("preview", preview);
        out.put("verification", aiResponse);
        return out;
    }

    @SuppressWarnings("unchecked")
    private void enrichSandboxInspectorAssignments(Map<String, Object> aiResponse) {
        Object resObj = aiResponse.get("results");
        if (!(resObj instanceof List<?> list)) return;
        for (Object o : list) {
            if (!(o instanceof Map<?, ?> rawMap)) continue;
            Map<String, Object> item = (Map<String, Object>) rawMap;
            String cat = String.valueOf(item.getOrDefault("workCategory", "OTHER"));
            String district = String.valueOf(item.getOrDefault("district", ""));
            String dept = DepartmentRoutingService.resolveDepartmentCode(cat);
            double vps = item.get("verificationPriorityScore") instanceof Number n ? n.doubleValue() : 25.0;
            String priority = vps >= 70 ? "CRITICAL" : vps >= 45 ? "HIGH" : "NORMAL";

            String inspectorRef = "UNASSIGNED_ESCALATION";
            String reason = "No matching active " + dept + " inspector in " + (district.isBlank() ? "district" : district);
            if (inspectorProfileRepository != null && !district.isBlank()) {
                List<InspectorProfile> candidates = inspectorProfileRepository
                        .findByDistrictIgnoreCase(district).stream()
                        .filter(i -> Boolean.TRUE.equals(i.getAvailable())
                                && i.getDepartment() != null
                                && dept.equalsIgnoreCase(i.getDepartment().getCode()))
                        .toList();
                if (!candidates.isEmpty()) {
                    InspectorProfile best = candidates.stream()
                            .filter(i -> i.getActiveWorkload() < i.getMaxWorkload())
                            .min(Comparator.comparingInt(InspectorProfile::getActiveWorkload))
                            .orElse(candidates.get(0));
                    inspectorRef = best.getFullName() + " (" + best.getActorRef() + ")";
                    reason = "Auto-matched " + dept + " specialist in " + district + " (workload " + best.getActiveWorkload() + "/" + best.getMaxWorkload() + ")";
                }
            } else {
                inspectorRef = "insp-" + dept.toLowerCase(Locale.ROOT).replace('_', '-') + "-"
                        + (district.isBlank() ? "gen" : district.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", ""));
                reason = "Auto-assigned by category (" + cat + " -> " + dept + ") and jurisdiction (" + district + ")";
            }

            item.put("priority", priority);
            item.put("assignedDepartment", dept);
            item.put("assignedInspector", inspectorRef);
            item.put("assignmentReason", reason);
        }
    }

    @Transactional
    public BulkVerificationJob startGovernmentBulkJob(
            String filename,
            byte[] bytes,
            String sourceSystem,
            Map<String, String> userMapping,
            String actor,
            String role) throws IOException {

        TabularFileParser.ParsedTable parsed = TabularFileParser.parse(filename, bytes);
        Optional<BulkVerificationJob> existing = jobRepository
                .findFirstByFileChecksumAndSandboxDemoFalseOrderByStartedAtDesc(parsed.checksumSha256());
        if (existing.isPresent() && !"FAILED".equalsIgnoreCase(existing.get().getStatus())) {
            return existing.get();
        }

        Map<String, String> mapping = resolveMapping(parsed.headers(), userMapping);
        DataImportService.ImportCommitResponse commitRes = dataImportService.commit(
                filename, bytes, sourceSystem, mapping, actor);

        BulkVerificationJob job = new BulkVerificationJob();
        job.setJobReference("BVJ-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT));
        job.setBatchId(commitRes.batchId());
        job.setSourceSystem(sourceSystem);
        job.setFileName(filename != null ? filename : "dataset." + parsed.fileFormat().toLowerCase(Locale.ROOT));
        job.setFileFormat(parsed.fileFormat());
        job.setFileChecksum(parsed.checksumSha256());
        job.setSandboxDemo(false);
        job.setStatus("PROCESSING");
        job.setTotalRecords(parsed.rows().size());
        job.setCreatedBy(actor);
        job.setCreatedRole(role);
        BulkVerificationJob savedJob = jobRepository.save(job);

        List<Map<String, Object>> aiRows = new ArrayList<>();
        for (Map<String, String> raw : parsed.rows()) {
            Map<String, String> norm = normalizeRow(raw, mapping);
            if (!norm.getOrDefault("workCode", "").isBlank() && !norm.getOrDefault("title", "").isBlank()) {
                aiRows.add(toAiProjectPayload(norm));
            }
        }
        savedJob.setEligibleRecords(aiRows.size());
        jobRepository.save(savedJob);

        // Execute asynchronously if large, or synchronously for immediate deterministic persistence
        if (aiRows.size() <= 50) {
            executeJobProcessing(savedJob.getId(), aiRows);
        } else {
            CompletableFuture.runAsync(() -> executeJobProcessing(savedJob.getId(), aiRows));
        }
        return jobRepository.findById(savedJob.getId()).orElse(savedJob);
    }

    @Transactional
    public void executeJobProcessing(UUID jobId, List<Map<String, Object>> aiRows) {
        BulkVerificationJob job = jobRepository.findById(jobId).orElse(null);
        if (job == null) return;
        try {
            Map<String, Object> aiRes = invokeAiBulkAssess(job.getFileName(), false, aiRows);
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> results = (List<Map<String, Object>>) aiRes.getOrDefault("results", List.of());

            Set<String> districtsFlagged = new LinkedHashSet<>();
            Map<String, String> districtToState = new HashMap<>();

            for (Map<String, Object> item : results) {
                String workCode = String.valueOf(item.getOrDefault("workCode", ""));
                String title = String.valueOf(item.getOrDefault("title", ""));
                String district = String.valueOf(item.getOrDefault("district", "UNSPECIFIED"));
                String state = String.valueOf(item.getOrDefault("state", "UNSPECIFIED"));
                String category = String.valueOf(item.getOrDefault("workCategory", "OTHER"));
                String vStatus = String.valueOf(item.getOrDefault("verificationStatus", "INSUFFICIENT_DATA"));

                BulkVerificationResult r = new BulkVerificationResult();
                r.setJobId(job.getId());
                projectRepository.findByWorkCode(workCode).ifPresent(proj -> r.setProjectId(proj.getId()));
                r.setWorkCode(workCode);
                r.setProjectTitle(title);
                r.setDistrict(district);
                r.setState(state);
                r.setWorkCategory(category);
                r.setVerificationStatus(vStatus);
                if (item.get("verificationPriorityScore") != null) {
                    r.setVerificationPriorityScore(new BigDecimal(String.valueOf(item.get("verificationPriorityScore"))));
                }
                if (item.get("dataCompletenessIndex") != null) {
                    r.setDataCompletenessIndex(new BigDecimal(String.valueOf(item.get("dataCompletenessIndex"))));
                }

                @SuppressWarnings("unchecked")
                List<Map<String, Object>> findingsList = (List<Map<String, Object>>) item.getOrDefault("findings", List.of());
                r.setFindingsCount(findingsList.size());
                r.setFindingsJson(objectMapper.writeValueAsString(findingsList));
                r.setEngineStatusesJson(objectMapper.writeValueAsString(item.getOrDefault("engineStatuses", Map.of())));
                BulkVerificationResult savedResult = resultRepository.save(r);

                if (!findingsList.isEmpty() && !"UNSPECIFIED".equalsIgnoreCase(district)) {
                    districtsFlagged.add(district);
                    districtToState.put(district, state);
                }

                for (Map<String, Object> f : findingsList) {
                    BulkVerificationFinding bf = new BulkVerificationFinding();
                    bf.setJobId(job.getId());
                    bf.setResultId(savedResult.getId());
                    bf.setWorkCode(workCode);
                    bf.setProjectTitle(title);
                    bf.setDistrict(district);
                    bf.setState(state);
                    bf.setWorkCategory(category);
                    bf.setEngineName(String.valueOf(f.getOrDefault("engineName", "AI Engine")));
                    bf.setFindingCategory(String.valueOf(f.getOrDefault("findingCategory", vStatus)));
                    bf.setExplanation(String.valueOf(f.getOrDefault("explanation", "")));
                    bf.setSupportingInputsJson(objectMapper.writeValueAsString(f.getOrDefault("supportingInputs", Map.of())));
                    bf.setEvidenceRefs(String.valueOf(f.getOrDefault("evidenceRefs", "")));
                    if (f.get("confidence") != null) {
                        bf.setConfidence(new BigDecimal(String.valueOf(f.get("confidence"))));
                    }
                    bf.setRecommendedAction(String.valueOf(f.getOrDefault("recommendedAction", "")));
                    findingRepository.save(bf);
                }
            }

            job.setProcessedRecords(results.size());
            job.setNoAnomalyCount(intVal(aiRes.get("noAnomalyCount")));
            job.setAnomalyCount(intVal(aiRes.get("potentialAnomalyCount")));
            job.setDuplicateGroupCount(intVal(aiRes.get("duplicateSuspectedCount")));
            job.setDelayRiskCount(intVal(aiRes.get("delayRiskCount")));
            job.setProgressMismatchCount(intVal(aiRes.get("progressMismatchCount")));
            job.setVisualMismatchCount(intVal(aiRes.get("visualMismatchCount")));
            job.setInsufficientDataCount(intVal(aiRes.get("insufficientDataCount")));
            job.setHumanReviewCount(intVal(aiRes.get("humanReviewCount")));
            job.setStatus("COMPLETED");
            job.setCompletedAt(OffsetDateTime.now());
            jobRepository.save(job);

            routeReportsToAuthorities(job, districtsFlagged, districtToState);
        } catch (Exception e) {
            log.error("Bulk verification job {} failed: {}", job.getJobReference(), e.getMessage(), e);
            job.setStatus("FAILED");
            job.setErrorSummary(e.getMessage());
            job.setCompletedAt(OffsetDateTime.now());
            jobRepository.save(job);
        }
    }

    private void routeReportsToAuthorities(
            BulkVerificationJob job,
            Set<String> districtsFlagged,
            Map<String, String> districtToState) {
        // 1. District Reviewer per district
        for (String dist : districtsFlagged) {
            notificationService.sendNotification(
                    "ROLE_DISTRICT_REVIEWER",
                    dist,
                    districtToState.getOrDefault(dist, null),
                    "Bulk AI Verification Findings Ready (" + job.getJobReference() + ")",
                    "Dataset '" + job.getFileName() + "' flagged works in " + dist + " requiring District Reviewer inspection.",
                    "DISTRICT_BULK_FINDINGS",
                    "HIGH",
                    "bulk-dist-" + job.getJobReference() + "-" + dist
            );
        }
        // 2. State Risk Analyst
        Set<String> states = new LinkedHashSet<>(districtToState.values());
        for (String st : states) {
            if ("UNSPECIFIED".equalsIgnoreCase(st)) continue;
            notificationService.sendNotification(
                    "ROLE_RISK_ANALYST",
                    null,
                    st,
                    "State Bulk AI Risk Summary (" + job.getJobReference() + ")",
                    String.format("Processed %d projects (%d anomalies, %d duplicates, %d delay risks).",
                            job.getProcessedRecords(), job.getAnomalyCount(), job.getDuplicateGroupCount(), job.getDelayRiskCount()),
                    "STATE_BULK_SUMMARY",
                    "MEDIUM",
                    "bulk-state-" + job.getJobReference() + "-" + st
            );
        }
        // 3. Ministry Admin nationwide oversight
        notificationService.sendNotification(
                "ROLE_NIRIKSHAN_ADMIN",
                null,
                null,
                "National Bulk AI Verification Report (" + job.getJobReference() + ")",
                String.format("Dataset %s completed: %d processed, %d human review required.",
                        job.getFileName(), job.getProcessedRecords(), job.getHumanReviewCount()),
                "NATIONAL_BULK_SUMMARY",
                "LOW",
                "bulk-nat-" + job.getJobReference()
        );
        auditService.recordEvent(
                job.getCreatedBy(), job.getCreatedRole(), null, null,
                "BULK_AI_VERIFICATION_ROUTED", "BulkVerificationJob", job.getJobReference(),
                job.getId().toString(), "SUCCESS",
                "Routed bulk AI findings to District Reviewer, State Risk Analyst, and Ministry Admin."
        );
    }

    @Transactional(readOnly = true)
    public List<BulkVerificationResult> getJobResultsForCaller(UUID jobId, ProjectSecurityService.UserGeographicScope scope) {
        if (!scope.isAuthorized() || "ROLE_FIELD_INSPECTOR".equals(scope.primaryRole())) {
            throw new AccessDeniedException("Field Inspectors and unauthorized users cannot view unrestricted bulk AI reports.");
        }
        if (scope.isNationwide()) {
            return resultRepository.findByJobIdOrderByVerificationPriorityScoreDesc(jobId);
        }
        if (scope.district() != null && !scope.district().isBlank()) {
            return resultRepository.findByJobIdAndDistrictIgnoreCaseOrderByVerificationPriorityScoreDesc(jobId, scope.district());
        }
        if (scope.state() != null && !scope.state().isBlank()) {
            return resultRepository.findByJobIdAndStateIgnoreCaseOrderByVerificationPriorityScoreDesc(jobId, scope.state());
        }
        return List.of();
    }

    @Transactional
    public BulkVerificationResult reviewResult(
            UUID resultId,
            ProjectSecurityService.UserGeographicScope scope,
            String reviewerActor,
            String decision,
            String remarks) {
        if (!scope.isAuthorized() || "ROLE_FIELD_INSPECTOR".equals(scope.primaryRole())) {
            throw new AccessDeniedException("Authorized District Reviewer, State Risk Analyst, or Admin required.");
        }
        BulkVerificationResult res = resultRepository.findById(resultId)
                .orElseThrow(() -> new IllegalArgumentException("Bulk result not found: " + resultId));
        if (!scope.isNationwide() && scope.district() != null && !scope.district().equalsIgnoreCase(res.getDistrict())) {
            throw new AccessDeniedException("Cross-district review denied.");
        }

        String norm = decision != null ? decision.trim().toUpperCase(Locale.ROOT) : "CONFIRMED";
        res.setReviewStatus(norm);
        res.setReviewedBy(reviewerActor);
        res.setReviewerRemarks(remarks);
        res.setReviewedAt(OffsetDateTime.now());

        if ("FIELD_VERIFICATION_REQUESTED".equals(norm) && departmentRoutingService != null && res.getProjectId() != null) {
            CaseAssignment assignment = departmentRoutingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                    "PROJECT",
                    res.getProjectId(),
                    res.getWorkCode(),
                    res.getWorkCategory() != null ? res.getWorkCategory() : "OTHER",
                    res.getDistrict() != null ? res.getDistrict() : "",
                    res.getState() != null ? res.getState() : "",
                    null,
                    null,
                    "HIGH",
                    reviewerActor,
                    scope.primaryRole()
            ));
            res.setAssignedInspectorRef(assignment.getInspectorActorRef() != null
                    ? assignment.getInspectorActorRef()
                    : assignment.getStatus());
        }
        BulkVerificationResult saved = resultRepository.save(res);
        auditService.recordEvent(reviewerActor, scope.primaryRole(), res.getDistrict(), res.getState(),
                "BULK_RESULT_REVIEWED", "BulkVerificationResult", res.getWorkCode(),
                res.getId().toString(), "SUCCESS", norm + ": " + (remarks != null ? remarks : ""));
        return saved;
    }

    @Transactional(readOnly = true)
    public byte[] exportCsv(UUID jobId, String mode, ProjectSecurityService.UserGeographicScope scope) {
        BulkVerificationJob job = jobRepository.findById(jobId)
                .orElseThrow(() -> new IllegalArgumentException("Job not found: " + jobId));
        List<BulkVerificationResult> rows = getJobResultsForCaller(jobId, scope);
        StringBuilder sb = new StringBuilder();
        sb.append("# NIRIKSHAN Bulk AI Verification Report | Job=").append(job.getJobReference())
          .append(" | Dataset=").append(job.getFileName())
          .append(" | Status=").append(job.getStatus()).append("\n");
        sb.append("# Disclaimer: ").append(DISCLAIMER).append("\n");

        if ("district".equalsIgnoreCase(mode)) {
            sb.append("District,State,TotalProjects,AnomaliesOrFlagged,AvgVPS,AvgDCI\n");
            Map<String, List<BulkVerificationResult>> byDist = rows.stream()
                    .collect(Collectors.groupingBy(r -> (r.getDistrict() != null ? r.getDistrict() : "UNSPECIFIED") + "|" + (r.getState() != null ? r.getState() : "")));
            for (var e : byDist.entrySet()) {
                List<BulkVerificationResult> list = e.getValue();
                long flagged = list.stream().filter(r -> !"VERIFIED_NO_ANOMALY_DETECTED".equals(r.getVerificationStatus())).count();
                double avgVps = list.stream().filter(r -> r.getVerificationPriorityScore() != null)
                        .mapToDouble(r -> r.getVerificationPriorityScore().doubleValue()).average().orElse(0.0);
                double avgDci = list.stream().filter(r -> r.getDataCompletenessIndex() != null)
                        .mapToDouble(r -> r.getDataCompletenessIndex().doubleValue()).average().orElse(0.0);
                String[] parts = e.getKey().split("\\|", -1);
                sb.append(csv(parts[0])).append(',').append(csv(parts[1])).append(',')
                  .append(list.size()).append(',').append(flagged).append(',')
                  .append(String.format(Locale.ROOT, "%.2f", avgVps)).append(',')
                  .append(String.format(Locale.ROOT, "%.2f", avgDci)).append('\n');
            }
        } else if ("engine".equalsIgnoreCase(mode)) {
            List<BulkVerificationFinding> findings = scope.isNationwide()
                    ? findingRepository.findByJobIdOrderByCreatedAtDesc(jobId)
                    : (scope.district() != null
                        ? findingRepository.findByJobIdAndDistrictIgnoreCaseOrderByCreatedAtDesc(jobId, scope.district())
                        : findingRepository.findByJobIdAndStateIgnoreCaseOrderByCreatedAtDesc(jobId, scope.state()));
            sb.append("EngineName,WorkCode,District,FindingCategory,Explanation,RecommendedAction,ReviewStatus\n");
            for (BulkVerificationFinding f : findings) {
                sb.append(csv(f.getEngineName())).append(',').append(csv(f.getWorkCode())).append(',')
                  .append(csv(f.getDistrict())).append(',').append(csv(f.getFindingCategory())).append(',')
                  .append(csv(f.getExplanation())).append(',').append(csv(f.getRecommendedAction())).append(',')
                  .append(csv(f.getReviewStatus())).append('\n');
            }
        } else {
            sb.append("WorkCode,ProjectTitle,District,State,Category,VerificationStatus,VPS,DCI,FindingsCount,ReviewStatus\n");
            for (BulkVerificationResult r : rows) {
                sb.append(csv(r.getWorkCode())).append(',').append(csv(r.getProjectTitle())).append(',')
                  .append(csv(r.getDistrict())).append(',').append(csv(r.getState())).append(',')
                  .append(csv(r.getWorkCategory())).append(',').append(csv(r.getVerificationStatus())).append(',')
                  .append(r.getVerificationPriorityScore() != null ? r.getVerificationPriorityScore() : "").append(',')
                  .append(r.getDataCompletenessIndex() != null ? r.getDataCompletenessIndex() : "").append(',')
                  .append(r.getFindingsCount()).append(',').append(csv(r.getReviewStatus())).append('\n');
            }
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    @Transactional(readOnly = true)
    public byte[] exportPdfReport(UUID jobId, ProjectSecurityService.UserGeographicScope scope) {
        BulkVerificationJob job = jobRepository.findById(jobId)
                .orElseThrow(() -> new IllegalArgumentException("Job not found: " + jobId));
        List<BulkVerificationResult> rows = getJobResultsForCaller(jobId, scope);

        List<String> lines = new ArrayList<>();
        lines.add("NIRIKSHAN - BULK AI VERIFICATION REPORT");
        lines.add("Job Reference: " + job.getJobReference() + " | Status: " + job.getStatus());
        lines.add("Dataset: " + job.getFileName() + " (" + job.getFileFormat() + ")");
        lines.add("Total Processed: " + rows.size() + " | Anomalies: " + job.getAnomalyCount()
                + " | Duplicates: " + job.getDuplicateGroupCount() + " | Delay Risks: " + job.getDelayRiskCount());
        lines.add("Progress-Spend Mismatch: " + job.getProgressMismatchCount()
                + " | Visual Mismatch: " + job.getVisualMismatchCount() + " | Insufficient Data: " + job.getInsufficientDataCount());
        lines.add("----------------------------------------------------------------------");
        int shown = Math.min(rows.size(), 25);
        for (int i = 0; i < shown; i++) {
            BulkVerificationResult r = rows.get(i);
            String line = String.format("%s | %s | %s | VPS:%s | %s",
                    r.getWorkCode(),
                    r.getDistrict() != null ? r.getDistrict() : "-",
                    r.getVerificationStatus(),
                    r.getVerificationPriorityScore() != null ? r.getVerificationPriorityScore().toPlainString() : "N/A",
                    r.getReviewStatus());
            lines.add(line.length() > 92 ? line.substring(0, 92) : line);
        }
        lines.add("----------------------------------------------------------------------");
        lines.add("DISCLAIMER: AI-generated verification findings are decision-support outputs");
        lines.add("and require authorized government review before official action.");
        return buildMinimalPdf(lines);
    }

    public String getSampleDatasetCsv() {
        return String.join("\n",
                "project_id,project_name,work_category,state,district,block,village,sanctioned_cost,released_amount,expenditure,start_date,expected_completion_date,reported_progress,latitude,longitude,photo_refs,photo_phash,photo_latitude,photo_longitude",
                "DEMO-2026-001,Primary School Classroom Block,EDUCATION,Maharashtra,Pune,Haveli,Wagholi,1000000,500000,500000,2025-01-10,2027-06-30,50,18.5793,73.9800,img001.jpg,1111222233334444,18.5794,73.9801",
                "DEMO-2026-002,Secondary School Science Lab,EDUCATION,Maharashtra,Nashik,Sinnar,Sinnar,1050000,520000,520000,2025-02-01,2027-08-30,50,19.8450,73.9980,img002.jpg,2222333344445555,19.8451,73.9981",
                "DEMO-2026-003,Primary School Reading Room (High Cost),EDUCATION,Maharashtra,Sambhajinagar,Gangapur,Lasur,9500000,4500000,4500000,2025-01-15,2027-05-01,45,19.9300,75.0100,,,",
                "DEMO-2026-004,Primary School Classroom Block,EDUCATION,Maharashtra,Pune,Haveli,Wagholi,1000000,400000,400000,2025-01-12,2027-06-30,40,18.5794,73.9801,,,",
                "DEMO-2026-005,Village Link CC Road,ROADS,Maharashtra,Sambhajinagar,Paithan,Paithan,1200000,300000,300000,2023-01-01,2023-12-31,25,19.4760,75.3850,,,",
                "DEMO-2026-006,Solar Piped Drinking Water Tank,DRINKING_WATER,Maharashtra,Ahilyanagar,Rahata,Shirdi,1000000,950000,950000,2025-01-01,2027-12-31,10,19.7645,74.4762,,,",
                "DEMO-2026-007,Community Hall Extension,COMMUNITY_BUILDINGS,Maharashtra,Satara,Wai,Wai,800000,400000,400000,2025-01-01,2027-12-31,50,17.9530,73.8900,img007.jpg,abcdef1234567890,25.3176,82.9739",
                "DEMO-2026-008,Panchayat Bhavan Repair,COMMUNITY_BUILDINGS,Maharashtra,Satara,Wai,Wai,800000,400000,400000,2025-01-01,2027-12-31,50,17.9540,73.8910,img008.jpg,abcdef1234567890,17.9540,73.8910",
                "DEMO-2026-009,Ward Borewell Installation,DRINKING_WATER,Maharashtra,Pune,Maval,Khandala,,,,,,,,,,,"
        );
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> invokeAiBulkAssess(String datasetName, boolean sandbox, List<Map<String, Object>> projects) {
        Map<String, Object> payload = Map.of(
                "datasetName", datasetName,
                "isSandboxDemo", sandbox,
                "projects", projects
        );
        return aiRestClient.post()
                .uri("/api/v1/ai/bulk-assess")
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload)
                .retrieve()
                .body(Map.class);
    }

    private Map<String, String> resolveMapping(List<String> headers, Map<String, String> userMapping) {
        Map<String, String> resolved = new LinkedHashMap<>();
        for (String h : headers) {
            if (userMapping != null && userMapping.containsKey(h) && !userMapping.get(h).isBlank()) {
                resolved.put(h, userMapping.get(h));
                continue;
            }
            String key = h.trim().toLowerCase(Locale.ROOT).replaceAll("[\\s-]+", "_");
            if (HEADER_SYNONYMS.containsKey(key)) {
                resolved.put(h, HEADER_SYNONYMS.get(key));
            }
        }
        return resolved;
    }

    private Map<String, String> normalizeRow(Map<String, String> raw, Map<String, String> mapping) {
        Map<String, String> norm = new LinkedHashMap<>();
        for (var e : raw.entrySet()) {
            String target = mapping.get(e.getKey());
            if (target != null && !target.isBlank()) {
                norm.put(target, e.getValue() != null ? e.getValue().trim() : "");
            }
        }
        return norm;
    }

    private Map<String, Object> toAiProjectPayload(Map<String, String> norm) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("workCode", norm.getOrDefault("workCode", ""));
        m.put("title", norm.getOrDefault("title", ""));
        String rawCat = norm.get("workCategory");
        m.put("workCategory", (rawCat == null || rawCat.isBlank()) ? "OTHER" : rawCat.trim().toUpperCase(Locale.ROOT));
        m.put("state", norm.getOrDefault("state", ""));
        m.put("district", norm.getOrDefault("district", ""));
        m.put("blockTehsil", emptyToNull(norm.get("blockTehsil")));
        m.put("villageTown", emptyToNull(norm.get("villageTown")));
        m.put("sanctionedAmount", parseDouble(norm.get("sanctionedAmount")));
        m.put("releasedAmount", parseDouble(norm.get("releasedAmount")));
        m.put("cumulativeExpenditure", parseDouble(norm.get("cumulativeExpenditure")));
        m.put("reportedPhysicalProgressPct", parseDouble(norm.get("reportedPhysicalProgressPct")));
        m.put("startDate", emptyToNull(norm.get("startDate")));
        m.put("expectedCompletionDate", emptyToNull(norm.get("expectedCompletionDate")));
        m.put("actualCompletionDate", emptyToNull(norm.get("actualCompletionDate")));
        m.put("status", emptyToNull(norm.get("status")));
        m.put("latitude", parseDouble(norm.get("latitude")));
        m.put("longitude", parseDouble(norm.get("longitude")));
        m.put("contractorRef", emptyToNull(norm.get("contractorRef")));
        String pRef = norm.get("photoRefs");
        m.put("photoRefs", (pRef != null && !pRef.isBlank()) ? List.of(pRef.split("\\s*;\\s*")) : List.of());
        m.put("photoPHash", emptyToNull(norm.get("photoPHash")));
        m.put("photoLatitude", parseDouble(norm.get("photoLatitude")));
        m.put("photoLongitude", parseDouble(norm.get("photoLongitude")));
        return m;
    }

    private static String emptyToNull(String s) {
        return (s == null || s.isBlank()) ? null : s.trim();
    }

    private static Double parseDouble(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return Double.parseDouble(s.replaceAll("[,\\s]", ""));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static LocalDate parseDate(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return LocalDate.parse(s.trim().substring(0, Math.min(10, s.trim().length())));
        } catch (Exception e) {
            return null;
        }
    }

    private static int intVal(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }

    private static String csv(String s) {
        if (s == null) return "";
        String escaped = s.replace("\"", "\"\"");
        return "\"" + escaped + "\"";
    }

    private static byte[] buildMinimalPdf(List<String> lines) {
        StringBuilder stream = new StringBuilder();
        stream.append("BT\n/F1 10 Tf\n40 780 Td\n14 TL\n");
        for (String line : lines) {
            String safe = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)");
            stream.append("(").append(safe).append(") Tj T*\n");
        }
        stream.append("ET\n");
        byte[] contentBytes = stream.toString().getBytes(StandardCharsets.US_ASCII);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        List<Integer> offsets = new ArrayList<>();
        writeAscii(out, "%PDF-1.4\n");

        offsets.add(out.size());
        writeAscii(out, "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
        offsets.add(out.size());
        writeAscii(out, "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
        offsets.add(out.size());
        writeAscii(out, "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 820] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n");
        offsets.add(out.size());
        writeAscii(out, "4 0 obj\n<< /Length " + contentBytes.length + " >>\nstream\n");
        out.writeBytes(contentBytes);
        writeAscii(out, "endstream\nendobj\n");
        offsets.add(out.size());
        writeAscii(out, "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");

        int xrefPos = out.size();
        writeAscii(out, "xref\n0 6\n0000000000 65535 f \n");
        for (int off : offsets) {
            writeAscii(out, String.format("%010d 00000 n \n", off));
        }
        writeAscii(out, "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xrefPos + "\n%%EOF\n");
        return out.toByteArray();
    }

    private static void writeAscii(ByteArrayOutputStream out, String s) {
        out.writeBytes(s.getBytes(StandardCharsets.US_ASCII));
    }
}
