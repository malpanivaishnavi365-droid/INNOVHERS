package com.nirikshan.policy.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.policy.dto.PolicyDtos.*;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.CaseAssignmentHistory;
import com.nirikshan.routing.CaseAssignmentHistoryRepository;
import com.nirikshan.routing.CaseAssignmentRepository;
import com.nirikshan.routing.Department;
import com.nirikshan.routing.DepartmentRepository;
import com.nirikshan.routing.DepartmentRoutingService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Extension 1: Live Policy Versioning, Validation, Atomic Activation, Rollback,
 * Cache Synchronization, and Open-Case Re-evaluation.
 */
@Service
public class LivePolicyService {

    private static final Logger log = LoggerFactory.getLogger(LivePolicyService.class);
    private static final String DEFAULT_ESCALATION_HOURS = "24|12";

    private record ActivePolicyCache(
            PolicyVersionSummaryDto summary,
            Map<String, PolicyDepartmentRule> departmentsById,
            Map<String, PolicyCategoryRule> categoriesById,
            Map<String, PolicyLocalRule> localRulesByKey,
            Map<String, PolicyFieldDefinition> fieldsById
    ) {}

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;
    private final PolicyCsvBundleParser csvParser;
    private final DepartmentRoutingService departmentRoutingService;
    private final CitizenDevelopmentRequestRepository requestRepository;
    private final RequestStatusHistoryRepository historyRepository;
    private final AuditService auditService;
    private final TransactionTemplate transactionTemplate;

    @Autowired(required = false)
    private CaseAssignmentRepository caseAssignmentRepository;
    @Autowired(required = false)
    private CaseAssignmentHistoryRepository caseAssignmentHistoryRepository;
    @Autowired(required = false)
    private DepartmentRepository departmentRepository;

    private final Object publishLock = new Object();
    private volatile ActivePolicyCache activeCache;

