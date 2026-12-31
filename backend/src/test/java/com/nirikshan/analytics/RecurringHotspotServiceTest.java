package com.nirikshan.analytics;

import com.nirikshan.analytics.entity.IncidentGroup;
import com.nirikshan.analytics.entity.RecurringHotspotAssessment;
import com.nirikshan.analytics.repository.IncidentGroupRepository;
import com.nirikshan.analytics.repository.RecurringHotspotAssessmentRepository;
import com.nirikshan.analytics.service.RecurringHotspotService;
import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.FieldEvidenceAssessmentRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.security.ProjectSecurityService.UserGeographicScope;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class RecurringHotspotServiceTest {

    private static CitizenDevelopmentRequest req(
            String ref, String category, String locality, double lat, double lon,
            OffsetDateTime createdAt, OffsetDateTime closedAt) {
        CitizenDevelopmentRequest r = new CitizenDevelopmentRequest();
        r.setId(UUID.randomUUID());
        r.setReferenceId(ref);
        r.setCategory(category);
        r.setState("Maharashtra");
        r.setDistrict("Nanded");
        r.setVillageLocality(locality);
        r.setLatitude(BigDecimal.valueOf(lat));
        r.setLongitude(BigDecimal.valueOf(lon));
        r.setCreatedAt(createdAt);
        if (closedAt != null) {
            r.setStatus("CLOSED");
            r.setClosedAt(closedAt);
        } else {
            r.setStatus("SUBMITTED");
        }
        return r;
    }

    @Test
    void distinguishesSingleLeakMultiReportsFromSeparateRecurringLeaksAndEnforcesRbac() {
        CitizenDevelopmentRequestRepository reqRepo = mock(CitizenDevelopmentRequestRepository.class);
        FieldEvidenceAssessmentRepository evRepo = mock(FieldEvidenceAssessmentRepository.class);
        IncidentGroupRepository igRepo = mock(IncidentGroupRepository.class);
        RecurringHotspotAssessmentRepository hsRepo = mock(RecurringHotspotAssessmentRepository.class);
        AuditService audit = mock(AuditService.class);
        NotificationService notif = mock(NotificationService.class);

        Map<String, IncidentGroup> savedGroups = new HashMap<>();
        Map<String, RecurringHotspotAssessment> savedHotspots = new HashMap<>();

        when(evRepo.findAll()).thenReturn(List.of());
        when(igRepo.findByIncidentKey(any())).thenAnswer(inv -> Optional.ofNullable(savedGroups.get(inv.getArgument(0, String.class))));
        when(igRepo.save(any())).thenAnswer(inv -> {
            IncidentGroup g = inv.getArgument(0);
            if (g.getId() == null) g.setId(UUID.randomUUID());
            savedGroups.put(g.getIncidentKey(), g);
            return g;
        });
        when(hsRepo.findByHotspotKey(any())).thenAnswer(inv -> Optional.ofNullable(savedHotspots.get(inv.getArgument(0, String.class))));
        when(hsRepo.save(any())).thenAnswer(inv -> {
            RecurringHotspotAssessment h = inv.getArgument(0);
            if (h.getId() == null) h.setId(UUID.randomUUID());
            savedHotspots.put(h.getHotspotKey(), h);
            return h;
        });
        when(hsRepo.findById(any())).thenAnswer(inv -> {
            UUID id = inv.getArgument(0);
            return savedHotspots.values().stream().filter(h -> id.equals(h.getId())).findFirst();
        });

        List<CitizenDevelopmentRequest> data = List.of(
                // Demo A: 3 reports of ONE leak in Shivaji Nagar (mixing WATER & DRINKING_WATER!)
                req("JA-SHIV-A1", "WATER", "Shivaji Nagar A", 19.1383, 77.3210, OffsetDateTime.of(2026, 1, 10, 9, 0, 0, 0, ZoneOffset.UTC), null),
                req("JA-SHIV-A2", "DRINKING_WATER", "Shivaji Nagar A", 19.1384, 77.3211, OffsetDateTime.of(2026, 1, 10, 14, 0, 0, 0, ZoneOffset.UTC), null),
                req("JA-SHIV-A3", "WATER_SUPPLY", "Shivaji Nagar A", 19.1385, 77.3210, OffsetDateTime.of(2026, 1, 11, 11, 0, 0, 0, ZoneOffset.UTC), null),
                // Demo B: 3 separate leaks months apart in Shivaji Nagar B with earlier repairs
                req("JA-SHIV-B1", "WATER", "Shivaji Nagar B", 19.1520, 77.3350, OffsetDateTime.of(2026, 1, 10, 10, 0, 0, 0, ZoneOffset.UTC), OffsetDateTime.of(2026, 1, 20, 16, 0, 0, 0, ZoneOffset.UTC)),
                req("JA-SHIV-B2", "DRINKING_WATER", "Shivaji Nagar B", 19.1521, 77.3351, OffsetDateTime.of(2026, 4, 12, 10, 0, 0, 0, ZoneOffset.UTC), OffsetDateTime.of(2026, 4, 24, 15, 0, 0, 0, ZoneOffset.UTC)),
                req("JA-SHIV-B3", "WATER", "Shivaji Nagar B", 19.1520, 77.3352, OffsetDateTime.of(2026, 8, 15, 10, 0, 0, 0, ZoneOffset.UTC), null),
                // Unrelated far location (> 500m) same day must NOT merge into Demo A
                req("JA-FAR-C1", "WATER", "Other Colony", 19.2500, 77.4500, OffsetDateTime.of(2026, 1, 10, 10, 0, 0, 0, ZoneOffset.UTC), null)
        );
        when(reqRepo.findAll()).thenReturn(data);

        RecurringHotspotService svc = new RecurringHotspotService(reqRepo, evRepo, igRepo, hsRepo, audit, notif);
        ReflectionTestUtils.setField(svc, "aiServiceBaseUrl", "http://127.0.0.1:59999");

        var nandedScope = new UserGeographicScope(false, "Maharashtra", "Nanded", "ROLE_DISTRICT_REVIEWER", false);
        var summary1 = svc.analyzeAndPersist(nandedScope);

        // Demo A: 1 incident group with 3 reports, 0 recurring hotspot
        assertThat(summary1.incidentGroups()).anyMatch(g ->
                g.villageLocality().equals("Shivaji Nagar A") && g.reportCount() == 3
                        && g.grievanceRefs().containsAll(List.of("JA-SHIV-A1", "JA-SHIV-A2", "JA-SHIV-A3")));
        assertThat(summary1.recurringHotspots()).noneMatch(h -> h.villageLocality().equals("Shivaji Nagar A"));

        // Demo B: 1 recurring hotspot with 3 distinct incidents, hypothesis + uncertainty
        var hsB = summary1.recurringHotspots().stream()
                .filter(h -> h.villageLocality().equals("Shivaji Nagar B"))
                .findFirst().orElseThrow();
        assertThat(hsB.distinctIncidentCount()).isEqualTo(3);
        assertThat(hsB.totalReportCount()).isEqualTo(3);
        assertThat(hsB.supportingGrievanceRefs()).containsExactlyInAnyOrder("JA-SHIV-B1", "JA-SHIV-B2", "JA-SHIV-B3");
        assertThat(hsB.earlierRepairDates()).containsExactly("2026-01-20", "2026-04-24");
        assertThat(hsB.rootCauseHypothesis()).containsIgnoringCase("not confirmed fact");
        assertThat(hsB.missingInfoUncertainty()).containsIgnoringCase("inspection is required");
        assertThat(hsB.evidenceStrength()).isEqualTo("HIGH");
        assertThat(hsB.reviewStatus()).isEqualTo("PENDING_REVIEW");

        // Idempotent rerun creates ZERO duplicate groups or hotspots
        int igCount = savedGroups.size();
        int hsCount = savedHotspots.size();
        svc.analyzeAndPersist(nandedScope);
        assertThat(savedGroups).hasSize(igCount);
        assertThat(savedHotspots).hasSize(hsCount);

        // Cross-district review denied; Nanded reviewer accepted
        var vnsScope = new UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_DISTRICT_REVIEWER", false);
        assertThatThrownBy(() -> svc.reviewRecommendation(hsB.id(), "ACCEPTED_FOR_INSPECTION", "ok", "rev-vns", "ROLE_DISTRICT_REVIEWER", vnsScope))
                .isInstanceOf(AccessDeniedException.class);
        var reviewed = svc.reviewRecommendation(hsB.id(), "ACCEPTED_FOR_INSPECTION", "Pipeline check scheduled", "rev-nanded", "ROLE_DISTRICT_REVIEWER", nandedScope);
        assertThat(reviewed.reviewStatus()).isEqualTo("ACCEPTED_FOR_INSPECTION");
        assertThat(reviewed.reviewedByActor()).isEqualTo("rev-nanded");

        // Synthetic Demo A vs B comparison
        Map<String, Object> demo = svc.runSyntheticDemoComparison();
        assertThat(demo.get("dataOrigin")).isEqualTo("SYNTHETIC_DEMO_DATA");
        assertThat(demo.get("persistedToProduction")).isEqualTo(false);
    }
}
