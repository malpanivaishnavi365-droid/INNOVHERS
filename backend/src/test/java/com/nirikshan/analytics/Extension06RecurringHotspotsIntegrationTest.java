package com.nirikshan.analytics;

import com.nirikshan.analytics.repository.RecurringHotspotAssessmentRepository;
import com.nirikshan.analytics.service.RecurringHotspotService;
import com.nirikshan.analytics.service.RecurringHotspotService.HotspotAnalysisSummary;
import com.nirikshan.analytics.service.RecurringHotspotService.HotspotAssessmentDto;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.security.ProjectSecurityService.UserGeographicScope;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local-demo")
@Transactional
@TestPropertySource(properties = {
        "nirikshan.security.mock-jwt-enabled=true",
        "nirikshan.hackfusion.auto-ingest-on-startup=false",
        "spring.datasource.url=jdbc:postgresql://localhost:5432/nirikshan_test_db",
        "spring.datasource.username=nirikshan_test_admin",
        "spring.datasource.password=nirikshan_test_secret"
})
class Extension06RecurringHotspotsIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CitizenDevelopmentRequestRepository requestRepository;

    @Autowired
    private RecurringHotspotService hotspotService;

    @Autowired
    private RecurringHotspotAssessmentRepository hotspotRepository;

    private CitizenDevelopmentRequest seed(
            String ref, String category, String district, String locality,
            Double lat, Double lon, OffsetDateTime createdAt, OffsetDateTime repairAt) {
        CitizenDevelopmentRequest r = new CitizenDevelopmentRequest();
        r.setReferenceId(ref);
        r.setTrackingTokenHash("tok-" + ref);
        r.setTitle(category + " issue in " + locality);
        r.setCategory(category);
        r.setState("Uttar Pradesh");
        r.setDistrict(district);
        r.setVillageLocality(locality);
        r.setDescription("Detailed public grievance report for " + ref + " in " + locality);
        r.setReasonForNeed("Infrastructure safety and continuity");
        if (lat != null) r.setLatitude(BigDecimal.valueOf(lat));
        if (lon != null) r.setLongitude(BigDecimal.valueOf(lon));
        r.setCreatedAt(createdAt);
        r.setUpdatedAt(createdAt);
        if (repairAt != null) {
            r.setStatus("CLOSED");
            r.setClosedAt(repairAt);
            r.setInspectorVerifiedAt(repairAt.minusHours(4));
        } else {
            r.setStatus("SUBMITTED");
        }
        return requestRepository.saveAndFlush(r);
    }

    @Test
    void singleIncidentVsRecurringHotspotRootCauseUncertaintyIdempotencyAndRbac() throws Exception {
        String tag = UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        String locA = "LocalityA-" + tag;
        String locB = "LocalityB-" + tag;
        String locNoGps = "LocalityNoGps-" + tag;

        // 1. Multiple reports of ONE water leak in Locality A (Jan 10-11) -> 1 IncidentGroup, 0 hotspots
        seed("HS-" + tag + "-A1", "WATER", "Varanasi", locA, 25.3176, 82.9739,
                OffsetDateTime.of(2026, 1, 10, 9, 0, 0, 0, ZoneOffset.UTC), null);
        seed("HS-" + tag + "-A2", "WATER", "Varanasi", locA, 25.3177, 82.9740,
                OffsetDateTime.of(2026, 1, 10, 14, 0, 0, 0, ZoneOffset.UTC), null);
        seed("HS-" + tag + "-A3", "WATER", "Varanasi", locA, 25.3178, 82.9739,
                OffsetDateTime.of(2026, 1, 11, 11, 0, 0, 0, ZoneOffset.UTC), null);

        // 2. Separate water leaks months apart in Locality B with earlier repairs -> 3 incidents, 1 hotspot
        seed("HS-" + tag + "-B1", "WATER", "Varanasi", locB, 25.3300, 82.9900,
                OffsetDateTime.of(2026, 1, 10, 10, 0, 0, 0, ZoneOffset.UTC),
                OffsetDateTime.of(2026, 1, 20, 16, 0, 0, 0, ZoneOffset.UTC));
        seed("HS-" + tag + "-B2", "WATER", "Varanasi", locB, 25.3301, 82.9901,
                OffsetDateTime.of(2026, 4, 12, 10, 0, 0, 0, ZoneOffset.UTC),
                OffsetDateTime.of(2026, 4, 24, 15, 0, 0, 0, ZoneOffset.UTC));
        seed("HS-" + tag + "-B3", "WATER", "Varanasi", locB, 25.3300, 82.9902,
                OffsetDateTime.of(2026, 8, 15, 10, 0, 0, 0, ZoneOffset.UTC), null);

        // Different category in Locality B must NOT merge into WATER hotspot
        seed("HS-" + tag + "-B-ROAD", "ROADS_CIVIL", "Varanasi", locB, 25.3300, 82.9900,
                OffsetDateTime.of(2026, 5, 1, 10, 0, 0, 0, ZoneOffset.UTC), null);

        // 3. Missing coordinates in LocalityNoGps -> lower geoConfidence (LOCALITY_HIERARCHY)
        seed("HS-" + tag + "-N1", "DRAINAGE", "Varanasi", locNoGps, null, null,
                OffsetDateTime.of(2026, 2, 1, 10, 0, 0, 0, ZoneOffset.UTC), null);
        seed("HS-" + tag + "-N2", "DRAINAGE", "Varanasi", locNoGps, null, null,
                OffsetDateTime.of(2026, 5, 1, 10, 0, 0, 0, ZoneOffset.UTC), null);

        UserGeographicScope varanasiScope = new UserGeographicScope(false, "Uttar Pradesh", "Varanasi", null, false);
        HotspotAnalysisSummary run1 = hotspotService.analyzeAndPersist(varanasiScope);

        // Locality A has exactly 1 incident group with 3 refs, and NO recurring hotspot
        assertThat(run1.incidentGroups())
                .anyMatch(g -> locA.equals(g.villageLocality()) && g.reportCount() == 3
                        && g.grievanceRefs().containsAll(List.of("HS-" + tag + "-A1", "HS-" + tag + "-A2", "HS-" + tag + "-A3")));
        assertThat(run1.recurringHotspots()).noneMatch(h -> locA.equals(h.villageLocality()));

        // Locality B has 1 WATER recurring hotspot with 3 distinct incidents & hypothesis uncertainty
        HotspotAssessmentDto hsB = run1.recurringHotspots().stream()
                .filter(h -> locB.equals(h.villageLocality()) && "WATER".equals(h.category()))
                .findFirst().orElseThrow();
        assertThat(hsB.distinctIncidentCount()).isEqualTo(3);
        assertThat(hsB.totalReportCount()).isEqualTo(3);
        assertThat(hsB.supportingGrievanceRefs())
                .containsExactlyInAnyOrder("HS-" + tag + "-B1", "HS-" + tag + "-B2", "HS-" + tag + "-B3");
        assertThat(hsB.earlierRepairDates()).hasSize(2);
        assertThat(hsB.rootCauseHypothesis()).containsIgnoringCase("Hypothesis");
        assertThat(hsB.missingInfoUncertainty()).containsIgnoringCase("inspection is required");
        assertThat(hsB.reviewStatus()).isEqualTo("PENDING_REVIEW");

        // Missing coordinates -> LOCALITY_HIERARCHY & explicit spatial uncertainty
        HotspotAssessmentDto hsNoGps = run1.recurringHotspots().stream()
                .filter(h -> locNoGps.equals(h.villageLocality()))
                .findFirst().orElseThrow();
        assertThat(hsNoGps.geoConfidence()).isEqualTo("LOCALITY_HIERARCHY");
        assertThat(hsNoGps.missingInfoUncertainty()).containsIgnoringCase("Exact GPS coordinates unavailable");

        // Idempotent rerun must NOT create duplicate hotspot rows
        long countBefore = hotspotRepository.count();
        hotspotService.analyzeAndPersist(varanasiScope);
        assertThat(hotspotRepository.count()).isEqualTo(countBefore);

        // RBAC enforcement: unauthenticated blocked, inspector cannot review, cross-district denied, Varanasi reviewer succeeds
        mockMvc.perform(get("/analytics/hotspots"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/analytics/hotspots/" + hsB.id() + "/review")
                        .header("Authorization", "Bearer mock-jwt-inspector-varanasi")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"ACCEPTED_FOR_INSPECTION\"}"))
                .andExpect(status().isForbidden());

        assertThatThrownBy(() -> hotspotService.reviewRecommendation(
                hsB.id(), "ACCEPTED_FOR_INSPECTION", "ok", "usr-reviewer-gorakhpur", "ROLE_DISTRICT_REVIEWER",
                new UserGeographicScope(false, "Uttar Pradesh", "Gorakhpur", null, false)
        )).isInstanceOf(AccessDeniedException.class);

        mockMvc.perform(post("/analytics/hotspots/" + hsB.id() + "/review")
                        .header("Authorization", "Bearer mock-jwt-reviewer-varanasi")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"ACCEPTED_FOR_INSPECTION\",\"notes\":\"Scheduled pipeline check\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reviewStatus").value("ACCEPTED_FOR_INSPECTION"))
                .andExpect(jsonPath("$.reviewedByActor").value("usr-reviewer-varanasi"));

        // Synthetic Demo A vs B endpoint
        mockMvc.perform(get("/analytics/hotspots/demo/synthetic-cases")
                        .header("Authorization", "Bearer mock-jwt-reviewer-varanasi"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dataOrigin").value("SYNTHETIC_DEMO_DATA"))
                .andExpect(jsonPath("$.persistedToProduction").value(false))
                .andExpect(jsonPath("$.demoA_singleIncidentMultipleReports.distinctIncidentCount").value(1))
                .andExpect(jsonPath("$.demoA_singleIncidentMultipleReports.recurringHotspotDetected").value(false))
                .andExpect(jsonPath("$.demoB_recurringHotspotAfterRepairs.distinctIncidentCount").value(3))
                .andExpect(jsonPath("$.demoB_recurringHotspotAfterRepairs.recurringHotspotDetected").value(true));
    }
}
