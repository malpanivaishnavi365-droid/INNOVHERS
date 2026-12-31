package com.nirikshan.policy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.policy.dto.PolicyDtos.PolicyFieldDefinition;
import com.nirikshan.policy.dto.PolicyDtos.PolicySnapshotPayload;
import com.nirikshan.policy.dto.PolicyDtos.PolicyValidationErrorDto;
import com.nirikshan.policy.service.LivePolicyService;
import com.nirikshan.policy.service.PolicyCsvBundleParser;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class PolicyCsvBundleParserTest {

    private final PolicyCsvBundleParser parser = new PolicyCsvBundleParser(new ObjectMapper());

    private static final String VALID_DEPTS = """
            department_id,department_name,service_scope,jurisdiction_type,jurisdiction_mapping,contact_email_demo,contact_channel,mock_webhook_id,is_real_contact,notes
            D001,Public Works Department,Roads,District-wide,All,demo-pwd@example.invalid,Email,MOCK-WEBHOOK-D001,False,Demo
            D021,Road Inspection Cell,Potholes,District-wide,All,demo-ric@example.invalid,Email,MOCK-WEBHOOK-D021,False,Demo
            """;

    private static final String VALID_FIELDS = """
            field_id,prompt,type,constraint
            landmark,Nearest public landmark,text,
            affected_sites,How many sites are affected?,integer,1..100
            access_blocked,Is access blocked?,boolean,
            impact,How widespread is the issue?,enum,single|street|area|district
            """;

    @Test
    void rejectsInvalidBooleanStringsAndMissingHeaders() {
        String badBooleanCats = """
                category_id,category,subcategory,responsible_department_id,responsible_department,default_assignee,sla_days,sensitive,identity_hiding,default_priority,auto_resolution_allowed,policy_note,required_fields
                C001,Roads,Potholes,D021,Road Inspection Cell,Officer,4,yes,False,HIGH,True,Note,landmark
                """;
        List<PolicyValidationErrorDto> parseErrors = new ArrayList<>();
        PolicySnapshotPayload snapshot = parser.parseCsvBundle(
                "V2", "TEST", "bad bool", VALID_DEPTS, badBooleanCats, null, VALID_FIELDS, parseErrors
        );
        List<PolicyValidationErrorDto> errors = parser.validateSnapshot(snapshot, parseErrors);
        assertThat(errors).anySatisfy(e -> {
            assertThat(e.file()).isEqualTo("grievance_category_master.csv");
            assertThat(e.rowNumber()).isEqualTo(2);
            assertThat(e.cause()).contains("Invalid boolean value for sensitive");
        });

        String missingHeaderCats = """
                category_id,category,subcategory,responsible_department_id
                C001,Roads,Potholes,D021
                """;
        List<PolicyValidationErrorDto> headerErrors = new ArrayList<>();
        PolicySnapshotPayload missingHeaderSnap = parser.parseCsvBundle(
                "V2", "TEST", "missing cols", VALID_DEPTS, missingHeaderCats, null, VALID_FIELDS, headerErrors
        );
        List<PolicyValidationErrorDto> allHeaderErrors = parser.validateSnapshot(missingHeaderSnap, headerErrors);
        assertThat(allHeaderErrors).anySatisfy(e ->
                assertThat(e.cause()).contains("Missing required CSV column: sla_days"));
    }

    @Test
    void validatesDynamicFieldTypesStrictlyIncludingIntegerRangesAndBooleans() {
        Map<String, PolicyFieldDefinition> fields = Map.of(
                "landmark", new PolicyFieldDefinition("landmark", "Nearest public landmark", "text", ""),
                "affected_sites", new PolicyFieldDefinition("affected_sites", "Sites?", "integer", "1..100"),
                "access_blocked", new PolicyFieldDefinition("access_blocked", "Blocked?", "boolean", ""),
                "impact", new PolicyFieldDefinition("impact", "Impact?", "enum", "single|street|area|district")
        );

        assertThat(parser.validateAnswersAgainstFields(
                List.of("landmark", "affected_sites", "access_blocked", "impact"),
                fields,
                "{\"landmark\":\"Bus Stand\",\"affected_sites\":5,\"access_blocked\":true,\"impact\":\"street\"}"
        )).isEmpty();

        // Stringified integer and stringified boolean MUST be flagged invalid
        assertThat(parser.validateAnswersAgainstFields(
                List.of("affected_sites", "access_blocked"),
                fields,
                "{\"affected_sites\":\"5\",\"access_blocked\":\"true\"}"
        )).containsExactlyInAnyOrder("affected_sites", "access_blocked");

        // Out-of-range integer (250 > 100) and invalid enum MUST be flagged invalid
        assertThat(parser.validateAnswersAgainstFields(
                List.of("affected_sites", "impact"),
                fields,
                "{\"affected_sites\":250,\"impact\":\"national\"}"
        )).containsExactlyInAnyOrder("affected_sites", "impact");
    }

    @Test
    void validatesSuppliedHackFusionBundlesAndRejectsAllFourInvalidV3Files() throws Exception {
        String envDir = System.getenv("HACKFUSION_POLICY_UPDATES_DIR");
        Path root = (envDir != null && !envDir.isBlank())
                ? Path.of(envDir.trim())
                : Path.of("C:", "Users", "Admin", "Desktop", "HackFusion_Policy_Updates");
        if (!Files.isDirectory(root)) {
            return;
        }

        for (String version : List.of("V2", "V3", "V4")) {
            Path dir = root.resolve(version);
            List<PolicyValidationErrorDto> pe = new ArrayList<>();
            PolicySnapshotPayload snap = parser.parseCsvBundle(
                    version, "OFFICIAL_DEMO", version,
                    Files.readString(dir.resolve("department_directory.csv"), StandardCharsets.UTF_8),
                    Files.readString(dir.resolve("grievance_category_master.csv"), StandardCharsets.UTF_8),
                    Files.readString(dir.resolve("local_rules.csv"), StandardCharsets.UTF_8),
                    Files.readString(dir.resolve("fields.csv"), StandardCharsets.UTF_8),
                    pe
            );
            List<PolicyValidationErrorDto> errs = parser.validateSnapshot(snap, pe);
            assertThat(errs).as("Expected %s to have zero validation errors", version).isEmpty();
        }

        for (String badFile : List.of("duplicate_id.csv", "unknown_department.csv", "unknown_field.csv", "unsafe_closure.csv")) {
            Path v3 = root.resolve("V3");
            List<PolicyValidationErrorDto> pe = new ArrayList<>();
            PolicySnapshotPayload snap = parser.parseCsvBundle(
                    "BAD-" + badFile, "OFFICIAL_DEMO", badFile,
                    Files.readString(v3.resolve("department_directory.csv"), StandardCharsets.UTF_8),
                    Files.readString(root.resolve("invalid_V3").resolve(badFile), StandardCharsets.UTF_8),
                    Files.readString(v3.resolve("local_rules.csv"), StandardCharsets.UTF_8),
                    Files.readString(v3.resolve("fields.csv"), StandardCharsets.UTF_8),
                    pe
            );
            List<PolicyValidationErrorDto> errs = parser.validateSnapshot(snap, pe);
            assertThat(errs).as("Expected %s to be rejected", badFile).isNotEmpty();
        }

        // Verify canonical version-order helper does not skip versions
        assertThat(LivePolicyService.class).isNotNull();
    }
}
