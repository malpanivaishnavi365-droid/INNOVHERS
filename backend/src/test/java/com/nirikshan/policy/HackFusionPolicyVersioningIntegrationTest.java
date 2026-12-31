package com.nirikshan.policy;

import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.service.JanAavashyaktaService;
import com.nirikshan.policy.dto.PolicyDtos.*;
import com.nirikshan.policy.service.LivePolicyService;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("local-demo")
@TestPropertySource(properties = {
        "nirikshan.security.mock-jwt-enabled=true",
        "nirikshan.hackfusion.auto-ingest-on-startup=false",
        "spring.datasource.url=jdbc:postgresql://localhost:5432/nirikshan_test_db",
        "spring.datasource.username=nirikshan_test_admin",
        "spring.datasource.password=nirikshan_test_secret"
})
class HackFusionPolicyVersioningIntegrationTest {

    private static final Path POLICY_ZIP_ROOT = resolvePolicyUpdatesRoot();

    private static Path resolvePolicyUpdatesRoot() {
        String envDir = System.getenv("HACKFUSION_POLICY_UPDATES_DIR");
        if (envDir != null && !envDir.isBlank()) {
            return Path.of(envDir.trim());
        }
        String propDir = System.getProperty("hackfusion.policy.updates.dir");
        if (propDir != null && !propDir.isBlank()) {
            return Path.of(propDir.trim());
        }
        return Path.of("C:", "Users", "Admin", "Desktop", "HackFusion_Policy_Updates");
    }

    @Autowired
    private LivePolicyService policyService;

    @Autowired
    private CitizenDevelopmentRequestRepository requestRepository;

