package com.nirikshan.policy.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.agentic.service.HackFusionDatasetIngestionService;
import com.nirikshan.policy.dto.PolicyDtos.*;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * Parses and validates HackFusion-compatible policy CSV bundles
 * (department_directory.csv, grievance_category_master.csv, local_rules.csv, fields.csv)
 * and evaluates dynamic intake answers against active field definitions.
 */
@Component
public class PolicyCsvBundleParser {

    private static final Set<String> VALID_FIELD_TYPES = Set.of("text", "integer", "boolean", "enum");
    private static final Set<String> VALID_EVIDENCE_MODES = Set.of("before_after", "officer_note", "standard");

    private final ObjectMapper objectMapper;

    public PolicyCsvBundleParser(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public PolicySnapshotPayload parseCsvBundle(
            String requestedVersionId,
            String sourceOrigin,
            String notes,
            String deptCsv,
            String categoryCsv,
            String localRulesCsv,
            String fieldsCsv,
            List<PolicyValidationErrorDto> parseErrors) {

        List<PolicyDepartmentRule> departments = new ArrayList<>();
        List<PolicyCategoryRule> categories = new ArrayList<>();
        List<PolicyLocalRule> localRules = new ArrayList<>();
        List<PolicyFieldDefinition> fields = new ArrayList<>();

        List<Map<String, String>> deptRows = parseUtf8Csv(deptCsv);
        for (int i = 0; i < deptRows.size(); i++) {
            Map<String, String> r = deptRows.get(i);
            departments.add(new PolicyDepartmentRule(
                    trim(r.get("department_id")),
                    trim(r.get("department_name")),
                    trim(r.get("service_scope")),
                    trim(r.get("jurisdiction_type")),
                    trim(r.get("jurisdiction_mapping")),
                    trim(r.get("contact_email_demo")),
                    trim(r.get("contact_channel")),
                    trim(r.get("mock_webhook_id")),
                    parseCsvBoolean(r.get("is_real_contact"), false),
                    trim(r.get("notes"))
            ));
        }

        if (fieldsCsv != null && !fieldsCsv.isBlank()) {
            List<Map<String, String>> fieldRows = parseUtf8Csv(fieldsCsv);
            for (int i = 0; i < fieldRows.size(); i++) {
                Map<String, String> r = fieldRows.get(i);
                fields.add(new PolicyFieldDefinition(
                        trim(r.get("field_id")),
                        trim(r.get("prompt")),
                        trim(r.get("type")).toLowerCase(Locale.ROOT),
                        trim(r.get("constraint"))
                ));
            }
        }

        List<Map<String, String>> catRows = parseUtf8Csv(categoryCsv);
        for (int i = 0; i < catRows.size(); i++) {
            Map<String, String> r = catRows.get(i);
            int rowNum = i + 2;
            String cid = trim(r.get("category_id"));
            Integer sla = parseIntOrNull(r.get("sla_days"));
            if (sla == null) {
                parseErrors.add(new PolicyValidationErrorDto(
                        "grievance_category_master.csv", rowNum, cid, "sla_days is not a valid integer"
                ));
                sla = 0;
            }
            String evidenceMode = trim(r.get("evidence_mode"));
            String escalationHours = trim(r.get("escalation_hours"));
            categories.add(new PolicyCategoryRule(
                    cid,
                    trim(r.get("category")),
                    trim(r.get("subcategory")),
                    trim(r.get("responsible_department_id")),
                    trim(r.get("responsible_department")),
                    trim(r.get("default_assignee")),
                    sla,
                    parseCsvBoolean(r.get("sensitive"), false),
                    parseCsvBoolean(r.get("identity_hiding"), false),
                    trimOrDefault(r.get("default_priority"), "MEDIUM").toUpperCase(Locale.ROOT),
                    parseCsvBoolean(r.get("auto_resolution_allowed"), false),
                    trim(r.get("policy_note")),
                    trim(r.get("required_fields")),
                    evidenceMode.isEmpty() ? null : evidenceMode,
                    escalationHours.isEmpty() ? null : escalationHours
            ));
        }

        if (localRulesCsv != null && !localRulesCsv.isBlank()) {
            List<Map<String, String>> ruleRows = parseUtf8Csv(localRulesCsv);
            for (int i = 0; i < ruleRows.size(); i++) {
                Map<String, String> r = ruleRows.get(i);
                int rowNum = i + 2;
                String cid = trim(r.get("category_id"));
                String taluka = trim(r.get("taluka"));
                Integer sla = parseIntOrNull(r.get("sla_days"));
                if (sla == null) {
                    parseErrors.add(new PolicyValidationErrorDto(
                            "local_rules.csv", rowNum, cid + "|" + taluka, "sla_days is not a valid integer"
                    ));
                    sla = 0;
                }
                localRules.add(new PolicyLocalRule(
                        cid,
                        taluka,
                        trim(r.get("department_id")),
                        sla,
                        parseCsvBoolean(r.get("require_review"), false)
                ));
            }
        }

        return new PolicySnapshotPayload(
                requestedVersionId,
                sourceOrigin,
                notes,
                departments,
                categories,
                localRules,
                fields
        );
    }

    public List<PolicyValidationErrorDto> validateSnapshot(
            PolicySnapshotPayload snapshot,
            List<PolicyValidationErrorDto> preParseErrors) {
        List<PolicyValidationErrorDto> errors = new ArrayList<>();
        if (preParseErrors != null) {
            errors.addAll(preParseErrors);
        }

        if (snapshot == null) {
            errors.add(new PolicyValidationErrorDto("snapshot", 0, "", "Policy snapshot is null"));
            return errors;
        }

        // 1. Validate departments
        Set<String> deptIds = new LinkedHashSet<>();
        if (snapshot.departments() == null || snapshot.departments().isEmpty()) {
            errors.add(new PolicyValidationErrorDto("department_directory.csv", 0, "", "At least one department is required"));
        } else {
            for (int i = 0; i < snapshot.departments().size(); i++) {
                PolicyDepartmentRule d = snapshot.departments().get(i);
                int row = i + 2;
                String id = trim(d.departmentId());
                if (id.isEmpty() || trim(d.departmentName()).isEmpty()) {
                    errors.add(new PolicyValidationErrorDto("department_directory.csv", row, id, "Missing department_id or department_name"));
                } else if (!deptIds.add(id)) {
                    errors.add(new PolicyValidationErrorDto("department_directory.csv", row, id, "Duplicate department_id: " + id));
                }
            }
        }

        // 2. Validate field definitions
        Set<String> fieldIds = new LinkedHashSet<>();
        if (snapshot.fields() != null) {
            for (int i = 0; i < snapshot.fields().size(); i++) {
                PolicyFieldDefinition f = snapshot.fields().get(i);
                int row = i + 2;
                String fid = trim(f.fieldId());
                String type = trim(f.type()).toLowerCase(Locale.ROOT);
                String constraint = trim(f.constraint());
                if (fid.isEmpty() || trim(f.prompt()).isEmpty()) {
                    errors.add(new PolicyValidationErrorDto("fields.csv", row, fid, "Missing field_id or prompt"));
                    continue;
                }
                if (!fieldIds.add(fid)) {
                    errors.add(new PolicyValidationErrorDto("fields.csv", row, fid, "Duplicate field_id: " + fid));
                }
                if (!VALID_FIELD_TYPES.contains(type)) {
                    errors.add(new PolicyValidationErrorDto("fields.csv", row, fid, "Invalid field type: " + type));
                } else if ("integer".equals(type)) {
                    int[] range = parseIntegerRange(constraint);
                    if (range == null) {
                        errors.add(new PolicyValidationErrorDto("fields.csv", row, fid, "Invalid integer range constraint (expected a..b): " + constraint));
                    }
                } else if ("enum".equals(type)) {
                    List<String> choices = splitPipe(constraint);
                    if (choices.isEmpty()) {
                        errors.add(new PolicyValidationErrorDto("fields.csv", row, fid, "Enum field requires pipe-separated choices"));
                    }
                }
            }
        }

        // 3. Validate categories
        Set<String> categoryIds = new LinkedHashSet<>();
        if (snapshot.categories() == null || snapshot.categories().isEmpty()) {
            errors.add(new PolicyValidationErrorDto("grievance_category_master.csv", 0, "", "At least one category is required"));
        } else {
            for (int i = 0; i < snapshot.categories().size(); i++) {
                PolicyCategoryRule c = snapshot.categories().get(i);
                int row = i + 2;
                String cid = trim(c.categoryId());
                if (cid.isEmpty() || trim(c.categoryName()).isEmpty() || trim(c.subcategory()).isEmpty()) {
                    errors.add(new PolicyValidationErrorDto("grievance_category_master.csv", row, cid, "Missing category_id, category, or subcategory"));
                } else if (!categoryIds.add(cid)) {
                    errors.add(new PolicyValidationErrorDto("grievance_category_master.csv", row, cid, "Duplicate category_id: " + cid));
                }

                String deptId = trim(c.responsibleDepartmentId());
                if (!deptIds.contains(deptId)) {
                    errors.add(new PolicyValidationErrorDto("grievance_category_master.csv", row, cid, "Broken department reference: " + deptId));
                }

                if (c.slaDays() <= 0) {
                    errors.add(new PolicyValidationErrorDto("grievance_category_master.csv", row, cid, "Non-positive sla_days: " + c.slaDays()));
                }

                if ((c.sensitive() || c.identityHiding()) && c.autoResolutionAllowed()) {
                    errors.add(new PolicyValidationErrorDto(
                            "grievance_category_master.csv",
                            row,
                            cid,
                            "Policy safety violation: protected category (sensitive or identity_hiding) cannot allow auto_resolution_allowed=True"
                    ));
                }

                for (String reqField : splitPipe(c.requiredFields())) {
                    if (!fieldIds.contains(reqField)) {
                        errors.add(new PolicyValidationErrorDto(
                                "grievance_category_master.csv",
                                row,
                                cid,
                                "Unknown required_field reference: " + reqField
                        ));
                    }
                }

                if (c.evidenceMode() != null && !c.evidenceMode().isBlank()
                        && !VALID_EVIDENCE_MODES.contains(c.evidenceMode().trim().toLowerCase(Locale.ROOT))) {
                    errors.add(new PolicyValidationErrorDto(
                            "grievance_category_master.csv",
                            row,
                            cid,
                            "Invalid evidence_mode: " + c.evidenceMode()
                    ));
                }

                if (c.escalationHours() != null && !c.escalationHours().isBlank()
                        && parseEscalationHours(c.escalationHours()) == null) {
                    errors.add(new PolicyValidationErrorDto(
                            "grievance_category_master.csv",
                            row,
                            cid,
                            "Invalid escalation_hours (expected positive a|b): " + c.escalationHours()
                    ));
                }
            }
        }

        // 4. Validate local rules
        Set<String> localKeys = new LinkedHashSet<>();
        if (snapshot.localRules() != null) {
            for (int i = 0; i < snapshot.localRules().size(); i++) {
                PolicyLocalRule lr = snapshot.localRules().get(i);
                int row = i + 2;
                String cid = trim(lr.categoryId());
                String taluka = trim(lr.taluka());
                String key = cid + "|" + taluka.toLowerCase(Locale.ROOT);
                if (cid.isEmpty() || taluka.isEmpty()) {
                    errors.add(new PolicyValidationErrorDto("local_rules.csv", row, key, "Missing category_id or taluka"));
                } else if (!localKeys.add(key)) {
                    errors.add(new PolicyValidationErrorDto("local_rules.csv", row, key, "Duplicate (category_id, taluka) local rule: " + key));
                }
                if (!categoryIds.contains(cid)) {
                    errors.add(new PolicyValidationErrorDto("local_rules.csv", row, key, "Broken category reference in local_rules: " + cid));
                }
                if (!deptIds.contains(trim(lr.departmentId()))) {
                    errors.add(new PolicyValidationErrorDto("local_rules.csv", row, key, "Broken department reference in local_rules: " + lr.departmentId()));
                }
                if (lr.slaDays() <= 0) {
                    errors.add(new PolicyValidationErrorDto("local_rules.csv", row, key, "Non-positive sla_days in local_rules: " + lr.slaDays()));
                }
            }
        }

        return errors;
    }

    public List<String> validateAnswersAgainstFields(
            List<String> requiredFields,
            Map<String, PolicyFieldDefinition> fieldMap,
            String answersJson) {
        if (requiredFields == null || requiredFields.isEmpty()) {
            return List.of();
        }
        JsonNode root = null;
        if (answersJson != null && !answersJson.isBlank()) {
            try {
                root = objectMapper.readTree(answersJson);
            } catch (Exception ex) {
                return new ArrayList<>(requiredFields);
            }
        }

        List<String> missingOrInvalid = new ArrayList<>();
        for (String fieldId : requiredFields) {
            if (root == null || !root.isObject() || !root.has(fieldId) || root.get(fieldId).isNull()) {
                missingOrInvalid.add(fieldId);
                continue;
            }
            PolicyFieldDefinition def = fieldMap.get(fieldId);
            if (def == null) {
                missingOrInvalid.add(fieldId);
                continue;
            }
            JsonNode val = root.get(fieldId);
            if (!isValidAnswer(val, def)) {
                missingOrInvalid.add(fieldId);
            }
        }
        return missingOrInvalid;
    }

    private boolean isValidAnswer(JsonNode val, PolicyFieldDefinition def) {
        String type = def.type() != null ? def.type().trim().toLowerCase(Locale.ROOT) : "text";
        return switch (type) {
            case "text" -> val.isTextual() && !val.asText("").trim().isEmpty();
            case "boolean" -> val.isBoolean();
            case "integer" -> {
                if (!val.isIntegralNumber()) yield false;
                long num = val.asLong();
                int[] range = parseIntegerRange(def.constraint());
                yield range != null && num >= range[0] && num <= range[1];
            }
            case "enum" -> {
                if (!val.isTextual()) yield false;
                List<String> choices = splitPipe(def.constraint());
                yield choices.contains(val.asText());
            }
            default -> false;
        };
    }

    public static int[] parseEscalationHours(String expr) {
        if (expr == null || expr.isBlank()) return null;
        String[] parts = expr.trim().split("\\|");
        if (parts.length != 2) return null;
        Integer first = parseIntOrNull(parts[0]);
        Integer second = parseIntOrNull(parts[1]);
        if (first == null || second == null || first <= 0 || second <= 0) return null;
        return new int[]{first, second};
    }

    public static int[] parseIntegerRange(String expr) {
        if (expr == null || expr.isBlank()) return null;
        String[] parts = expr.trim().split("\\.\\.");
        if (parts.length != 2) return null;
        Integer min = parseIntOrNull(parts[0]);
        Integer max = parseIntOrNull(parts[1]);
        if (min == null || max == null || min > max) return null;
        return new int[]{min, max};
    }

    public static List<String> splitPipe(String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        List<String> out = new ArrayList<>();
        for (String part : raw.split("\\|")) {
            String t = part.trim();
            if (!t.isEmpty()) out.add(t);
        }
        return out;
    }

    private List<Map<String, String>> parseUtf8Csv(String csv) {
        if (csv == null || csv.isBlank()) return List.of();
        String cleaned = csv.startsWith("\uFEFF") ? csv.substring(1) : csv;
        return HackFusionDatasetIngestionService.parseCsv(cleaned);
    }

    private static boolean parseCsvBoolean(String raw, boolean fallback) {
        if (raw == null || raw.isBlank()) return fallback;
        String t = raw.trim().toLowerCase(Locale.ROOT);
        if ("true".equals(t)) return true;
        if ("false".equals(t)) return false;
        return fallback;
    }

    private static Integer parseIntOrNull(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            return Integer.parseInt(raw.trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static String trim(String raw) {
        return raw == null ? "" : raw.trim();
    }

    private static String trimOrDefault(String raw, String def) {
        String t = trim(raw);
        return t.isEmpty() ? def : t;
    }
}
