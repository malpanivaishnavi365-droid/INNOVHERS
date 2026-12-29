package com.nirikshan.agentic.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.sql.Date;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Idempotent PostgreSQL ingestion and validation for the three HackFusion reference datasets:
 * department_directory.csv, grievance_category_master.csv, and mock_grievance_history.csv.
 */
@Service
public class HackFusionDatasetIngestionService {

    private static final Logger log = LoggerFactory.getLogger(HackFusionDatasetIngestionService.class);
    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;
    private final String configuredDataDir;

    public record DatasetRunResult(
            String datasetName,
            String checksumSha256,
            int rowsTotal,
            int rowsInserted,
            int rowsUpdated,
            int rowsSkipped,
            int rowsInvalid,
            List<String> validationErrors,
            String status
    ) {}

    public record IngestionReport(
            String dataDirectory,
            boolean pgvectorAvailable,
            String vectorStorageMode,
            long departmentsCount,
            long categoryMasterCount,
            long historicalGrievanceCount,
            long syntheticDemoCount,
            List<DatasetRunResult> runs
    ) {}

    public HackFusionDatasetIngestionService(
            JdbcTemplate jdbcTemplate,
            ObjectMapper objectMapper,
            @Value("${nirikshan.hackfusion.data-dir:}") String configuredDataDir) {
        this.jdbcTemplate = jdbcTemplate;
        this.objectMapper = objectMapper;
        this.configuredDataDir = configuredDataDir;
    }

    @Transactional
    public IngestionReport ingestAll() {
        Path dataDir = resolveDataDirectory();
        log.info("[HackFusionIngest] Starting ingestAll from: {}", dataDir);
        List<DatasetRunResult> runs = new ArrayList<>();
        runs.add(ingestDepartments(dataDir.resolve("department_directory.csv")));
        log.info("[HackFusionIngest] Departments done");
        runs.add(ingestCategoryMaster(dataDir.resolve("grievance_category_master.csv")));
        log.info("[HackFusionIngest] Categories done");
        runs.add(ingestHistoricalGrievances(dataDir.resolve("mock_grievance_history.csv")));
        log.info("[HackFusionIngest] Historical grievances done");
        return buildReport(dataDir.toString(), runs);
    }

    @Transactional(readOnly = true)
    public IngestionReport getLatestReport() {
        Path dataDir = resolveDataDirectory();
        List<DatasetRunResult> latestRuns = jdbcTemplate.query(
                """
                SELECT DISTINCT ON (dataset_name)
                    dataset_name, checksum_sha256, rows_total, rows_inserted,
                    rows_updated, rows_skipped, rows_invalid,
                    COALESCE(validation_errors::text, '[]') AS validation_errors_json, status
                FROM dataset_ingestion_runs
                ORDER BY dataset_name, executed_at DESC
                """,
                (rs, rowNum) -> {
                    List<String> errs = parseErrorList(rs.getString("validation_errors_json"));
                    return new DatasetRunResult(
                            rs.getString("dataset_name"),
                            rs.getString("checksum_sha256"),
                            rs.getInt("rows_total"),
                            rs.getInt("rows_inserted"),
                            rs.getInt("rows_updated"),
                            rs.getInt("rows_skipped"),
                            rs.getInt("rows_invalid"),
                            errs,
                            rs.getString("status")
                    );
                }
        );
        return buildReport(dataDir.toString(), latestRuns);
    }

