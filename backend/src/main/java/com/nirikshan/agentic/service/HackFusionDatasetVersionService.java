package com.nirikshan.agentic.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.audit.AuditService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Date;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Safe staging, schema-diff validation, atomic activation, archiving, and rollback
 * for future official HackFusion reference datasets.
 * Never deletes or overwrites citizen complaints, disputes, resolution history, or audit logs.
 */
@Service
public class HackFusionDatasetVersionService {

    private static final Set<String> REQUIRED_DEPT_COLS = Set.of(
            "department_id", "department_name", "service_scope", "jurisdiction_type",
            "jurisdiction_mapping", "contact_email_demo", "contact_channel", "mock_webhook_id", "is_real_contact"
    );
    private static final Set<String> REQUIRED_CAT_COLS = Set.of(
            "category_id", "category", "subcategory", "responsible_department_id",
            "sla_days", "sensitive", "identity_hiding", "default_priority", "auto_resolution_allowed"
    );
    private static final Set<String> REQUIRED_HIST_COLS = Set.of(
            "grievance_id", "complaint_text", "category_id", "category", "subcategory",
            "department_id", "status", "priority", "sla_days"
    );

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;
    private final RagVectorPersistenceService ragVectorService;
    private final RestClient aiRestClient;

    @Autowired(required = false)
    private AuditService auditService;

    public HackFusionDatasetVersionService(
            JdbcTemplate jdbcTemplate,
            ObjectMapper objectMapper,
            RagVectorPersistenceService ragVectorService) {
        this(jdbcTemplate, objectMapper, ragVectorService, RestClient.builder(), "http://localhost:8000");
    }

