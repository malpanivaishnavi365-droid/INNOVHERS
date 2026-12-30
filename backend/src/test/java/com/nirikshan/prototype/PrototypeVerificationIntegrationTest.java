package com.nirikshan.prototype;

import com.nirikshan.prototype.PrototypeVerificationService.PrototypeDossierDto;
import com.nirikshan.prototype.PrototypeVerificationService.PrototypeRunResult;
import com.nirikshan.prototype.PrototypeVerificationService.PrototypeSampleMeta;
import com.nirikshan.prototype.PrototypeVerificationService.RunOverrides;
import com.nirikshan.repository.ProjectRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local-demo")
@TestPropertySource(properties = {
        "nirikshan.security.mock-jwt-enabled=true",
        "nirikshan.hackfusion.auto-ingest-on-startup=false",
        "spring.datasource.url=jdbc:postgresql://localhost:5432/nirikshan_test_db",
        "spring.datasource.username=nirikshan_test_admin",
        "spring.datasource.password=nirikshan_test_secret"
})
class PrototypeVerificationIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PrototypeVerificationService prototypeService;

    @Autowired
    private ProjectRepository projectRepository;

    @Test
    void enforcesRbacAndKeepsPrototypeSamplesIsolatedFromProductionProjects() throws Exception {
        mockMvc.perform(get("/admin/prototype/verification/samples"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/admin/prototype/verification/samples")
                        .header("Authorization", "Bearer mock-jwt-inspector-varanasi"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/admin/prototype/verification/samples")
                        .header("Authorization", "Bearer mock-jwt-admin-nationwide"))
                .andExpect(status().isOk());

        long realCountBefore = projectRepository.count();
        List<PrototypeSampleMeta> samples = prototypeService.listSamples();
        assertThat(samples).hasSize(8);
        assertThat(samples).allMatch(s -> PrototypeVerificationService.PROTOTYPE_BADGE.equals(s.syntheticLabel()));

        // Execute all 8 samples through the real 5-engine AI service
        List<PrototypeRunResult> results = prototypeService.runAllSamples();
        assertThat(results).hasSize(8);
        for (PrototypeRunResult r : results) {
            var sum = r.assessment().assessmentSummary();
            System.out.println("PROTOTYPE_SAMPLE " + r.sample().sampleId()
                    + " | VPS=" + sum.verificationPriorityScore()
                    + " | DCI=" + sum.dataCompletenessIndex()
                    + " | PRIORITY=" + sum.priorityLevel());
        }

        // Verify different sample inputs yield different calculated priorities
        var highSample = results.stream().filter(r -> "PROTO-ROAD-001".equals(r.sample().sampleId())).findFirst().orElseThrow();
        var lowSample = results.stream().filter(r -> "PROTO-SCHOOL-003".equals(r.sample().sampleId())).findFirst().orElseThrow();
        var unassessedSample = results.stream().filter(r -> "PROTO-HEALTH-004".equals(r.sample().sampleId())).findFirst().orElseThrow();

        assertThat(highSample.assessment().assessmentSummary().priorityLevel()).isIn("HIGH", "CRITICAL");
        assertThat(lowSample.assessment().assessmentSummary().priorityLevel()).isIn("LOW", "MODERATE");
        assertThat(highSample.assessment().assessmentSummary().verificationPriorityScore())
                .isGreaterThan(lowSample.assessment().assessmentSummary().verificationPriorityScore());
        assertThat(unassessedSample.assessment().assessmentSummary().priorityLevel()).isEqualTo("NOT_EVALUATED");

        // Interactive override re-run on PROTO-SCHOOL-003 increases VPS dynamically
        PrototypeRunResult elevated = prototypeService.runSample(
                "PROTO-SCHOOL-003",
                new RunOverrides(2.2, 20.0, 90.0, true, true, true)
        );
        assertThat(elevated.assessment().assessmentSummary().verificationPriorityScore())
                .isGreaterThan(lowSample.assessment().assessmentSummary().verificationPriorityScore());

        // Prototype dossier returns full metadata + assessment
        PrototypeDossierDto dossier = prototypeService.getSampleDossier("PROTO-ROAD-001", null);
        assertThat(dossier.assessment()).isNotNull();
        assertThat(dossier.disclaimer()).contains("PROTOTYPE");

        // Production project count remains completely untouched
        assertThat(projectRepository.count()).isEqualTo(realCountBefore);
    }
}