    private DatasetRunResult ingestDepartments(Path csvPath) {
        String name = "department_directory.csv";
        if (!Files.exists(csvPath)) {
            return recordRun(name, "MISSING", 0, 0, 0, 0, 1, List.of("File not found: " + csvPath), "FAILED");
        }
        try {
            byte[] bytes = Files.readAllBytes(csvPath);
            String checksum = sha256(bytes);
            List<Map<String, String>> rows = parseCsv(new String(bytes, StandardCharsets.UTF_8));
            int inserted = 0, updated = 0, skipped = 0, invalid = 0;
            List<String> errors = new ArrayList<>();

            Set<String> existingCodes = new HashSet<>(jdbcTemplate.queryForList("SELECT code FROM departments", String.class));

            for (int i = 0; i < rows.size(); i++) {
                Map<String, String> r = rows.get(i);
                String deptId = trim(r.get("department_id"));
                String deptName = trim(r.get("department_name"));
                if (deptId.isEmpty() || deptName.isEmpty()) {
                    invalid++;
                    errors.add("Row " + (i + 2) + ": missing department_id or department_name");
                    continue;
                }
                boolean isReal = parseBool(r.get("is_real_contact"), false);
                if (!existingCodes.contains(deptId)) {
                    jdbcTemplate.update(
                            """
                            INSERT INTO departments (
                                id, code, name, description, sla_hours, active, created_at,
                                service_scope, jurisdiction_type, jurisdiction_mapping,
                                contact_email_demo, contact_channel, mock_webhook_id, is_real_contact, notes
                            ) VALUES (?, ?, ?, ?, 72, TRUE, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            UUID.randomUUID(), deptId, deptName, trim(r.get("service_scope")),
                            OffsetDateTime.now(), trim(r.get("service_scope")),
                            trim(r.get("jurisdiction_type")), trim(r.get("jurisdiction_mapping")),
                            trim(r.get("contact_email_demo")), trim(r.get("contact_channel")),
                            trim(r.get("mock_webhook_id")), isReal, trim(r.get("notes"))
                    );
                    existingCodes.add(deptId);
                    inserted++;
                } else {
                    int changed = jdbcTemplate.update(
                            """
                            UPDATE departments SET
                                name = COALESCE(NULLIF(?, ''), name),
                                service_scope = ?,
                                jurisdiction_type = ?,
                                jurisdiction_mapping = ?,
                                contact_email_demo = ?,
                                contact_channel = ?,
                                mock_webhook_id = ?,
                                is_real_contact = ?,
                                notes = ?
                            WHERE code = ?
                              AND (
                                  service_scope IS DISTINCT FROM ?
                                  OR mock_webhook_id IS DISTINCT FROM ?
                                  OR contact_email_demo IS DISTINCT FROM ?
                              )
                            """,
                            deptName, trim(r.get("service_scope")), trim(r.get("jurisdiction_type")),
                            trim(r.get("jurisdiction_mapping")), trim(r.get("contact_email_demo")),
                            trim(r.get("contact_channel")), trim(r.get("mock_webhook_id")), isReal,
                            trim(r.get("notes")), deptId,
                            trim(r.get("service_scope")), trim(r.get("mock_webhook_id")), trim(r.get("contact_email_demo"))
                    );
                    if (changed > 0) updated++;
                    else skipped++;
                }
            }
            return recordRun(name, checksum, rows.size(), inserted, updated, skipped, invalid, errors,
                    invalid > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED");
        } catch (IOException ex) {
            return recordRun(name, "ERROR", 0, 0, 0, 0, 1, List.of(ex.getMessage()), "FAILED");
        }
    }

    private DatasetRunResult ingestCategoryMaster(Path csvPath) {
        String name = "grievance_category_master.csv";
        if (!Files.exists(csvPath)) {
            return recordRun(name, "MISSING", 0, 0, 0, 0, 1, List.of("File not found: " + csvPath), "FAILED");
        }
        try {
            byte[] bytes = Files.readAllBytes(csvPath);
            String checksum = sha256(bytes);
            List<Map<String, String>> rows = parseCsv(new String(bytes, StandardCharsets.UTF_8));
            int inserted = 0, updated = 0, skipped = 0, invalid = 0;
            List<String> errors = new ArrayList<>();

            Set<String> validDepts = new HashSet<>(jdbcTemplate.queryForList("SELECT code FROM departments", String.class));
            Set<String> existingCats = new HashSet<>(jdbcTemplate.queryForList("SELECT category_id FROM grievance_category_registry", String.class));

            for (int i = 0; i < rows.size(); i++) {
                Map<String, String> r = rows.get(i);
                String catId = trim(r.get("category_id"));
                String catName = trim(r.get("category"));
                String subcat = trim(r.get("subcategory"));
                String deptCode = trim(r.get("responsible_department_id"));
                Integer slaDays = parseIntOrNull(r.get("sla_days"));

                if (catId.isEmpty() || catName.isEmpty() || !validDepts.contains(deptCode) || slaDays == null || slaDays <= 0) {
                    invalid++;
                    errors.add("Row " + (i + 2) + ": invalid category_id/category/department/sla_days (" + catId + ")");
                    continue;
                }
                boolean sensitive = parseBool(r.get("sensitive"), false);
                boolean identityHiding = parseBool(r.get("identity_hiding"), false);
                boolean autoRes = parseBool(r.get("auto_resolution_allowed"), false);
                if (identityHiding) {
                    autoRes = false;
                }

                if (!existingCats.contains(catId)) {
                    jdbcTemplate.update(
                            """
                            INSERT INTO grievance_category_registry (
                                category_id, category_name, subcategory, department_code,
                                sla_days, sensitive, identity_hiding, default_priority,
                                auto_resolution_allowed, default_assignee, policy_note, dataset_version
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'HACKFUSION_V1')
                            """,
                            catId, catName, subcat, deptCode, slaDays, sensitive, identityHiding,
                            trim(r.get("default_priority")), autoRes, trim(r.get("default_assignee")),
                            trim(r.get("policy_note"))
                    );
                    existingCats.add(catId);
                    inserted++;
                } else {
                    skipped++;
                }
            }
            return recordRun(name, checksum, rows.size(), inserted, updated, skipped, invalid, errors,
                    invalid > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED");
        } catch (IOException ex) {
            return recordRun(name, "ERROR", 0, 0, 0, 0, 1, List.of(ex.getMessage()), "FAILED");
        }
    }

    private DatasetRunResult ingestHistoricalGrievances(Path csvPath) {
        String name = "mock_grievance_history.csv";
        if (!Files.exists(csvPath)) {
            return recordRun(name, "MISSING", 0, 0, 0, 0, 1, List.of("File not found: " + csvPath), "FAILED");
        }
        try {
            byte[] bytes = Files.readAllBytes(csvPath);
            String checksum = sha256(bytes);
            List<Map<String, String>> rows = parseCsv(new String(bytes, StandardCharsets.UTF_8));
            int inserted = 0, updated = 0, skipped = 0, invalid = 0;
            List<String> errors = new ArrayList<>();

            Set<String> validDepts = new HashSet<>(jdbcTemplate.queryForList("SELECT code FROM departments", String.class));
            Set<String> validCats = new HashSet<>(jdbcTemplate.queryForList("SELECT category_id FROM grievance_category_registry", String.class));
            Set<String> existingIds = new HashSet<>(jdbcTemplate.queryForList("SELECT grievance_id FROM historical_grievance_cases", String.class));

            List<Object[]> batchArgs = new ArrayList<>();
            for (int i = 0; i < rows.size(); i++) {
                Map<String, String> r = rows.get(i);
                String gid = trim(r.get("grievance_id"));
                String text = trim(r.get("complaint_text"));
                String catId = trim(r.get("category_id"));
                String deptId = trim(r.get("department_id"));
                Integer slaDays = parseIntOrNull(r.get("sla_days"));

                if (gid.isEmpty() || text.isEmpty() || !validCats.contains(catId) || !validDepts.contains(deptId) || slaDays == null) {
                    invalid++;
                    errors.add("Row " + (i + 2) + ": invalid grievance_id/text/category_id/department_id (" + gid + ")");
                    continue;
                }
                if (existingIds.contains(gid)) {
                    skipped++;
                    continue;
                }

                batchArgs.add(new Object[]{
                        gid, text, catId, trim(r.get("category")), trim(r.get("subcategory")),
                        deptId, trim(r.get("broad_location_taluka")), trim(r.get("broad_location_locality")),
                        parseSqlDate(r.get("submission_date")), parseSqlDate(r.get("resolution_date")),
                        trim(r.get("status")), trim(r.get("resolution_text")),
                        trim(r.get("citizen_feedback")), trim(r.get("priority")), slaDays,
                        parseBool(r.get("sensitive"), false), parseBool(r.get("identity_hiding"), false),
                        trim(r.get("resolution_actor")), parseBool(r.get("ai_auto_closed"), false),
                        "SYNTHETIC_DEMO"
                });
                existingIds.add(gid);
                inserted++;
            }
            if (!batchArgs.isEmpty()) {
                jdbcTemplate.batchUpdate(
                        """
                        INSERT INTO historical_grievance_cases (
                            grievance_id, complaint_text, category_id, category, subcategory,
                            department_id, broad_location_taluka, broad_location_locality,
                            submission_date, resolution_date, status, resolution_text,
                            citizen_feedback, priority, sla_days, sensitive, identity_hiding,
                            resolution_actor, ai_auto_closed, data_origin
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT (grievance_id) DO NOTHING
                        """,
                        batchArgs
                );
            }
            return recordRun(name, checksum, rows.size(), inserted, updated, skipped, invalid, errors,
                    invalid > 0 ? "COMPLETED_WITH_ERRORS" : "COMPLETED");
        } catch (IOException ex) {
            return recordRun(name, "ERROR", 0, 0, 0, 0, 1, List.of(ex.getMessage()), "FAILED");
        }
    }

    private DatasetRunResult recordRun(
            String datasetName, String checksum, int total, int inserted, int updated,
            int skipped, int invalid, List<String> errors, String status) {
        List<String> bounded = errors.size() > 25 ? errors.subList(0, 25) : errors;
        String errorsJson;
        try {
            errorsJson = objectMapper.writeValueAsString(bounded);
        } catch (JsonProcessingException e) {
            errorsJson = "[]";
        }
        jdbcTemplate.update(
                """
                INSERT INTO dataset_ingestion_runs (
                    id, dataset_name, checksum_sha256, rows_total, rows_inserted,
                    rows_updated, rows_skipped, rows_invalid, validation_errors, status, executed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?)
                """,
                UUID.randomUUID(), datasetName, checksum, total, inserted, updated, skipped, invalid,
                errorsJson, status, OffsetDateTime.now()
        );
        return new DatasetRunResult(datasetName, checksum, total, inserted, updated, skipped, invalid, bounded, status);
    }

    private IngestionReport buildReport(String dataDir, List<DatasetRunResult> runs) {
        long deptCount = queryCount("SELECT COUNT(*) FROM departments");
        long catCount = queryCount("SELECT COUNT(*) FROM grievance_category_registry");
        long histCount = queryCount("SELECT COUNT(*) FROM historical_grievance_cases");
        long synthCount = queryCount("SELECT COUNT(*) FROM historical_grievance_cases WHERE data_origin = 'SYNTHETIC_DEMO'");
        Integer pgvec = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pg_available_extensions WHERE name = 'vector'", Integer.class);
        boolean hasPgvector = pgvec != null && pgvec > 0;
        return new IngestionReport(
                dataDir,
                hasPgvector,
                hasPgvector ? "PGVECTOR" : "POSTGRES_DOUBLE_PRECISION_ARRAY_384D",
                deptCount,
                catCount,
                histCount,
                synthCount,
                runs
        );
    }

    private long queryCount(String sql) {
        Long c = jdbcTemplate.queryForObject(sql, Long.class);
        return c != null ? c : 0L;
    }

    private Path resolveDataDirectory() {
        if (configuredDataDir != null && !configuredDataDir.isBlank()) {
            Path p = Paths.get(configuredDataDir);
            if (Files.isDirectory(p)) return p.toAbsolutePath().normalize();
        }
        for (String candidate : List.of(
                "src/main/resources/hackfusion-data",
                "backend/src/main/resources/hackfusion-data",
                "ai-service/data",
                "../ai-service/data",
                "data")) {
            Path p = Paths.get(candidate);
            if (Files.isDirectory(p) && Files.exists(p.resolve("mock_grievance_history.csv"))) {
                return p.toAbsolutePath().normalize();
            }
        }
        return Paths.get("src/main/resources/hackfusion-data").toAbsolutePath().normalize();
    }

    /** RFC-4180 compliant CSV parser supporting quoted commas, escaped quotes, and multiline cells. */
    public static List<Map<String, String>> parseCsv(String content) {
        List<List<String>> table = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean inQuotes = false;

        for (int i = 0; i < content.length(); i++) {
            char ch = content.charAt(i);
            if (inQuotes) {
                if (ch == '"') {
                    if (i + 1 < content.length() && content.charAt(i + 1) == '"') {
                        cell.append('"');
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    cell.append(ch);
                }
            } else {
                if (ch == '"') {
                    inQuotes = true;
                } else if (ch == ',') {
                    row.add(cell.toString());
                    cell.setLength(0);
                } else if (ch == '\r') {
                    // ignore CR
                } else if (ch == '\n') {
                    row.add(cell.toString());
                    cell.setLength(0);
                    if (!row.isEmpty() && !(row.size() == 1 && row.get(0).isEmpty())) {
                        table.add(row);
                    }
                    row = new ArrayList<>();
                } else {
                    cell.append(ch);
                }
            }
        }
        if (cell.length() > 0 || !row.isEmpty()) {
            row.add(cell.toString());
            table.add(row);
        }
        if (table.isEmpty()) return List.of();

        List<String> headers = table.get(0);
        if (!headers.isEmpty() && headers.get(0).startsWith("\uFEFF")) {
            headers.set(0, headers.get(0).substring(1));
        }
        List<Map<String, String>> result = new ArrayList<>(Math.max(0, table.size() - 1));
        for (int r = 1; r < table.size(); r++) {
            List<String> vals = table.get(r);
            Map<String, String> map = new LinkedHashMap<>();
            for (int c = 0; c < headers.size(); c++) {
                map.put(headers.get(c).trim(), c < vals.size() ? vals.get(c) : "");
            }
            result.add(map);
        }
        return result;
    }

    private static String sha256(byte[] data) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(data));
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

    private List<String> parseErrorList(String json) {
        try {
            return objectMapper.readValue(json, objectMapper.getTypeFactory().constructCollectionType(List.class, String.class));
        } catch (Exception e) {
            return List.of();
        }
    }
}