    @Autowired
    public HackFusionDatasetVersionService(
            JdbcTemplate jdbcTemplate,
            ObjectMapper objectMapper,
            RagVectorPersistenceService ragVectorService,
            RestClient.Builder restClientBuilder,
            @Value("${nirikshan.ai-service.base-url:http://localhost:8000}") String aiBaseUrl) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
        this.ragVectorService = ragVectorService;
        this.aiRestClient = restClientBuilder.baseUrl(aiBaseUrl).build();
    }

    @Transactional
    public Map<String, Object> stageAndValidate(
            String deptCsv, String catCsv, String histCsv, String dataOrigin, String actorId) {
        String versionId = "HF-" + System.currentTimeMillis();
        String normalizedOrigin = "OFFICIAL_HACKFUSION".equalsIgnoreCase(dataOrigin)
                ? "OFFICIAL_HACKFUSION" : "SYNTHETIC_DEMO";

        String deptSha = sha256(deptCsv);
        String catSha = sha256(catCsv);
        String histSha = sha256(histCsv);

        List<Map<String, Object>> dupes = jdbcTemplate.queryForList(
                """
                SELECT version_id, status FROM hackfusion_dataset_versions
                WHERE dept_checksum = ? AND cat_checksum = ? AND hist_checksum = ?
                  AND status IN ('STAGED', 'ACTIVE')
                ORDER BY created_at DESC LIMIT 1
                """,
                deptSha, catSha, histSha
        );
        if (!dupes.isEmpty()) {
            return Map.of(
                    "versionId", dupes.get(0).get("version_id"),
                    "status", "DUPLICATE_SKIPPED",
                    "existingStatus", dupes.get(0).get("status"),
                    "dataOrigin", normalizedOrigin,
                    "message", "Identical dataset checksums already staged or active; duplicate ingestion prevented."
            );
        }

        List<Map<String, String>> deptRows = HackFusionDatasetIngestionService.parseCsv(deptCsv);
        List<Map<String, String>> catRows = HackFusionDatasetIngestionService.parseCsv(catCsv);
        List<Map<String, String>> histRows = HackFusionDatasetIngestionService.parseCsv(histCsv);

        List<String> errors = new ArrayList<>();
        Map<String, Object> schemaDiffs = new LinkedHashMap<>();
        schemaDiffs.put("department_directory", checkSchema(deptRows, REQUIRED_DEPT_COLS, errors, "department_directory.csv"));
        schemaDiffs.put("grievance_category_master", checkSchema(catRows, REQUIRED_CAT_COLS, errors, "grievance_category_master.csv"));
        schemaDiffs.put("mock_grievance_history", checkSchema(histRows, REQUIRED_HIST_COLS, errors, "mock_grievance_history.csv"));

        Set<String> stagedDeptIds = new HashSet<>(jdbcTemplate.queryForList("SELECT code FROM departments", String.class));
        for (int i = 0; i < deptRows.size(); i++) {
            Map<String, String> r = deptRows.get(i);
            String id = trim(r.get("department_id"));
            String name = trim(r.get("department_name"));
            if (id.isEmpty() || name.isEmpty()) {
                errors.add("department_directory row " + (i + 2) + ": missing department_id or department_name");
            } else {
                stagedDeptIds.add(id);
            }
        }

        Set<String> seenCatIds = new HashSet<>();
        Set<String> stagedCatIds = new HashSet<>(jdbcTemplate.queryForList("SELECT category_id FROM grievance_category_registry", String.class));
        for (int i = 0; i < catRows.size(); i++) {
            Map<String, String> r = catRows.get(i);
            String cid = trim(r.get("category_id"));
            String cname = trim(r.get("category"));
            String did = trim(r.get("responsible_department_id"));
            Integer sla = parseIntOrNull(r.get("sla_days"));
            boolean sensitive = parseBool(r.get("sensitive"), false);
            boolean identityHiding = parseBool(r.get("identity_hiding"), false);
            boolean autoRes = parseBool(r.get("auto_resolution_allowed"), false);
            if (!cid.isEmpty() && !seenCatIds.add(cid)) {
                errors.add("grievance_category_master row " + (i + 2) + ": duplicate category_id '" + cid + "'");
            }
            if ((sensitive || identityHiding) && autoRes) {
                errors.add("grievance_category_master row " + (i + 2) + " (" + cid + "): unsafe closure — protected category cannot set auto_resolution_allowed=True");
            }
            if (cid.isEmpty() || cname.isEmpty() || !stagedDeptIds.contains(did) || sla == null || sla <= 0) {
                errors.add("grievance_category_master row " + (i + 2) + ": invalid category_id/department_id/sla_days (" + cid + ")");
            } else {
                stagedCatIds.add(cid);
            }
        }

        for (int i = 0; i < histRows.size(); i++) {
            Map<String, String> r = histRows.get(i);
            String gid = trim(r.get("grievance_id"));
            String text = trim(r.get("complaint_text"));
            String cid = trim(r.get("category_id"));
            String did = trim(r.get("department_id"));
            Integer sla = parseIntOrNull(r.get("sla_days"));
            if (gid.isEmpty() || text.isEmpty() || !stagedCatIds.contains(cid) || !stagedDeptIds.contains(did) || sla == null || sla <= 0) {
                errors.add("mock_grievance_history row " + (i + 2) + ": invalid FK/text/sla (" + gid + ")");
            }
        }

        String status = errors.isEmpty() ? "STAGED" : "VALIDATION_FAILED";
        Map<String, Object> report = new LinkedHashMap<>();
        report.put("versionId", versionId);
        report.put("dataOrigin", normalizedOrigin);
        report.put("status", status);
        report.put("departmentRows", deptRows.size());
        report.put("categoryRows", catRows.size());
        report.put("historyRows", histRows.size());
        report.put("schemaDiffs", schemaDiffs);
        report.put("errorCount", errors.size());
        report.put("errors", errors.size() > 30 ? errors.subList(0, 30) : errors);

        jdbcTemplate.update(
                """
                INSERT INTO hackfusion_dataset_versions (
                    version_id, data_origin, status, dept_checksum, cat_checksum, hist_checksum,
                    validation_report, created_by, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?)
                """,
                versionId, normalizedOrigin, status,
                sha256(deptCsv), sha256(catCsv), sha256(histCsv),
                toJson(report), actorId != null ? actorId : "SYSTEM", OffsetDateTime.now()
        );

        insertStagingRows(versionId, "DEPARTMENT", deptRows);
        insertStagingRows(versionId, "CATEGORY", catRows);
        insertStagingRows(versionId, "HISTORY", histRows);
        return report;
    }

    @Transactional
    public Map<String, Object> activateVersion(String versionId, boolean confirm, String actorId) {
        if (!confirm) {
            throw new IllegalArgumentException("Explicit confirmation (confirm=true) is required before replacing active datasets.");
        }
        Map<String, Object> ver = jdbcTemplate.queryForMap(
                "SELECT version_id, data_origin, status FROM hackfusion_dataset_versions WHERE version_id = ?",
                versionId
        );
        String status = String.valueOf(ver.get("status"));
        if (!"STAGED".equals(status)) {
            throw new IllegalStateException("Dataset version " + versionId + " cannot be activated from status " + status);
        }
        String dataOrigin = String.valueOf(ver.get("data_origin"));

        // 1. Archive currently active historical_grievance_cases before replacement
        String prevActiveVersion = queryActiveVersionId();
        archiveActiveHistoricalCases(prevActiveVersion);
        jdbcTemplate.update(
                "UPDATE hackfusion_dataset_versions SET status = 'ARCHIVED', archived_at = ? WHERE status = 'ACTIVE'",
                OffsetDateTime.now()
        );

        // 2. Apply staged departments (additive upsert, never deleting referenced departments)
        List<Map<String, String>> deptRows = loadStagedRows(versionId, "DEPARTMENT");
        for (Map<String, String> r : deptRows) {
            String code = trim(r.get("department_id"));
            String name = trim(r.get("department_name"));
            int updated = jdbcTemplate.update(
                    """
                    UPDATE departments SET
                        name = ?, service_scope = ?, jurisdiction_type = ?, jurisdiction_mapping = ?,
                        contact_email_demo = ?, contact_channel = ?, mock_webhook_id = ?, is_real_contact = ?, notes = ?
                    WHERE code = ?
                    """,
                    name, trim(r.get("service_scope")), trim(r.get("jurisdiction_type")),
                    trim(r.get("jurisdiction_mapping")), trim(r.get("contact_email_demo")),
                    trim(r.get("contact_channel")), trim(r.get("mock_webhook_id")),
                    parseBool(r.get("is_real_contact"), false), trim(r.get("notes")), code
            );
            if (updated == 0) {
                jdbcTemplate.update(
                        """
                        INSERT INTO departments (
                            id, code, name, description, sla_hours, active, created_at,
                            service_scope, jurisdiction_type, jurisdiction_mapping,
                            contact_email_demo, contact_channel, mock_webhook_id, is_real_contact, notes
                        ) VALUES (?, ?, ?, ?, 72, TRUE, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        UUID.randomUUID(), code, name, trim(r.get("service_scope")), OffsetDateTime.now(),
                        trim(r.get("service_scope")), trim(r.get("jurisdiction_type")),
                        trim(r.get("jurisdiction_mapping")), trim(r.get("contact_email_demo")),
                        trim(r.get("contact_channel")), trim(r.get("mock_webhook_id")),
                        parseBool(r.get("is_real_contact"), false), trim(r.get("notes"))
                );
            }
        }

        // 3. Apply staged categories (additive upsert)
        List<Map<String, String>> catRows = loadStagedRows(versionId, "CATEGORY");
        for (Map<String, String> r : catRows) {
            String cid = trim(r.get("category_id"));
            boolean sensitive = parseBool(r.get("sensitive"), false);
            boolean identityHiding = parseBool(r.get("identity_hiding"), false);
            boolean autoRes = parseBool(r.get("auto_resolution_allowed"), false);
            if ((sensitive || identityHiding) && autoRes) {
                throw new IllegalStateException("Unsafe closure rejected during activation on protected category " + cid);
            }
            int updated = jdbcTemplate.update(
                    """
                    UPDATE grievance_category_registry SET
                        category_name = ?, subcategory = ?, department_code = ?,
                        sla_days = ?, sensitive = ?, identity_hiding = ?, default_priority = ?,
                        auto_resolution_allowed = ?, default_assignee = ?, policy_note = ?, dataset_version = ?
                    WHERE category_id = ?
                    """,
                    trim(r.get("category")), trim(r.get("subcategory")), trim(r.get("responsible_department_id")),
                    parseIntOrNull(r.get("sla_days")), parseBool(r.get("sensitive"), false), identityHiding,
                    trim(r.get("default_priority")), autoRes, trim(r.get("default_assignee")),
                    trim(r.get("policy_note")), versionId, cid
            );
            if (updated == 0) {
                jdbcTemplate.update(
                        """
                        INSERT INTO grievance_category_registry (
                            category_id, category_name, subcategory, department_code,
                            sla_days, sensitive, identity_hiding, default_priority,
                            auto_resolution_allowed, default_assignee, policy_note, dataset_version
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        cid, trim(r.get("category")), trim(r.get("subcategory")), trim(r.get("responsible_department_id")),
                        parseIntOrNull(r.get("sla_days")), parseBool(r.get("sensitive"), false), identityHiding,
                        trim(r.get("default_priority")), autoRes, trim(r.get("default_assignee")),
                        trim(r.get("policy_note")), versionId
                );
            }
        }

        // 4. Replace ONLY historical_grievance_cases (citizen complaints/disputes/audits untouched!)
        jdbcTemplate.update("DELETE FROM historical_grievance_cases");
        List<Map<String, String>> histRows = loadStagedRows(versionId, "HISTORY");
        List<Object[]> batch = new ArrayList<>(histRows.size());
        for (Map<String, String> r : histRows) {
            batch.add(new Object[]{
                    trim(r.get("grievance_id")), trim(r.get("complaint_text")), trim(r.get("category_id")),
                    trim(r.get("category")), trim(r.get("subcategory")), trim(r.get("department_id")),
                    trim(r.get("broad_location_taluka")), trim(r.get("broad_location_locality")),
                    parseSqlDate(r.get("submission_date")), parseSqlDate(r.get("resolution_date")),
                    trim(r.get("status")), trim(r.get("resolution_text")),
                    trim(r.get("citizen_feedback")), trim(r.get("priority")), parseIntOrNull(r.get("sla_days")),
                    parseBool(r.get("sensitive"), false), parseBool(r.get("identity_hiding"), false),
                    trim(r.get("resolution_actor")), parseBool(r.get("ai_auto_closed"), false),
                    dataOrigin, versionId
            });
        }
        if (!batch.isEmpty()) {
            jdbcTemplate.batchUpdate(
                    """
                    INSERT INTO historical_grievance_cases (
                        grievance_id, complaint_text, category_id, category, subcategory,
                        department_id, broad_location_taluka, broad_location_locality,
                        submission_date, resolution_date, status, resolution_text,
                        citizen_feedback, priority, sla_days, sensitive, identity_hiding,
                        resolution_actor, ai_auto_closed, data_origin, dataset_version
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    batch
            );
        }

        jdbcTemplate.update(
                "UPDATE hackfusion_dataset_versions SET status = 'ACTIVE', activated_at = ? WHERE version_id = ?",
                OffsetDateTime.now(), versionId
        );

        Map<String, Object> ragStats = ragVectorService.backfillHistoricalEmbeddings();
        boolean aiRefreshed = triggerAiReferenceRefresh();
        if (auditService != null) {
            auditService.recordEvent(
                    actorId != null ? actorId : "SYSTEM", "ROLE_NIRIKSHAN_ADMIN",
                    null, null, "HACKFUSION_DATASET_ACTIVATED",
                    "HackFusionDatasetVersion", versionId, UUID.randomUUID().toString(),
                    "SUCCESS", "origin=" + dataOrigin + ", rows=" + batch.size() + ", aiRefreshed=" + aiRefreshed
            );
        }
        return Map.of(
                "versionId", versionId,
                "previousVersionArchived", prevActiveVersion,
                "status", "ACTIVE",
                "dataOrigin", dataOrigin,
                "activatedHistoryCount", batch.size(),
                "aiRefreshed", aiRefreshed,
                "ragStats", ragStats
        );
    }

    @Transactional
    public Map<String, Object> rollbackToVersion(String targetVersionId, boolean confirm, String actorId) {
        if (!confirm) {
            throw new IllegalArgumentException("Explicit confirmation (confirm=true) is required for dataset rollback.");
        }
        Integer archivedCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM historical_grievance_archive WHERE dataset_version = ?",
                Integer.class, targetVersionId
        );
        if (archivedCount == null || archivedCount == 0) {
            throw new IllegalStateException("No archived historical snapshot found for version: " + targetVersionId);
        }

        String currentVersion = queryActiveVersionId();
        archiveActiveHistoricalCases(currentVersion);
        jdbcTemplate.update(
                "UPDATE hackfusion_dataset_versions SET status = 'ROLLED_BACK', archived_at = ? WHERE status = 'ACTIVE'",
                OffsetDateTime.now()
        );

        jdbcTemplate.update("DELETE FROM historical_grievance_cases");
        jdbcTemplate.update(
                """
                INSERT INTO historical_grievance_cases (
                    grievance_id, complaint_text, category_id, category, subcategory,
                    department_id, broad_location_taluka, broad_location_locality,
                    submission_date, resolution_date, status, resolution_text,
                    citizen_feedback, priority, sla_days, sensitive, identity_hiding,
                    resolution_actor, ai_auto_closed, data_origin, embedding_384, dataset_version
                )
                SELECT DISTINCT ON (grievance_id)
                       grievance_id, complaint_text, category_id, category, subcategory,
                       department_id, broad_location_taluka, broad_location_locality,
                       submission_date, resolution_date, status, resolution_text,
                       citizen_feedback, priority, sla_days, sensitive, identity_hiding,
                       resolution_actor, ai_auto_closed, data_origin, embedding_384, dataset_version
                FROM historical_grievance_archive
                WHERE dataset_version = ?
                ORDER BY grievance_id, archived_at DESC
                """,
                targetVersionId
        );

        jdbcTemplate.update(
                "UPDATE hackfusion_dataset_versions SET status = 'ACTIVE', activated_at = ? WHERE version_id = ?",
                OffsetDateTime.now(), targetVersionId
        );

        Long restoredCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM historical_grievance_cases WHERE dataset_version = ?",
                Long.class, targetVersionId
        );
        boolean aiRefreshed = triggerAiReferenceRefresh();
        if (auditService != null) {
            auditService.recordEvent(
                    actorId != null ? actorId : "SYSTEM", "ROLE_NIRIKSHAN_ADMIN",
                    null, null, "HACKFUSION_DATASET_ROLLED_BACK",
                    "HackFusionDatasetVersion", targetVersionId, UUID.randomUUID().toString(),
                    "SUCCESS", "restored=" + restoredCount + ", from=" + currentVersion + ", aiRefreshed=" + aiRefreshed
            );
        }
        return Map.of(
                "restoredVersionId", targetVersionId,
                "rolledBackFromVersion", currentVersion,
                "restoredHistoryCount", restoredCount != null ? restoredCount : 0L,
                "aiRefreshed", aiRefreshed,
                "status", "ACTIVE"
        );
    }

    private boolean triggerAiReferenceRefresh() {
        try {
            aiRestClient.post()
                    .uri("/api/v1/ai/agents/refresh-reference-data")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of())
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listVersions() {
        return jdbcTemplate.queryForList(
                """
                SELECT version_id, data_origin, status, dept_checksum, cat_checksum, hist_checksum,
                       created_by, created_at, activated_at, archived_at
                FROM hackfusion_dataset_versions
                ORDER BY created_at DESC
                """
        );
    }

    private void archiveActiveHistoricalCases(String versionLabel) {
        jdbcTemplate.update(
                """
                INSERT INTO historical_grievance_archive (
                    dataset_version, grievance_id, complaint_text, category_id, category, subcategory,
                    department_id, broad_location_taluka, broad_location_locality,
                    submission_date, resolution_date, status, resolution_text,
                    citizen_feedback, priority, sla_days, sensitive, identity_hiding,
                    resolution_actor, ai_auto_closed, data_origin, embedding_384, archived_at
                )
                SELECT COALESCE(NULLIF(dataset_version, ''), ?), grievance_id, complaint_text, category_id, category, subcategory,
                       department_id, broad_location_taluka, broad_location_locality,
                       submission_date, resolution_date, status, resolution_text,
                       citizen_feedback, priority, sla_days, sensitive, identity_hiding,
                       resolution_actor, ai_auto_closed, data_origin, embedding_384, ?
                FROM historical_grievance_cases
                """,
                versionLabel, OffsetDateTime.now()
        );
    }

    private String queryActiveVersionId() {
        List<String> active = jdbcTemplate.queryForList(
                "SELECT version_id FROM hackfusion_dataset_versions WHERE status = 'ACTIVE' ORDER BY activated_at DESC LIMIT 1",
                String.class
        );
        if (!active.isEmpty()) return active.get(0);
        List<String> fromRows = jdbcTemplate.queryForList(
                "SELECT DISTINCT dataset_version FROM historical_grievance_cases LIMIT 1", String.class);
        return fromRows.isEmpty() ? "HACKFUSION_V1" : fromRows.get(0);
    }

    private void insertStagingRows(String versionId, String type, List<Map<String, String>> rows) {
        List<Object[]> batch = new ArrayList<>(rows.size());
        for (int i = 0; i < rows.size(); i++) {
            batch.add(new Object[]{UUID.randomUUID(), versionId, type, i + 1, toJson(rows.get(i))});
        }
        if (!batch.isEmpty()) {
            jdbcTemplate.batchUpdate(
                    "INSERT INTO hackfusion_dataset_staging (id, version_id, dataset_type, row_index, payload, valid) VALUES (?, ?, ?, ?, CAST(? AS jsonb), TRUE)",
                    batch
            );
        }
    }

    private List<Map<String, String>> loadStagedRows(String versionId, String type) {
        List<String> payloads = jdbcTemplate.queryForList(
                "SELECT payload::text FROM hackfusion_dataset_staging WHERE version_id = ? AND dataset_type = ? ORDER BY row_index ASC",
                String.class, versionId, type
        );
        List<Map<String, String>> rows = new ArrayList<>(payloads.size());
        for (String json : payloads) {
            try {
                rows.add(objectMapper.readValue(json, objectMapper.getTypeFactory().constructMapType(Map.class, String.class, String.class)));
            } catch (Exception ignored) {
            }
        }
        return rows;
    }

    /**
     * Validates a 4-file HackFusion 4.0 Live Policy Update bundle (V2/V3/V4):
     * department_directory.csv, grievance_category_master.csv, local_rules.csv, fields.csv.
     * NEVER replaces or mutates the original 800 mock_grievance_history rows.
     * Atomic: rejects on any duplicate key, broken reference, unknown field, nonpositive SLA,
     * invalid type, or unsafe closure permission on a sensitive/identity-hiding category.
     */
    @Transactional
    public Map<String, Object> validateAndStagePolicyBundle(
            String versionLabel,
            String deptCsv,
            String catCsv,
            String localRulesCsv,
            String fieldsCsv,
            String actorId) {
        String safeVersion = (versionLabel == null || versionLabel.isBlank())
                ? "HF-POL-" + System.currentTimeMillis()
                : versionLabel.trim().toUpperCase();
        String checksum = sha256(safeVersion + "\n" + deptCsv + "\n" + catCsv + "\n"
                + (localRulesCsv != null ? localRulesCsv : "") + "\n"
                + (fieldsCsv != null ? fieldsCsv : ""));

        List<Map<String, String>> deptRows = HackFusionDatasetIngestionService.parseCsv(deptCsv);
        List<Map<String, String>> catRows = HackFusionDatasetIngestionService.parseCsv(catCsv);
        List<Map<String, String>> localRows = localRulesCsv != null && !localRulesCsv.isBlank()
                ? HackFusionDatasetIngestionService.parseCsv(localRulesCsv) : List.of();
        List<Map<String, String>> fieldRows = fieldsCsv != null && !fieldsCsv.isBlank()
                ? HackFusionDatasetIngestionService.parseCsv(fieldsCsv) : List.of();

        List<Map<String, Object>> errors = new ArrayList<>();
        Set<String> validDeptIds = new HashSet<>();
        for (int i = 0; i < deptRows.size(); i++) {
            String did = trim(deptRows.get(i).get("department_id"));
            String name = trim(deptRows.get(i).get("department_name"));
            if (did.isEmpty() || name.isEmpty()) {
                errors.add(errItem("department_directory.csv", i + 2, did, "Missing department_id or department_name"));
            } else if (!validDeptIds.add(did)) {
                errors.add(errItem("department_directory.csv", i + 2, did, "Duplicate department_id '" + did + "'"));
            }
        }

        Set<String> validFieldIds = new HashSet<>();
        Set<String> allowedTypes = Set.of("text", "integer", "boolean", "enum");
        for (int i = 0; i < fieldRows.size(); i++) {
            Map<String, String> r = fieldRows.get(i);
            String fid = trim(r.get("field_id"));
            String ftype = trim(r.get("type")).toLowerCase();
            if (fid.isEmpty()) {
                errors.add(errItem("fields.csv", i + 2, "", "Empty field_id"));
            } else if (!validFieldIds.add(fid)) {
                errors.add(errItem("fields.csv", i + 2, fid, "Duplicate field_id '" + fid + "'"));
            } else if (!allowedTypes.contains(ftype)) {
                errors.add(errItem("fields.csv", i + 2, fid, "Invalid field type '" + ftype + "'"));
            }
        }

        Set<String> validCatIds = new HashSet<>();
        Set<String> allowedEvidence = Set.of("before_after", "officer_note");
        for (int i = 0; i < catRows.size(); i++) {
            Map<String, String> r = catRows.get(i);
            String cid = trim(r.get("category_id"));
            String did = trim(r.get("responsible_department_id"));
            Integer sla = parseIntOrNull(r.get("sla_days"));
            boolean sensitive = parseBool(r.get("sensitive"), false);
            boolean identityHiding = parseBool(r.get("identity_hiding"), false);
            boolean autoRes = parseBool(r.get("auto_resolution_allowed"), false);
            if (cid.isEmpty()) {
                errors.add(errItem("grievance_category_master.csv", i + 2, "", "Empty category_id"));
                continue;
            }
            if (!validCatIds.add(cid)) {
                errors.add(errItem("grievance_category_master.csv", i + 2, cid, "Duplicate category_id '" + cid + "'"));
                continue;
            }
            if (!validDeptIds.contains(did)) {
                errors.add(errItem("grievance_category_master.csv", i + 2, cid, "Unknown responsible_department_id '" + did + "'"));
            }
            if (sla == null || sla <= 0) {
                errors.add(errItem("grievance_category_master.csv", i + 2, cid, "Nonpositive or invalid sla_days"));
            }
            if ((sensitive || identityHiding) && autoRes) {
                errors.add(errItem("grievance_category_master.csv", i + 2, cid,
                        "Unsafe closure: protected category cannot set auto_resolution_allowed=True"));
            }
            String reqFields = trim(r.get("required_fields"));
            if (!reqFields.isEmpty()) {
                for (String rf : reqFields.split("\\|")) {
                    String f = rf.trim();
                    if (!f.isEmpty() && !validFieldIds.contains(f)) {
                        errors.add(errItem("grievance_category_master.csv", i + 2, cid,
                                "Unknown required field '" + f + "' (not in fields.csv)"));
                    }
                }
            }
            String evMode = trim(r.get("evidence_mode"));
            if (!evMode.isEmpty() && !allowedEvidence.contains(evMode)) {
                errors.add(errItem("grievance_category_master.csv", i + 2, cid,
                        "Invalid evidence_mode '" + evMode + "'"));
            }
        }

        Set<String> seenLocal = new HashSet<>();
        for (int i = 0; i < localRows.size(); i++) {
            Map<String, String> r = localRows.get(i);
            String cid = trim(r.get("category_id"));
            String taluka = trim(r.get("taluka"));
            String did = trim(r.get("department_id"));
            Integer sla = parseIntOrNull(r.get("sla_days"));
            String key = cid + ":" + taluka;
            if (!seenLocal.add(key)) {
                errors.add(errItem("local_rules.csv", i + 2, key, "Duplicate local rule for (" + cid + ", " + taluka + ")"));
            }
            if (!validCatIds.contains(cid)) {
                errors.add(errItem("local_rules.csv", i + 2, key, "Unknown category_id '" + cid + "'"));
            }
            if (!validDeptIds.contains(did)) {
                errors.add(errItem("local_rules.csv", i + 2, key, "Unknown department_id '" + did + "'"));
            }
            if (sla == null || sla <= 0) {
                errors.add(errItem("local_rules.csv", i + 2, key, "Nonpositive or invalid sla_days"));
            }
        }

        String status = errors.isEmpty() ? "STAGED_VALID" : "REJECTED";
        String message = errors.isEmpty()
                ? "Validated " + safeVersion + " (4 policy files). Ready for atomic activation; 800 V1 history rows preserved."
                : "Rejected " + safeVersion + " atomically with " + errors.size() + " error(s). Active version unchanged.";

        jdbcTemplate.update(
                """
                INSERT INTO policy_version_audit_log (
                    id, version_id, event_type, actor_id, checksum, error_count, errors_json, message, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?)
                """,
                UUID.randomUUID(), safeVersion, status, actorId != null ? actorId : "ADMIN",
                checksum, errors.size(), toJson(errors), message, OffsetDateTime.now()
        );

        if (errors.isEmpty()) {
            for (Map<String, String> r : fieldRows) {
                jdbcTemplate.update(
                        """
                        INSERT INTO policy_field_definitions (id, version_id, field_id, prompt, field_type, constraint_expr)
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT (version_id, field_id) DO NOTHING
                        """,
                        UUID.randomUUID(), safeVersion, trim(r.get("field_id")),
                        trim(r.get("prompt")), trim(r.get("type")).toLowerCase(), trim(r.get("constraint"))
                );
            }
            for (Map<String, String> r : localRows) {
                jdbcTemplate.update(
                        """
                        INSERT INTO policy_local_rules (id, version_id, category_id, taluka, department_id, sla_days, require_review)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (version_id, category_id, taluka) DO NOTHING
                        """,
                        UUID.randomUUID(), safeVersion, trim(r.get("category_id")),
                        trim(r.get("taluka")), trim(r.get("department_id")),
                        parseIntOrNull(r.get("sla_days")), parseBool(r.get("require_review"), false)
                );
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("versionId", safeVersion);
        out.put("status", status);
        out.put("checksum", checksum.substring(0, Math.min(16, checksum.length())));
        out.put("departmentRows", deptRows.size());
        out.put("categoryRows", catRows.size());
        out.put("localRulesRows", localRows.size());
        out.put("fieldRows", fieldRows.size());
        out.put("errorCount", errors.size());
        out.put("errors", errors);
        out.put("message", message);
        return out;
    }

    private Map<String, Object> errItem(String file, int row, String id, String cause) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("file", file);
        m.put("row", row);
        m.put("id", id);
        m.put("cause", cause);
        return m;
    }

    private Map<String, Object> checkSchema(
            List<Map<String, String>> rows, Set<String> required, List<String> errors, String fileName) {
        Set<String> present = rows.isEmpty() ? Set.of() : rows.get(0).keySet();
        Set<String> missing = new LinkedHashSet<>(required);
        missing.removeAll(present);
        Set<String> extra = new LinkedHashSet<>(present);
        extra.removeAll(required);
        if (rows.isEmpty()) {
            errors.add(fileName + ": dataset contains 0 rows");
        }
        if (!missing.isEmpty()) {
            errors.add(fileName + ": missing required columns " + missing);
        }
        return Map.of("missingColumns", missing, "extraColumns", extra, "rowCount", rows.size());
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "{}";
        }
    }

    private static String sha256(String s) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest((s == null ? "" : s).getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            return "UNKNOWN";
        }
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }

    private static boolean parseBool(String s, boolean fallback) {
        if (s == null || s.isBlank()) return fallback;
        String v = s.trim().toLowerCase();
        if ("true".equals(v) || "1".equals(v) || "yes".equals(v)) return true;
        if ("false".equals(v) || "0".equals(v) || "no".equals(v)) return false;
        return fallback;
    }

    private static Integer parseIntOrNull(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return Integer.parseInt(s.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static Date parseSqlDate(String s) {
        if (s == null || s.isBlank()) return null;
        try {
            return Date.valueOf(LocalDate.parse(s.trim()));
        } catch (Exception e) {
            return null;
        }
    }
}