    @Autowired
    private JanAavashyaktaService janAavashyaktaService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void fullHackFusionPolicyLifecycleV1ToV2InvalidV3V3V4RollbackAndConcurrency() throws Exception {
        LocalDate demoDate = LocalDate.of(2026, 12, 29);
        OffsetDateTime demoSubmittedAt = demoDate.atStartOfDay().atOffset(ZoneOffset.UTC);

        // 1. Ensure V1 baseline is initialized and active
        policyService.ensureBaselineV1Initialized();
        policyService.refreshActiveCache();
        PolicyVersionDetailDto activeInitial = policyService.getActivePolicyDetail();
        assertThat(activeInitial.summary().status()).isEqualTo("PUBLISHED");

        // Create an open C001 pothole case in Nanded & a CLOSED historical case pinned to V1
        String openRef = "GRV-NANDED-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        CitizenDevelopmentRequest openCase = new CitizenDevelopmentRequest();
        openCase.setReferenceId(openRef);
        openCase.setTrackingTokenHash("hash-" + openRef);
        openCase.setTitle("Pothole on Nanded Station Road");
        openCase.setCategory("Roads and Infrastructure");
        openCase.setCategoryId("C001");
        openCase.setSubcategory("Potholes / damaged roads");
        openCase.setState("Maharashtra");
        openCase.setDistrict("Nanded");
        openCase.setBlockTaluka("Nanded");
        openCase.setVillageLocality("Nanded");
        openCase.setDescription("Deep pothole near bus stand");
        openCase.setReasonForNeed("Road safety");
        openCase.setCitizenNamePrivate("Protected Citizen Name");
        openCase.setCitizenContactPrivate("9999988888");
        openCase.setStatus("HUMAN_REVIEW_REQUIRED");
        openCase.setPolicyVersionId("V1");
        openCase.setAssignedDepartmentCode("D001");
        openCase.setCreatedAt(demoSubmittedAt);
        openCase.setResponseDeadlineAt(demoSubmittedAt.plusDays(4));
        openCase.setResolutionTargetAt(demoSubmittedAt.plusDays(4));
        openCase = requestRepository.save(openCase);

        String closedRef = "GRV-CLOSED-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        CitizenDevelopmentRequest closedCase = new CitizenDevelopmentRequest();
        closedCase.setReferenceId(closedRef);
        closedCase.setTrackingTokenHash("hash-" + closedRef);
        closedCase.setTitle("Closed V1 Pothole");
        closedCase.setCategory("Roads and Infrastructure");
        closedCase.setCategoryId("C001");
        closedCase.setSubcategory("Potholes / damaged roads");
        closedCase.setState("Maharashtra");
        closedCase.setDistrict("Nanded");
        closedCase.setBlockTaluka("Nanded");
        closedCase.setVillageLocality("Nanded");
        closedCase.setDescription("Already resolved");
        closedCase.setReasonForNeed("Road safety");
        closedCase.setStatus("CLOSED");
        closedCase.setPolicyVersionId("V1");
        closedCase.setAssignedDepartmentCode("D001");
        closedCase.setCreatedAt(demoSubmittedAt.minusDays(5));
        closedCase.setClosedAt(demoSubmittedAt.minusDays(1));
        closedCase = requestRepository.save(closedCase);

        // Out-of-order forward jump V1 -> V3 must be rejected while V1 stays active
        Map<String, Object> outOfOrderRes = importFolder("V3", true, "Out-of-order V3 jump test");
        assertThat(outOfOrderRes.get("status")).isEqualTo("VERSION_ORDER_INVALID");
        assertThat(outOfOrderRes.get("activated")).isEqualTo(false);
        assertThat(policyService.getActivePolicyDetail().summary().versionId()).isEqualTo("V1");
        String stagedV3Id = String.valueOf(outOfOrderRes.get("versionId"));
        jdbcTemplate.update("DELETE FROM policy_versions WHERE version_id = ?", stagedV3Id);

        // 2. Import & Activate V2
        Map<String, Object> v2Res = importFolder("V2", true, "V2 HackFusion update");
        String v2Id = String.valueOf(v2Res.get("versionId"));
        assertThat(v2Res.get("activated")).isEqualTo(true);

        EffectivePolicyDecision v2Nanded = policyService.evaluateEffectivePolicy(
                "C001", "Nanded", demoDate, "{\"landmark\":\"Bus Stand\"}"
        );
        assertThat(v2Nanded.departmentId()).isEqualTo("D021");
        assertThat(v2Nanded.slaDays()).isEqualTo(4);
        assertThat(v2Nanded.dueDate()).isEqualTo(LocalDate.of(2027, 1, 2));
        assertThat(v2Nanded.evidenceMode()).isEqualTo("standard");
        assertThat(v2Nanded.requiredFields()).containsExactly("landmark");
        assertThat(v2Nanded.missingOrInvalidFields()).isEmpty();

        EffectivePolicyDecision v2Bhokar = policyService.evaluateEffectivePolicy("C001", "Bhokar", demoDate, null);
        assertThat(v2Bhokar.localRuleMatched()).isTrue();
        assertThat(v2Bhokar.departmentId()).isEqualTo("D001");
        assertThat(v2Bhokar.slaDays()).isEqualTo(3);

        // Verify open case re-evaluated to V2 (D021) while closed case remains V1 (D001)
        CitizenDevelopmentRequest openAfterV2 = requestRepository.findByReferenceId(openRef).orElseThrow();
        CitizenDevelopmentRequest closedAfterV2 = requestRepository.findByReferenceId(closedRef).orElseThrow();
        assertThat(openAfterV2.getPolicyVersionId()).isEqualTo(v2Id);
        assertThat(openAfterV2.getAssignedDepartmentCode()).isEqualTo("D021");
        assertThat(closedAfterV2.getPolicyVersionId()).isEqualTo("V1");
        assertThat(closedAfterV2.getAssignedDepartmentCode()).isEqualTo("D001");

        // 3. Test all 4 invalid_V3 replacements — each must be rejected & V2 must stay active
        for (String badFile : List.of("duplicate_id.csv", "unknown_department.csv", "unknown_field.csv", "unsafe_closure.csv")) {
            Map<String, Object> badRes = policyService.importCsvBundle(
                    "BAD-" + badFile.replace(".csv", ""),
                    Files.readString(POLICY_ZIP_ROOT.resolve("V3/department_directory.csv"), StandardCharsets.UTF_8),
                    Files.readString(POLICY_ZIP_ROOT.resolve("invalid_V3").resolve(badFile), StandardCharsets.UTF_8),
                    Files.readString(POLICY_ZIP_ROOT.resolve("V3/local_rules.csv"), StandardCharsets.UTF_8),
                    Files.readString(POLICY_ZIP_ROOT.resolve("V3/fields.csv"), StandardCharsets.UTF_8),
                    "Invalid V3 test: " + badFile,
                    true,
                    "admin-test"
            );
            assertThat(badRes.get("status")).isEqualTo("VALIDATION_FAILED");
            assertThat(badRes.get("activated")).isEqualTo(false);
            assertThat(policyService.getActivePolicyDetail().summary().versionId()).isEqualTo(v2Id);
        }

        // 4. Import & Activate valid V3
        Map<String, Object> v3Res = importFolder("V3", true, "V3 HackFusion update");
        String v3Id = String.valueOf(v3Res.get("versionId"));
        assertThat(v3Res.get("activated")).isEqualTo(true);

        EffectivePolicyDecision v3Nanded = policyService.evaluateEffectivePolicy(
                "C001", "Nanded", demoDate, "{\"landmark\":\"Bus Stand\",\"access_blocked\":true}"
        );
        assertThat(v3Nanded.departmentId()).isEqualTo("D021");
        assertThat(v3Nanded.slaDays()).isEqualTo(2);
        assertThat(v3Nanded.dueDate()).isEqualTo(LocalDate.of(2026, 12, 31));
        assertThat(v3Nanded.evidenceMode()).isEqualTo("before_after");
        assertThat(v3Nanded.requiredFields()).containsExactly("landmark", "access_blocked");
        assertThat(v3Nanded.missingOrInvalidFields()).isEmpty();

        // Check affected_sites range in V3 (1..500 -> 250 valid for C002)
        EffectivePolicyDecision v3Sites = policyService.evaluateEffectivePolicy(
                "C002", "Nanded", demoDate, "{\"affected_sites\":250,\"access_blocked\":true}"
        );
        assertThat(v3Sites.missingOrInvalidFields()).isEmpty();

        // 5. Import & Activate V4
        Map<String, Object> v4Res = importFolder("V4", true, "V4 HackFusion update");
        String v4Id = String.valueOf(v4Res.get("versionId"));
        assertThat(v4Res.get("activated")).isEqualTo(true);

        EffectivePolicyDecision v4Nanded = policyService.evaluateEffectivePolicy(
                "C001", "Nanded", demoDate, "{\"landmark\":\"Bus Stand\",\"access_blocked\":true,\"days_seen\":4}"
        );
        assertThat(v4Nanded.departmentId()).isEqualTo("D021");
        assertThat(v4Nanded.slaDays()).isEqualTo(3);
        assertThat(v4Nanded.dueDate()).isEqualTo(LocalDate.of(2027, 1, 1));
        assertThat(v4Nanded.evidenceMode()).isEqualTo("before_after");
        assertThat(v4Nanded.escalationHours()).isEqualTo("12|6");
        assertThat(v4Nanded.requiredFields()).containsExactly("landmark", "access_blocked", "days_seen");
        assertThat(v4Nanded.missingOrInvalidFields()).isEmpty();

        // Check narrowed affected_sites range in V4 (1..100 -> 250 invalid for C002)
        EffectivePolicyDecision v4Sites = policyService.evaluateEffectivePolicy(
                "C002", "Nanded", demoDate, "{\"affected_sites\":250,\"days_seen\":3}"
        );
        assertThat(v4Sites.missingOrInvalidFields()).contains("affected_sites");

        // Escalation level advancement (12|6)
        Map<String, Object> esc1 = policyService.advanceEscalationLevel(openRef, "admin-test");
        assertThat(esc1.get("escalationLevel")).isEqualTo(1);
        Map<String, Object> esc2 = policyService.advanceEscalationLevel(openRef, "admin-test");
        assertThat(esc2.get("escalationLevel")).isEqualTo(2);
        assertThat(esc2.get("humanInterventionFlagged")).isEqualTo(true);
        Map<String, Object> esc3 = policyService.advanceEscalationLevel(openRef, "admin-test");
        assertThat(esc3.get("alreadyFlagged")).isEqualTo(true);

        // 6. Idempotent repeated import & publish of V4
        Map<String, Object> v4Repeat = importFolder("V4", true, "V4 repeat");
        assertThat(v4Repeat.get("duplicateSkipped")).isEqualTo(true);
        PolicyVersionDetailDto v4PubRepeat = policyService.publishVersion(v4Id, "admin-test");
        assertThat(v4PubRepeat.summary().versionId()).isEqualTo(v4Id);

        // 7. Rollback V4 -> V3
        PolicyVersionDetailDto rolled = policyService.rollbackToVersion(v3Id, "admin-test");
        assertThat(rolled.summary().status()).isEqualTo("PUBLISHED");
        assertThat(policyService.getActivePolicyDetail().summary().versionId()).isEqualTo(v3Id);
        CitizenDevelopmentRequest openAfterRollback = requestRepository.findByReferenceId(openRef).orElseThrow();
        assertThat(openAfterRollback.getPolicyVersionId()).isEqualTo(v3Id);

        // 8. Concurrent publish vs rollback test (V4 vs V2) -> exactly 1 PUBLISHED version
        ExecutorService pool = Executors.newFixedThreadPool(2);
        Callable<String> t1 = () -> policyService.publishVersion(v4Id, "admin-1").summary().versionId();
        Callable<String> t2 = () -> policyService.rollbackToVersion(v2Id, "admin-2").summary().versionId();
        List<Future<String>> futures = pool.invokeAll(List.of(t1, t2));
        pool.shutdown();
        for (Future<String> f : futures) {
            f.get(10, TimeUnit.SECONDS);
        }
        Integer publishedCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM policy_versions WHERE status = 'PUBLISHED'", Integer.class
        );
        assertThat(publishedCount).isEqualTo(1);