    @Autowired
    public LivePolicyService(
            JdbcTemplate jdbcTemplate,
            ObjectMapper objectMapper,
            PolicyCsvBundleParser csvParser,
            DepartmentRoutingService departmentRoutingService,
            CitizenDevelopmentRequestRepository requestRepository,
            RequestStatusHistoryRepository historyRepository,
            AuditService auditService,
            PlatformTransactionManager transactionManager) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
        this.csvParser = csvParser;
        this.departmentRoutingService = departmentRoutingService;
        this.requestRepository = requestRepository;
        this.historyRepository = historyRepository;
        this.auditService = auditService;
        this.transactionTemplate = new TransactionTemplate(transactionManager);
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        try {
            ensureBaselineV1Initialized();
            refreshActiveCache();
        } catch (Exception ex) {
            log.warn("Deferred policy cache initialization: {}", ex.getMessage());
        }
    }

    public synchronized void ensureBaselineV1Initialized() {
        Integer count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM policy_versions", Integer.class);
        if (count != null && count > 0) {
            return;
        }
        try {
            String deptCsv = readClasspath("hackfusion-data/department_directory.csv");
            String catCsv = readClasspath("hackfusion-data/grievance_category_master.csv");
            List<PolicyValidationErrorDto> parseErrors = new ArrayList<>();
            PolicySnapshotPayload v1Payload = csvParser.parseCsvBundle(
                    "V1",
                    "BASELINE_V1",
                    "Initial HackFusion V1 baseline policy",
                    deptCsv,
                    catCsv,
                    null,
                    null,
                    parseErrors
            );
            List<PolicyValidationErrorDto> errors = csvParser.validateSnapshot(v1Payload, parseErrors);
            if (!errors.isEmpty()) {
                log.warn("V1 baseline validation reported {} errors; skipping auto-bootstrap", errors.size());
                return;
            }
            String checksum = computePayloadChecksum(v1Payload);
            jdbcTemplate.update(
                    """
                    INSERT INTO policy_versions (
                        version_id, version_number, status, source_origin, checksum_sha256,
                        departments_count, categories_count, local_rules_count, fields_count,
                        validation_report, notes, created_by, validated_at, published_by, published_at
                    ) VALUES ('V1', 1, 'PUBLISHED', 'BASELINE_V1', ?, ?, ?, 0, 0, ?::jsonb, ?, 'SYSTEM', NOW(), 'SYSTEM', NOW())
                    ON CONFLICT (version_id) DO NOTHING
                    """,
                    checksum,
                    v1Payload.departments().size(),
                    v1Payload.categories().size(),
                    toJson(new PolicyValidationResultDto("V1", true, "PUBLISHED",
                            v1Payload.departments().size(), v1Payload.categories().size(), 0, 0, List.of())),
                    v1Payload.notes()
            );
            persistSnapshotRows("V1", v1Payload);
            recordPolicyAudit("V1", "BOOTSTRAP_V1", "SYSTEM", "SYSTEM", null, "V1",
                    Map.of("departments", v1Payload.departments().size(), "categories", v1Payload.categories().size()));
        } catch (Exception ex) {
            log.warn("Could not bootstrap V1 policy from classpath: {}", ex.getMessage());
        }
    }

    public ActivePolicyCache getOrLoadActiveCache() {
        ActivePolicyCache cache = this.activeCache;
        if (cache == null) {
            ensureBaselineV1Initialized();
            cache = refreshActiveCache();
        }
        return cache;
    }

    public synchronized ActivePolicyCache refreshActiveCache() {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM policy_versions WHERE status = 'PUBLISHED' ORDER BY version_number DESC LIMIT 1"
        );
        if (rows.isEmpty()) {
            this.activeCache = null;
            return null;
        }
        PolicyVersionSummaryDto summary = mapSummary(rows.get(0));
        PolicySnapshotPayload payload = loadSnapshotPayload(summary.versionId());

        Map<String, PolicyDepartmentRule> deptMap = new LinkedHashMap<>();
        for (PolicyDepartmentRule d : payload.departments()) {
            deptMap.put(d.departmentId(), d);
        }
        Map<String, PolicyCategoryRule> catMap = new LinkedHashMap<>();
        Map<String, String> routingOverrides = new LinkedHashMap<>();
        for (PolicyCategoryRule c : payload.categories()) {
            catMap.put(c.categoryId(), c);
            routingOverrides.put(c.categoryId().toUpperCase(Locale.ROOT), c.responsibleDepartmentId());
            if (c.categoryName() != null && !c.categoryName().isBlank()) {
                String normName = c.categoryName().trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
                routingOverrides.putIfAbsent(normName, c.responsibleDepartmentId());
            }
        }
        Map<String, PolicyLocalRule> ruleMap = new LinkedHashMap<>();
        for (PolicyLocalRule lr : payload.localRules()) {
            ruleMap.put(localRuleKey(lr.categoryId(), lr.taluka()), lr);
        }
        Map<String, PolicyFieldDefinition> fieldMap = new LinkedHashMap<>();
        for (PolicyFieldDefinition f : payload.fields()) {
            fieldMap.put(f.fieldId(), f);
        }

        departmentRoutingService.setConfigurableCategoryMap(routingOverrides);
        ActivePolicyCache built = new ActivePolicyCache(summary, deptMap, catMap, ruleMap, fieldMap);
        this.activeCache = built;
        return built;
    }

    @Transactional
    public PolicyVersionDetailDto createDraft(PolicySnapshotPayload payload, String actorId) {
        ensureBaselineV1Initialized();
        int nextNum = nextVersionNumber();
        String requested = payload.requestedVersionId() != null && !payload.requestedVersionId().isBlank()
                ? payload.requestedVersionId().trim()
                : "V" + nextNum;
        String versionId = resolveUniqueVersionId(requested, nextNum);
        String checksum = computePayloadChecksum(payload);

        List<PolicyValidationErrorDto> errors = csvParser.validateSnapshot(payload, List.of());
        String status = errors.isEmpty() ? "DRAFT" : "VALIDATION_FAILED";
        PolicyValidationResultDto validationResult = new PolicyValidationResultDto(
                versionId,
                errors.isEmpty(),
                status,
                payload.departments() != null ? payload.departments().size() : 0,
                payload.categories() != null ? payload.categories().size() : 0,
                payload.localRules() != null ? payload.localRules().size() : 0,
                payload.fields() != null ? payload.fields().size() : 0,
                errors
        );

        jdbcTemplate.update(
                """
                INSERT INTO policy_versions (
                    version_id, version_number, status, source_origin, checksum_sha256,
                    departments_count, categories_count, local_rules_count, fields_count,
                    validation_report, notes, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?)
                """,
                versionId,
                nextNum,
                status,
                payload.sourceOrigin() != null && !payload.sourceOrigin().isBlank() ? payload.sourceOrigin() : "ADMIN_UI",
                checksum,
                validationResult.departmentsCount(),
                validationResult.categoriesCount(),
                validationResult.localRulesCount(),
                validationResult.fieldsCount(),
                toJson(validationResult),
                payload.notes(),
                actorId != null ? actorId : "ADMIN"
        );
        persistSnapshotRows(versionId, payload);
        recordPolicyAudit(versionId, "CREATE_DRAFT", actorId, "ROLE_NIRIKSHAN_ADMIN",
                getActiveVersionIdOrNull(), null,
                Map.of("status", status, "errors", errors.size()));

        return getVersionDetail(versionId);
    }

    @Transactional
    public PolicyVersionDetailDto updateDraft(String versionId, PolicySnapshotPayload payload, String actorId) {
        Map<String, Object> existing = lockVersionRow(versionId);
        String status = String.valueOf(existing.get("status"));
        if ("PUBLISHED".equals(status) || "SUPERSEDED".equals(status) || "ROLLED_BACK".equals(status)) {
            throw new IllegalStateException("Historical or published policy version " + versionId + " cannot be overwritten; create a new draft instead.");
        }

        List<PolicyValidationErrorDto> errors = csvParser.validateSnapshot(payload, List.of());
        String nextStatus = errors.isEmpty() ? "DRAFT" : "VALIDATION_FAILED";
        String checksum = computePayloadChecksum(payload);
        PolicyValidationResultDto validationResult = new PolicyValidationResultDto(
                versionId,
                errors.isEmpty(),
                nextStatus,
                payload.departments().size(),
                payload.categories().size(),
                payload.localRules() != null ? payload.localRules().size() : 0,
                payload.fields() != null ? payload.fields().size() : 0,
                errors
        );

        jdbcTemplate.update("DELETE FROM policy_local_rule_snapshots WHERE version_id = ?", versionId);
        jdbcTemplate.update("DELETE FROM policy_category_snapshots WHERE version_id = ?", versionId);
        jdbcTemplate.update("DELETE FROM policy_field_snapshots WHERE version_id = ?", versionId);
        jdbcTemplate.update("DELETE FROM policy_department_snapshots WHERE version_id = ?", versionId);

        jdbcTemplate.update(
                """
                UPDATE policy_versions
                SET status = ?, checksum_sha256 = ?, departments_count = ?, categories_count = ?,
                    local_rules_count = ?, fields_count = ?, validation_report = ?::jsonb,
                    notes = ?, validated_at = NULL
                WHERE version_id = ?
                """,
                nextStatus,
                checksum,
                validationResult.departmentsCount(),
                validationResult.categoriesCount(),
                validationResult.localRulesCount(),
                validationResult.fieldsCount(),
                toJson(validationResult),
                payload.notes(),
                versionId
        );
        persistSnapshotRows(versionId, payload);
        recordPolicyAudit(versionId, "UPDATE_DRAFT", actorId, "ROLE_NIRIKSHAN_ADMIN",
                getActiveVersionIdOrNull(), null,
                Map.of("status", nextStatus, "errors", errors.size()));

        return getVersionDetail(versionId);
    }

    @Transactional
    public Map<String, Object> importCsvBundle(
            String requestedVersionId,
            String deptCsv,
            String categoryCsv,
            String localRulesCsv,
            String fieldsCsv,
            String notes,
            boolean activateImmediately,
            String actorId) {
        ensureBaselineV1Initialized();
        String combinedSha = sha256(
                safeStr(deptCsv) + "\n---\n" + safeStr(categoryCsv) + "\n---\n" + safeStr(localRulesCsv) + "\n---\n" + safeStr(fieldsCsv)
        );

        // Idempotent repeat import check
        List<Map<String, Object>> dupes = jdbcTemplate.queryForList(
                """
                SELECT version_id, status FROM policy_versions
                WHERE checksum_sha256 = ? AND status IN ('DRAFT', 'VALIDATED', 'PUBLISHED', 'SUPERSEDED')
                ORDER BY version_number DESC LIMIT 1
                """,
                combinedSha
        );
        if (!dupes.isEmpty()) {
            String existingId = String.valueOf(dupes.get(0).get("version_id"));
            String existingStatus = String.valueOf(dupes.get(0).get("status"));
            if (activateImmediately && ("DRAFT".equals(existingStatus) || "VALIDATED".equals(existingStatus) || "SUPERSEDED".equals(existingStatus))) {
                PolicyVersionDetailDto published = publishVersion(existingId, actorId);
                return Map.of(
                        "versionId", existingId,
                        "status", published.summary().status(),
                        "duplicateSkipped", false,
                        "activated", true,
                        "detail", published
                );
            }
            return Map.of(
                    "versionId", existingId,
                    "status", "DUPLICATE_SKIPPED",
                    "existingStatus", existingStatus,
                    "duplicateSkipped", true,
                    "activated", "PUBLISHED".equals(existingStatus),
                    "detail", getVersionDetail(existingId)
            );
        }

        List<PolicyValidationErrorDto> parseErrors = new ArrayList<>();
        PolicySnapshotPayload payload = csvParser.parseCsvBundle(
                requestedVersionId,
                "HACKFUSION_CSV_IMPORT",
                notes,
                deptCsv,
                categoryCsv,
                localRulesCsv,
                fieldsCsv,
                parseErrors
        );
        List<PolicyValidationErrorDto> errors = csvParser.validateSnapshot(payload, parseErrors);
        int nextNum = nextVersionNumber();
        String versionId = resolveUniqueVersionId(
                (requestedVersionId != null && !requestedVersionId.isBlank()) ? requestedVersionId.trim() : "V" + nextNum,
                nextNum
        );
        String status = errors.isEmpty() ? "VALIDATED" : "VALIDATION_FAILED";
        PolicyValidationResultDto validationResult = new PolicyValidationResultDto(
                versionId,
                errors.isEmpty(),
                status,
                payload.departments().size(),
                payload.categories().size(),
                payload.localRules().size(),
                payload.fields().size(),
                errors
        );

        jdbcTemplate.update(
                """
                INSERT INTO policy_versions (
                    version_id, version_number, status, source_origin, checksum_sha256,
                    departments_count, categories_count, local_rules_count, fields_count,
                    validation_report, notes, created_by, validated_at
                ) VALUES (?, ?, ?, 'HACKFUSION_CSV_IMPORT', ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?)
                """,
                versionId,
                nextNum,
                status,
                combinedSha,
                validationResult.departmentsCount(),
                validationResult.categoriesCount(),
                validationResult.localRulesCount(),
                validationResult.fieldsCount(),
                toJson(validationResult),
                notes,
                actorId != null ? actorId : "ADMIN",
                errors.isEmpty() ? Timestamp.from(OffsetDateTime.now().toInstant()) : null
        );
        persistSnapshotRows(versionId, payload);
        recordPolicyAudit(versionId, errors.isEmpty() ? "IMPORT_VALIDATED" : "IMPORT_REJECTED",
                actorId, "ROLE_NIRIKSHAN_ADMIN", getActiveVersionIdOrNull(), null,
                Map.of("errorsCount", errors.size()));

        if (!errors.isEmpty()) {
            return Map.of(
                    "versionId", versionId,
                    "status", "VALIDATION_FAILED",
                    "duplicateSkipped", false,
                    "activated", false,
                    "activeVersionPreserved", safeStr(getActiveVersionIdOrNull()),
                    "validationReport", validationResult,
                    "detail", getVersionDetail(versionId)
            );
        }

        if (activateImmediately) {
            String currentActiveId = getActiveVersionIdOrNull();
            String orderError = checkForwardVersionOrderError(versionId, currentActiveId);
            if (orderError != null) {
                PolicyValidationResultDto orderReport = new PolicyValidationResultDto(
                        versionId,
                        false,
                        "VERSION_ORDER_INVALID",
                        payload.departments().size(),
                        payload.categories().size(),
                        payload.localRules().size(),
                        payload.fields().size(),
                        List.of(new PolicyValidationErrorDto("policy_version", 0, versionId, orderError))
                );
                jdbcTemplate.update(
                        "UPDATE policy_versions SET status = 'DRAFT', validation_report = ?::jsonb WHERE version_id = ?",
                        toJson(orderReport), versionId
                );
                recordPolicyAudit(versionId, "ACTIVATION_REJECTED_ORDER", actorId, "ROLE_NIRIKSHAN_ADMIN",
                        currentActiveId, null, Map.of("reason", orderError));
                return Map.of(
                        "versionId", versionId,
                        "status", "VERSION_ORDER_INVALID",
                        "duplicateSkipped", false,
                        "activated", false,
                        "activeVersionPreserved", safeStr(currentActiveId),
                        "message", orderError,
                        "validationReport", orderReport,
                        "detail", getVersionDetail(versionId)
                );
            }
            PolicyVersionDetailDto published = publishVersion(versionId, actorId);
            return Map.of(
                    "versionId", versionId,
                    "status", "PUBLISHED",
                    "duplicateSkipped", false,
                    "activated", true,
                    "detail", published
            );
        }

        return Map.of(
                "versionId", versionId,
                "status", "VALIDATED",
                "duplicateSkipped", false,
                "activated", false,
                "detail", getVersionDetail(versionId)
        );
    }

    @Transactional
    public PolicyValidationResultDto validateVersion(String versionId, String actorId) {
        Map<String, Object> existing = lockVersionRow(versionId);
        PolicySnapshotPayload payload = loadSnapshotPayload(versionId);
        List<PolicyValidationErrorDto> errors = csvParser.validateSnapshot(payload, List.of());
        String status = String.valueOf(existing.get("status"));
        String nextStatus = errors.isEmpty()
                ? ("PUBLISHED".equals(status) ? "PUBLISHED" : "VALIDATED")
                : ("PUBLISHED".equals(status) ? "PUBLISHED" : "VALIDATION_FAILED");

        PolicyValidationResultDto result = new PolicyValidationResultDto(
                versionId,
                errors.isEmpty(),
                nextStatus,
                payload.departments().size(),
                payload.categories().size(),
                payload.localRules().size(),
                payload.fields().size(),
                errors
        );
        jdbcTemplate.update(
                "UPDATE policy_versions SET status = ?, validation_report = ?::jsonb, validated_at = NOW() WHERE version_id = ?",
                nextStatus,
                toJson(result),
                versionId
        );
        recordPolicyAudit(versionId, "VALIDATE", actorId, "ROLE_NIRIKSHAN_ADMIN",
                getActiveVersionIdOrNull(), null, Map.of("valid", errors.isEmpty(), "errorsCount", errors.size()));
        return result;
    }

    public PolicyVersionDetailDto publishVersion(String versionId, String actorId) {
        synchronized (publishLock) {
            return transactionTemplate.execute(status -> activateVersionInternal(versionId, actorId, "PUBLISH", null));
        }
    }

    public PolicyVersionDetailDto rollbackToVersion(String targetVersionId, String actorId) {
        synchronized (publishLock) {
            return transactionTemplate.execute(status -> {
                String previousActive = getActiveVersionIdOrNull();
                return activateVersionInternal(targetVersionId, actorId, "ROLLBACK", previousActive);
            });
        }
    }

    private PolicyVersionDetailDto activateVersionInternal(
            String versionId,
            String actorId,
            String action,
            String rolledBackFrom) {
        Map<String, Object> row = lockVersionRow(versionId);
        String currentStatus = String.valueOf(row.get("status"));

        // Idempotent publish/rollback if already PUBLISHED
        if ("PUBLISHED".equals(currentStatus)) {
            refreshActiveCache();
            return getVersionDetail(versionId);
        }

        PolicySnapshotPayload payload = loadSnapshotPayload(versionId);
        List<PolicyValidationErrorDto> errors = csvParser.validateSnapshot(payload, List.of());
        if (!errors.isEmpty()) {
            PolicyValidationResultDto failedReport = new PolicyValidationResultDto(
                    versionId, false, "VALIDATION_FAILED",
                    payload.departments().size(), payload.categories().size(),
                    payload.localRules().size(), payload.fields().size(), errors
            );
            jdbcTemplate.update(
                    "UPDATE policy_versions SET status = 'VALIDATION_FAILED', validation_report = ?::jsonb WHERE version_id = ?",
                    toJson(failedReport), versionId
            );
            throw new IllegalArgumentException("Policy version " + versionId + " failed validation: "
                    + errors.get(0).file() + " row " + errors.get(0).rowNumber() + " — " + errors.get(0).cause());
        }

        String previousActive = getActiveVersionIdOrNull();
        if (!"ROLLBACK".equals(action)) {
            String orderError = checkForwardVersionOrderError(versionId, previousActive);
            if (orderError != null) {
                recordPolicyAudit(versionId, "ACTIVATION_REJECTED_ORDER", actorId, "ROLE_NIRIKSHAN_ADMIN",
                        previousActive, null, Map.of("reason", orderError));
                throw new IllegalStateException(orderError);
            }
        }

        // Supersede currently published version (never delete or overwrite)
        jdbcTemplate.update(
                "UPDATE policy_versions SET status = 'SUPERSEDED', superseded_at = NOW() WHERE status = 'PUBLISHED' AND version_id <> ?",
                versionId
        );

        // Publish target version
        jdbcTemplate.update(
                """
                UPDATE policy_versions
                SET status = 'PUBLISHED',
                    published_by = ?,
                    published_at = NOW(),
                    validated_at = COALESCE(validated_at, NOW()),
                    rolled_back_from_version = COALESCE(?, rolled_back_from_version)
                WHERE version_id = ?
                """,
                actorId != null ? actorId : "ADMIN",
                rolledBackFrom,
                versionId
        );

        // Sync active runtime tables additively
        syncDepartmentsAndRegistry(versionId, payload);

        // Refresh cache after commit (and immediately for in-tx reads)
        ActivePolicyCache newCache = refreshActiveCache();

        // Re-evaluate open cases without overwriting original submission date, reference, history, or completed cases
        int reevaluated = reevaluateOpenGrievances(versionId, newCache, actorId);

        recordPolicyAudit(
                versionId,
                action,
                actorId != null ? actorId : "ADMIN",
                "ROLE_NIRIKSHAN_ADMIN",
                previousActive,
                versionId,
                Map.of(
                        "reevaluatedOpenCases", reevaluated,
                        "departments", payload.departments().size(),
                        "categories", payload.categories().size(),
                        "localRules", payload.localRules().size(),
                        "fields", payload.fields().size()
                )
        );
        auditService.recordEvent(
                actorId != null ? actorId : "ADMIN",
                "ROLE_NIRIKSHAN_ADMIN",
                null,
                null,
                "POLICY_" + action,
                "PolicyVersion",
                versionId,
                UUID.randomUUID().toString(),
                "SUCCESS",
                "Active policy transitioned from " + previousActive + " to " + versionId
        );

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    refreshActiveCache();
                }
            });
        }

        return getVersionDetail(versionId);
    }

    private void syncDepartmentsAndRegistry(String versionId, PolicySnapshotPayload payload) {
        for (PolicyDepartmentRule d : payload.departments()) {
            jdbcTemplate.update(
                    """
                    INSERT INTO departments (
                        code, name, description, active, service_scope, jurisdiction_type,
                        jurisdiction_mapping, contact_email_demo, contact_channel, mock_webhook_id,
                        is_real_contact, notes
                    ) VALUES (?, ?, ?, TRUE, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (code) DO UPDATE SET
                        name = EXCLUDED.name,
                        service_scope = EXCLUDED.service_scope,
                        jurisdiction_type = EXCLUDED.jurisdiction_type,
                        jurisdiction_mapping = EXCLUDED.jurisdiction_mapping,
                        contact_email_demo = EXCLUDED.contact_email_demo,
                        contact_channel = EXCLUDED.contact_channel,
                        mock_webhook_id = EXCLUDED.mock_webhook_id,
                        is_real_contact = EXCLUDED.is_real_contact,
                        notes = EXCLUDED.notes,
                        active = TRUE
                    """,
                    d.departmentId(),
                    d.departmentName(),
                    d.serviceScope(),
                    d.serviceScope(),
                    d.jurisdictionType(),
                    d.jurisdictionMapping(),
                    d.contactEmailDemo(),
                    d.contactChannel(),
                    d.mockWebhookId(),
                    d.isRealContact(),
                    d.notes()
            );
        }

        Set<String> activeCatIds = new HashSet<>();
        for (PolicyCategoryRule c : payload.categories()) {
            activeCatIds.add(c.categoryId());
            jdbcTemplate.update(
                    """
                    INSERT INTO grievance_category_registry (
                        category_id, category_name, subcategory, department_code, sla_days,
                        sensitive, identity_hiding, default_priority, auto_resolution_allowed,
                        default_assignee, policy_note, dataset_version, active,
                        required_fields, evidence_mode, escalation_hours
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?, ?, ?)
                    ON CONFLICT (category_id) DO UPDATE SET
                        category_name = EXCLUDED.category_name,
                        subcategory = EXCLUDED.subcategory,
                        department_code = EXCLUDED.department_code,
                        sla_days = EXCLUDED.sla_days,
                        sensitive = EXCLUDED.sensitive,
                        identity_hiding = EXCLUDED.identity_hiding,
                        default_priority = EXCLUDED.default_priority,
                        auto_resolution_allowed = EXCLUDED.auto_resolution_allowed,
                        default_assignee = EXCLUDED.default_assignee,
                        policy_note = EXCLUDED.policy_note,
                        dataset_version = EXCLUDED.dataset_version,
                        active = TRUE,
                        required_fields = EXCLUDED.required_fields,
                        evidence_mode = EXCLUDED.evidence_mode,
                        escalation_hours = EXCLUDED.escalation_hours
                    """,
                    c.categoryId(),
                    c.categoryName(),
                    c.subcategory(),
                    c.responsibleDepartmentId(),
                    c.slaDays(),
                    c.sensitive(),
                    c.identityHiding(),
                    c.defaultPriority(),
                    c.autoResolutionAllowed(),
                    c.defaultAssignee(),
                    c.policyNote(),
                    versionId,
                    c.requiredFields(),
                    c.evidenceMode(),
                    c.escalationHours()
            );
        }
    }

    private int reevaluateOpenGrievances(String versionId, ActivePolicyCache cache, String actorId) {
        if (cache == null) return 0;
        List<CitizenDevelopmentRequest> all = requestRepository.findAll();
        int updated = 0;
        for (CitizenDevelopmentRequest req : all) {
            String status = req.getStatus() != null ? req.getStatus().toUpperCase(Locale.ROOT) : "SUBMITTED";
            if ("CLOSED".equals(status) || "RESOLVED".equals(status) || "REJECTED".equals(status) || "NOT_ELIGIBLE".equals(status)) {
                continue; // Preserve completed/resolved/rejected history intact
            }
            if (req.getCategoryId() == null || req.getCategoryId().isBlank()) {
                continue;
            }
            PolicyCategoryRule cat = cache.categoriesById().get(req.getCategoryId().trim().toUpperCase(Locale.ROOT));
            if (cat == null) {
                continue;
            }

            OffsetDateTime originalCreated = req.getCreatedAt() != null ? req.getCreatedAt() : OffsetDateTime.now();
            String previousDeptCode = req.getAssignedDepartmentCode();
            EffectivePolicyDecision decision = evaluateAgainstCache(
                    cache,
                    req.getCategoryId(),
                    req.getBlockTaluka(),
                    originalCreated.toLocalDate(),
                    req.getIntakeAnswersJson()
            );

            req.setPolicyVersionId(versionId);
            req.setAssignedDepartmentCode(decision.departmentId());
            req.setAssignedAuthorityRef(decision.dutyOfficer());
            // Due date = original submission date + effective SLA in calendar days
            OffsetDateTime newDue = originalCreated.plusDays(decision.slaDays());
            req.setResponseDeadlineAt(newDue);
            req.setResolutionTargetAt(newDue);
            req.setEvidenceMode(decision.evidenceMode());
            req.setEscalationHoursSpec(decision.escalationHours());
            req.setConfidential(decision.sensitive() || decision.identityHiding());
            if (decision.missingOrInvalidFields().isEmpty()) {
                req.setMissingOrInvalidFields(null);
            } else {
                req.setMissingOrInvalidFields(String.join("|", decision.missingOrInvalidFields()));
            }
            requestRepository.save(req);

            // Sync existing active CaseAssignment work orders IN PLACE when department changes (never duplicate)
            if (caseAssignmentRepository != null && departmentRepository != null
                    && decision.departmentId() != null
                    && (previousDeptCode == null || !previousDeptCode.equalsIgnoreCase(decision.departmentId()))) {
                Department newDept = departmentRepository.findByCodeIgnoreCase(decision.departmentId()).orElse(null);
                if (newDept != null) {
                    List<CaseAssignment> existingAssignments = caseAssignmentRepository
                            .findByTargetTypeAndTargetIdOrderByAssignedAtDesc("REQUEST", req.getId());
                    for (CaseAssignment ca : existingAssignments) {
                        String caStatus = ca.getStatus() != null ? ca.getStatus().toUpperCase(Locale.ROOT) : "";
                        if ("COMPLETED".equals(caStatus) || "TRANSFERRED".equals(caStatus) || "CLOSED".equals(caStatus)) {
                            continue;
                        }
                        String prevDept = ca.getDepartment() != null ? ca.getDepartment().getCode() : "NONE";
                        if (newDept.getCode().equalsIgnoreCase(prevDept)) {
                            continue;
                        }
                        ca.setDepartment(newDept);
                        ca.setRoutingReason("Updated in place under policy " + versionId
                                + ": department rerouted from " + prevDept + " to " + newDept.getCode()
                                + " (no duplicate work order created).");
                        caseAssignmentRepository.save(ca);
                        if (caseAssignmentHistoryRepository != null) {
                            CaseAssignmentHistory ch = new CaseAssignmentHistory();
                            ch.setAssignment(ca);
                            ch.setPreviousStatus(ca.getStatus());
                            ch.setNewStatus(ca.getStatus());
                            ch.setPreviousInspectorRef(ca.getInspectorActorRef());
                            ch.setNewInspectorRef(ca.getInspectorActorRef());
                            ch.setReason("Policy " + versionId + " updated department owner from " + prevDept + " to " + newDept.getCode());
                            ch.setChangedByActor(actorId != null ? actorId : "POLICY_ENGINE");
                            caseAssignmentHistoryRepository.save(ch);
                        }
                    }
                }
            }

            RequestStatusHistory hist = new RequestStatusHistory();
            hist.setRequestId(req.getId());
            hist.setPreviousStatus(req.getStatus());
            hist.setNewStatus(req.getStatus());
            hist.setChangedByActor(actorId != null ? actorId : "POLICY_ENGINE");
            hist.setChangedByRole("ROLE_NIRIKSHAN_ADMIN");
            hist.setReason("Re-evaluated under policy " + versionId + ": dept=" + decision.departmentId()
                    + ", slaDays=" + decision.slaDays() + ", evidenceMode=" + decision.evidenceMode());
            historyRepository.save(hist);
            updated++;
        }
        return updated;
    }

    public EffectivePolicyDecision evaluateEffectivePolicy(
            String categoryId,
            String taluka,
            LocalDate submittedOn,
            String answersJson) {
        ActivePolicyCache cache = getOrLoadActiveCache();
        if (cache == null) {
            throw new IllegalStateException("No published policy version is currently active.");
        }
        return evaluateAgainstCache(cache, categoryId, taluka, submittedOn, answersJson);
    }

    public Optional<EffectivePolicyDecision> tryEvaluateEffectivePolicy(
            String categoryId,
            String taluka,
            LocalDate submittedOn,
            String answersJson) {
        if (categoryId == null || categoryId.isBlank()) return Optional.empty();
        ActivePolicyCache cache = getOrLoadActiveCache();
        if (cache == null) return Optional.empty();
        if (!cache.categoriesById().containsKey(categoryId.trim().toUpperCase(Locale.ROOT))) {
            return Optional.empty();
        }
        return Optional.of(evaluateAgainstCache(cache, categoryId, taluka, submittedOn, answersJson));
    }

    private EffectivePolicyDecision evaluateAgainstCache(
            ActivePolicyCache cache,
            String categoryId,
            String taluka,
            LocalDate submittedOn,
            String answersJson) {
        String normCat = categoryId.trim().toUpperCase(Locale.ROOT);
        PolicyCategoryRule cat = cache.categoriesById().get(normCat);
        if (cat == null) {
            throw new IllegalArgumentException("Unknown category_id in active policy " + cache.summary().versionId() + ": " + categoryId);
        }

        PolicyLocalRule matchedRule = null;
        if (taluka != null && !taluka.isBlank()) {
            matchedRule = cache.localRulesByKey().get(localRuleKey(normCat, taluka));
        }

        String deptId = matchedRule != null ? matchedRule.departmentId() : cat.responsibleDepartmentId();
        int slaDays = matchedRule != null ? matchedRule.slaDays() : cat.slaDays();
        PolicyDepartmentRule dept = cache.departmentsById().get(deptId);
        String deptName = dept != null ? dept.departmentName() : (cat.responsibleDepartment() != null ? cat.responsibleDepartment() : deptId);
        String dutyOfficer = deptName + " - Duty Officer (Demo)";
        if (matchedRule == null && cat.defaultAssignee() != null && !cat.defaultAssignee().isBlank()) {
            dutyOfficer = cat.defaultAssignee();
        }
        String mockWebhook = dept != null ? dept.mockWebhookId() : null;

        boolean masterProtected = cat.sensitive() || cat.identityHiding() || !cat.autoResolutionAllowed();
        boolean humanReview = masterProtected || (matchedRule != null && matchedRule.requireReview());

        List<String> requiredFields = PolicyCsvBundleParser.splitPipe(cat.requiredFields());
        List<String> missingOrInvalid = csvParser.validateAnswersAgainstFields(requiredFields, cache.fieldsById(), answersJson);

        LocalDate baseDate = submittedOn != null ? submittedOn : LocalDate.now(ZoneOffset.UTC);
        LocalDate dueDate = baseDate.plusDays(slaDays);
        String evidenceMode = (cat.evidenceMode() != null && !cat.evidenceMode().isBlank()) ? cat.evidenceMode() : "standard";
        String escHours = (cat.escalationHours() != null && !cat.escalationHours().isBlank())
                ? cat.escalationHours() : DEFAULT_ESCALATION_HOURS;

        return new EffectivePolicyDecision(
                cache.summary().versionId(),
                cat.categoryId(),
                cat.categoryName(),
                cat.subcategory(),
                deptId,
                deptName,
                dutyOfficer,
                mockWebhook,
                slaDays,
                dueDate,
                cat.sensitive(),
                cat.identityHiding(),
                humanReview,
                cat.autoResolutionAllowed() && !masterProtected,
                evidenceMode,
                escHours,
                requiredFields,
                missingOrInvalid,
                matchedRule != null
        );
    }

    @Transactional
    public Map<String, Object> advanceEscalationLevel(String referenceId, String actorId) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId)
                .orElseThrow(() -> new IllegalArgumentException("Grievance not found: " + referenceId));

        String spec = (req.getEscalationHoursSpec() != null && !req.getEscalationHoursSpec().isBlank())
                ? req.getEscalationHoursSpec() : DEFAULT_ESCALATION_HOURS;
        int[] windows = PolicyCsvBundleParser.parseEscalationHours(spec);
        if (windows == null) windows = new int[]{24, 12};

        int currentLevel = req.getEscalationLevel();
        int nextLevel = Math.min(2, currentLevel + 1);
        OffsetDateTime now = OffsetDateTime.now();

        if (currentLevel >= 2 && req.isHumanInterventionFlagged()) {
            // Single trigger counted once at top level
            return Map.of(
                    "referenceId", req.getReferenceId(),
                    "escalationLevel", req.getEscalationLevel(),
                    "humanInterventionFlagged", true,
                    "escalationDeadlineAt", req.getEscalationDeadlineAt() != null ? req.getEscalationDeadlineAt().toString() : "",
                    "alreadyFlagged", true
            );
        }

        req.setEscalationLevel(nextLevel);
        req.setEscalationTimerStartedAt(now);
        if (nextLevel == 1) {
            req.setEscalationDeadlineAt(now.plusHours(windows[0]));
        } else {
            req.setEscalationDeadlineAt(now.plusHours(windows[1]));
            req.setHumanInterventionFlagged(true);
        }
        requestRepository.save(req);

        RequestStatusHistory hist = new RequestStatusHistory();
        hist.setRequestId(req.getId());
        hist.setPreviousStatus(req.getStatus());
        hist.setNewStatus(req.getStatus());
        hist.setChangedByActor(actorId != null ? actorId : "SYSTEM_ESCALATION");
        hist.setChangedByRole("ROLE_NIRIKSHAN_ADMIN");
        hist.setReason("Escalation level advanced to " + nextLevel + " (window=" + spec + ")"
                + (req.isHumanInterventionFlagged() ? "; flagged for human intervention." : "."));
        historyRepository.save(hist);

        return Map.of(
                "referenceId", req.getReferenceId(),
                "escalationLevel", req.getEscalationLevel(),
                "humanInterventionFlagged", req.isHumanInterventionFlagged(),
                "escalationDeadlineAt", req.getEscalationDeadlineAt().toString(),
                "alreadyFlagged", false
        );
    }

    public PolicyVersionDetailDto getActivePolicyDetail() {
        ActivePolicyCache cache = getOrLoadActiveCache();
        if (cache == null) {
            throw new IllegalStateException("No published policy version is currently active.");
        }
        return getVersionDetail(cache.summary().versionId());
    }

    public PublicActiveIntakeSchemaDto getPublicActiveIntakeSchema() {
        ActivePolicyCache cache = getOrLoadActiveCache();
        if (cache == null) {
            return new PublicActiveIntakeSchemaDto("UNINITIALIZED", 0, null, List.of(), List.of());
        }
        List<PublicIntakeCategoryDto> cats = cache.categoriesById().values().stream()
                .map(c -> new PublicIntakeCategoryDto(
                        c.categoryId(),
                        c.categoryName(),
                        c.subcategory(),
                        c.responsibleDepartmentId(),
                        c.slaDays(),
                        c.sensitive(),
                        c.identityHiding(),
                        PolicyCsvBundleParser.splitPipe(c.requiredFields()),
                        c.evidenceMode() != null ? c.evidenceMode() : "standard"
                ))
                .toList();
        List<PublicIntakeFieldDto> fields = cache.fieldsById().values().stream()
                .map(f -> new PublicIntakeFieldDto(f.fieldId(), f.prompt(), f.type(), f.constraint()))
                .toList();
        return new PublicActiveIntakeSchemaDto(
                cache.summary().versionId(),
                cache.summary().versionNumber(),
                cache.summary().publishedAt(),
                cats,
                fields
        );
    }

    public List<PolicyVersionSummaryDto> listVersions() {
        ensureBaselineV1Initialized();
        return jdbcTemplate.queryForList(
                "SELECT * FROM policy_versions ORDER BY version_number DESC"
        ).stream().map(this::mapSummary).toList();
    }

    public PolicyVersionDetailDto getVersionDetail(String versionId) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM policy_versions WHERE version_id = ?", versionId
        );
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("Policy version not found: " + versionId);
        }
        PolicyVersionSummaryDto summary = mapSummary(rows.get(0));
        PolicySnapshotPayload payload = loadSnapshotPayload(versionId);
        PolicyValidationResultDto report = null;
        Object rawReport = rows.get(0).get("validation_report");
        if (rawReport != null) {
            try {
                report = objectMapper.readValue(rawReport.toString(), PolicyValidationResultDto.class);
            } catch (Exception ignored) {}
        }
        return new PolicyVersionDetailDto(summary, payload, report);
    }

    public List<PolicyAuditEventDto> listAuditEvents(String versionId) {
        List<Map<String, Object>> rows = (versionId != null && !versionId.isBlank())
                ? jdbcTemplate.queryForList("SELECT * FROM policy_audit_events WHERE version_id = ? ORDER BY created_at DESC LIMIT 100", versionId)
                : jdbcTemplate.queryForList("SELECT * FROM policy_audit_events ORDER BY created_at DESC LIMIT 100");
        return rows.stream().map(r -> {
            Map<String, Object> details = Map.of();
            if (r.get("details") != null) {
                try {
                    details = objectMapper.readValue(r.get("details").toString(), new TypeReference<>() {});
                } catch (Exception ignored) {}
            }
            return new PolicyAuditEventDto(
                    String.valueOf(r.get("id")),
                    String.valueOf(r.get("version_id")),
                    String.valueOf(r.get("action")),
                    String.valueOf(r.get("actor_id")),
                    String.valueOf(r.get("actor_role")),
                    r.get("previous_active_version") != null ? String.valueOf(r.get("previous_active_version")) : null,
                    r.get("new_active_version") != null ? String.valueOf(r.get("new_active_version")) : null,
                    details,
                    toOffsetDateTime(r.get("created_at"))
            );
        }).toList();
    }

    private PolicySnapshotPayload loadSnapshotPayload(String versionId) {
        List<PolicyDepartmentRule> depts = jdbcTemplate.queryForList(
                "SELECT * FROM policy_department_snapshots WHERE version_id = ? ORDER BY department_id",
                versionId
        ).stream().map(r -> new PolicyDepartmentRule(
                str(r.get("department_id")),
                str(r.get("department_name")),
                str(r.get("service_scope")),
                str(r.get("jurisdiction_type")),
                str(r.get("jurisdiction_mapping")),
                str(r.get("contact_email_demo")),
                str(r.get("contact_channel")),
                str(r.get("mock_webhook_id")),
                Boolean.TRUE.equals(r.get("is_real_contact")),
                str(r.get("notes"))
        )).toList();

        List<PolicyCategoryRule> cats = jdbcTemplate.queryForList(
                "SELECT * FROM policy_category_snapshots WHERE version_id = ? ORDER BY category_id",
                versionId
        ).stream().map(r -> new PolicyCategoryRule(
                str(r.get("category_id")),
                str(r.get("category_name")),
                str(r.get("subcategory")),
                str(r.get("responsible_department_id")),
                str(r.get("responsible_department")),
                str(r.get("default_assignee")),
                ((Number) r.get("sla_days")).intValue(),
                Boolean.TRUE.equals(r.get("sensitive")),
                Boolean.TRUE.equals(r.get("identity_hiding")),
                str(r.get("default_priority")),
                Boolean.TRUE.equals(r.get("auto_resolution_allowed")),
                str(r.get("policy_note")),
                str(r.get("required_fields")),
                r.get("evidence_mode") != null ? str(r.get("evidence_mode")) : null,
                r.get("escalation_hours") != null ? str(r.get("escalation_hours")) : null
        )).toList();

        List<PolicyLocalRule> rules = jdbcTemplate.queryForList(
                "SELECT * FROM policy_local_rule_snapshots WHERE version_id = ? ORDER BY category_id, taluka",
                versionId
        ).stream().map(r -> new PolicyLocalRule(
                str(r.get("category_id")),
                str(r.get("taluka")),
                str(r.get("department_id")),
                ((Number) r.get("sla_days")).intValue(),
                Boolean.TRUE.equals(r.get("require_review"))
        )).toList();

        List<PolicyFieldDefinition> fields = jdbcTemplate.queryForList(
                "SELECT * FROM policy_field_snapshots WHERE version_id = ? ORDER BY field_id",
                versionId
        ).stream().map(r -> new PolicyFieldDefinition(
                str(r.get("field_id")),
                str(r.get("prompt")),
                str(r.get("field_type")),
                str(r.get("constraint_expr"))
        )).toList();

        return new PolicySnapshotPayload(versionId, null, null, depts, cats, rules, fields);
    }

    private void persistSnapshotRows(String versionId, PolicySnapshotPayload payload) {
        if (payload.departments() != null) {
            Set<String> seen = new HashSet<>();
            for (PolicyDepartmentRule d : payload.departments()) {
                if (d.departmentId() == null || d.departmentId().isBlank() || !seen.add(d.departmentId())) continue;
                jdbcTemplate.update(
                        """
                        INSERT INTO policy_department_snapshots (
                            version_id, department_id, department_name, service_scope, jurisdiction_type,
                            jurisdiction_mapping, contact_email_demo, contact_channel, mock_webhook_id,
                            is_real_contact, notes
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT DO NOTHING
                        """,
                        versionId, d.departmentId(), d.departmentName(), d.serviceScope(), d.jurisdictionType(),
                        d.jurisdictionMapping(), d.contactEmailDemo(), d.contactChannel(), d.mockWebhookId(),
                        d.isRealContact(), d.notes()
                );
            }
        }
        if (payload.categories() != null) {
            Set<String> seen = new HashSet<>();
            for (PolicyCategoryRule c : payload.categories()) {
                if (c.categoryId() == null || c.categoryId().isBlank() || !seen.add(c.categoryId())) continue;
                jdbcTemplate.update(
                        """
                        INSERT INTO policy_category_snapshots (
                            version_id, category_id, category_name, subcategory, responsible_department_id,
                            responsible_department, default_assignee, sla_days, sensitive, identity_hiding,
                            default_priority, auto_resolution_allowed, policy_note, required_fields,
                            evidence_mode, escalation_hours
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT DO NOTHING
                        """,
                        versionId, c.categoryId(), c.categoryName(), c.subcategory(), c.responsibleDepartmentId(),
                        c.responsibleDepartment(), c.defaultAssignee(), c.slaDays(), c.sensitive(), c.identityHiding(),
                        c.defaultPriority(), c.autoResolutionAllowed(), c.policyNote(), c.requiredFields(),
                        c.evidenceMode(), c.escalationHours()
                );
            }
        }
        if (payload.localRules() != null) {
            Set<String> seen = new HashSet<>();
            for (PolicyLocalRule lr : payload.localRules()) {
                String k = localRuleKey(lr.categoryId(), lr.taluka());
                if (lr.categoryId() == null || lr.taluka() == null || !seen.add(k)) continue;
                jdbcTemplate.update(
                        """
                        INSERT INTO policy_local_rule_snapshots (
                            version_id, category_id, taluka, department_id, sla_days, require_review
                        ) VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT DO NOTHING
                        """,
                        versionId, lr.categoryId(), lr.taluka(), lr.departmentId(), lr.slaDays(), lr.requireReview()
                );
            }
        }
        if (payload.fields() != null) {
            Set<String> seen = new HashSet<>();
            for (PolicyFieldDefinition f : payload.fields()) {
                if (f.fieldId() == null || f.fieldId().isBlank() || !seen.add(f.fieldId())) continue;
                jdbcTemplate.update(
                        """
                        INSERT INTO policy_field_snapshots (
                            version_id, field_id, prompt, field_type, constraint_expr
                        ) VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT DO NOTHING
                        """,
                        versionId, f.fieldId(), f.prompt(), f.type(), f.constraint()
                );
            }
        }
    }

    private Map<String, Object> lockVersionRow(String versionId) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM policy_versions WHERE version_id = ? FOR UPDATE", versionId
        );
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("Policy version not found: " + versionId);
        }
        return rows.get(0);
    }

    private int nextVersionNumber() {
        Integer max = jdbcTemplate.queryForObject("SELECT COALESCE(MAX(version_number), 0) FROM policy_versions", Integer.class);
        return (max != null ? max : 0) + 1;
    }

    private String resolveUniqueVersionId(String requested, int nextNum) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM policy_versions WHERE version_id = ?", Integer.class, requested
        );
        if (exists == null || exists == 0) {
            return requested;
        }
        return requested + "-rev" + nextNum;
    }

    private String getActiveVersionIdOrNull() {
        List<String> ids = jdbcTemplate.queryForList(
                "SELECT version_id FROM policy_versions WHERE status = 'PUBLISHED' ORDER BY version_number DESC LIMIT 1",
                String.class
        );
        return ids.isEmpty() ? null : ids.get(0);
    }

    private void recordPolicyAudit(
            String versionId,
            String action,
            String actorId,
            String actorRole,
            String prevActive,
            String newActive,
            Map<String, Object> details) {
        jdbcTemplate.update(
                """
                INSERT INTO policy_audit_events (
                    version_id, action, actor_id, actor_role, previous_active_version, new_active_version, details
                ) VALUES (?, ?, ?, ?, ?, ?, ?::jsonb)
                """,
                versionId,
                action,
                actorId != null ? actorId : "SYSTEM",
                actorRole != null ? actorRole : "SYSTEM",
                prevActive,
                newActive,
                toJson(details != null ? details : Map.of())
        );
    }

    private PolicyVersionSummaryDto mapSummary(Map<String, Object> r) {
        return new PolicyVersionSummaryDto(
                str(r.get("version_id")),
                ((Number) r.get("version_number")).intValue(),
                str(r.get("status")),
                str(r.get("source_origin")),
                str(r.get("checksum_sha256")),
                ((Number) r.get("departments_count")).intValue(),
                ((Number) r.get("categories_count")).intValue(),
                ((Number) r.get("local_rules_count")).intValue(),
                ((Number) r.get("fields_count")).intValue(),
                r.get("notes") != null ? str(r.get("notes")) : null,
                str(r.get("created_by")),
                toOffsetDateTime(r.get("created_at")),
                toOffsetDateTime(r.get("validated_at")),
                r.get("published_by") != null ? str(r.get("published_by")) : null,
                toOffsetDateTime(r.get("published_at")),
                toOffsetDateTime(r.get("superseded_at")),
                r.get("rolled_back_from_version") != null ? str(r.get("rolled_back_from_version")) : null
        );
    }

    private static String checkForwardVersionOrderError(String targetVersionId, String activeVersionId) {
        if (targetVersionId == null || activeVersionId == null) return null;
        Integer targetNum = parseCanonicalVersionNumber(targetVersionId);
        Integer activeNum = parseCanonicalVersionNumber(activeVersionId);
        if (targetNum != null && activeNum != null && targetNum > activeNum + 1) {
            return "Out-of-order policy activation rejected: active version is " + activeVersionId
                    + "; activate V" + (activeNum + 1) + " before " + targetVersionId + ".";
        }
        return null;
    }

    private static Integer parseCanonicalVersionNumber(String versionId) {
        if (versionId == null) return null;
        String trimmed = versionId.trim().toUpperCase(Locale.ROOT);
        if (!trimmed.matches("V\\d+")) return null;
        try {
            return Integer.parseInt(trimmed.substring(1));
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static String localRuleKey(String categoryId, String taluka) {
        return safeStr(categoryId).trim().toUpperCase(Locale.ROOT) + "|" + safeStr(taluka).trim().toLowerCase(Locale.ROOT);
    }

    private String computePayloadChecksum(PolicySnapshotPayload payload) {
        return sha256(toJson(payload));
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception ex) {
            return "{}";
        }
    }

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private static String readClasspath(String path) throws Exception {
        ClassPathResource res = new ClassPathResource(path);
        try (InputStream is = res.getInputStream()) {
            return new String(is.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static OffsetDateTime toOffsetDateTime(Object val) {
        if (val == null) return null;
        if (val instanceof OffsetDateTime odt) return odt;
        if (val instanceof Timestamp ts) return ts.toInstant().atOffset(ZoneOffset.UTC);
        return null;
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static String safeStr(String s) {
        return s == null ? "" : s;
    }
}