        // Ensure V4 is active at end of test and no citizen PII leaked into policy audit logs
        policyService.publishVersion(v4Id, "admin-test");
        Integer piiLeaks = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM policy_audit_events WHERE details::text LIKE '%Protected Citizen Name%' OR details::text LIKE '%9999988888%'",
                Integer.class
        );
        assertThat(piiLeaks).isZero();

        // Restore V1 baseline in test DB so HackFusionDatasetIngestionDbTest (30 V1 categories) remains green
        policyService.rollbackToVersion("V1", "test-cleanup");
        jdbcTemplate.update("DELETE FROM grievance_category_registry WHERE category_id NOT IN (SELECT category_id FROM policy_category_snapshots WHERE version_id = 'V1')");
        jdbcTemplate.update("UPDATE grievance_category_registry SET dataset_version = 'HACKFUSION_V1'");
        jdbcTemplate.update("DELETE FROM policy_versions WHERE version_id <> 'V1'");
        jdbcTemplate.update("DELETE FROM citizen_development_requests WHERE reference_id IN (?, ?)", openRef, closedRef);
    }

    @Test
    void citizenOwnerCanSubmitOnlyMissingPolicyFieldsOnExistingGrievanceWithoutCreatingDuplicate() throws Exception {
        policyService.ensureBaselineV1Initialized();
        String ref = "JA-EXT01-MF-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        String rawTrackingToken = "track-secret-" + UUID.randomUUID();
        java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
        byte[] digest = md.digest(rawTrackingToken.getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder();
        for (byte b : digest) hex.append(String.format("%02x", b));

        OffsetDateTime originalCreated = OffsetDateTime.of(2026, 12, 20, 9, 30, 0, 0, ZoneOffset.UTC);
        CitizenDevelopmentRequest req = new CitizenDevelopmentRequest();
        req.setReferenceId(ref);
        req.setTrackingTokenHash(hex.toString());
        req.setTitle("Missing policy field grievance");
        req.setCategory("DRINKING_WATER");
        req.setCategoryId("C003");
        req.setState("Maharashtra");
        req.setDistrict("Nanded");
        req.setBlockTaluka("Nanded");
        req.setVillageLocality("Taroda");
        req.setDescription("Pipeline leakage reported earlier.");
        req.setReasonForNeed("Water supply disrupted.");
        req.setStatus("SUBMITTED");
        req.setPolicyVersionId("V1");
        req.setMissingOrInvalidFields("recurring");
        req.setIntakeAnswersJson("{\"landmark\":\"Near School\"}");
        req.setCreatedAt(originalCreated);
        CitizenDevelopmentRequest saved = requestRepository.save(req);

        long countBefore = requestRepository.count();

        // Unauthorized caller rejected
        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                janAavashyaktaService.submitMissingPolicyFields(ref, "wrong-token", null, "{\"recurring\":true}")
        ).isInstanceOf(AccessDeniedException.class);

        // Authorized owner fetches only missing fields
        var statusBefore = janAavashyaktaService.getMissingPolicyFields(ref, rawTrackingToken, null);
        assertThat(statusBefore.missingFieldIds()).containsExactly("recurring");
        assertThat(statusBefore.missingFields()).hasSize(1);

        // Authorized owner submits missing fields -> updates same grievance, preserves ID & createdAt
        var updated = janAavashyaktaService.submitMissingPolicyFields(
                ref, rawTrackingToken, null, "{\"recurring\":true}"
        );
        assertThat(updated.updated()).isTrue();
        assertThat(updated.missingFieldIds()).isEmpty();
        assertThat(updated.intakeAnswersJson()).contains("landmark").contains("recurring");

        CitizenDevelopmentRequest after = requestRepository.findByReferenceId(ref).orElseThrow();
        assertThat(after.getId()).isEqualTo(saved.getId());
        assertThat(after.getMissingOrInvalidFields()).isNull();
        assertThat(after.getCreatedAt()).isEqualTo(originalCreated);
        assertThat(requestRepository.count()).isEqualTo(countBefore);

        jdbcTemplate.update("DELETE FROM citizen_development_requests WHERE reference_id = ?", ref);
    }

    private Map<String, Object> importFolder(String folder, boolean activate, String notes) throws Exception {
        Path dir = POLICY_ZIP_ROOT.resolve(folder);
        return policyService.importCsvBundle(
                folder,
                Files.readString(dir.resolve("department_directory.csv"), StandardCharsets.UTF_8),
                Files.readString(dir.resolve("grievance_category_master.csv"), StandardCharsets.UTF_8),
                Files.readString(dir.resolve("local_rules.csv"), StandardCharsets.UTF_8),
                Files.readString(dir.resolve("fields.csv"), StandardCharsets.UTF_8),
                notes,
                activate,
                "admin-test"
        );
    }
}
