package com.nirikshan.citizen;

import com.nirikshan.citizen.auth.CitizenAuthService;
import com.nirikshan.citizen.dto.CitizenDtos.CitizenRequestCreationResponse;
import com.nirikshan.citizen.dto.CitizenDtos.CreateCitizenRequestDto;
import com.nirikshan.citizen.entity.CitizenComplaintPhoto;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenComplaintPhotoRepository;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.service.CitizenPhotoEvidenceService;
import com.nirikshan.citizen.service.EscalationLifecycleService;
import com.nirikshan.citizen.service.EscalationLifecycleService.EscalationTimelineDto;
import com.nirikshan.citizen.service.JanAavashyaktaService;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.security.ProjectSecurityService.UserGeographicScope;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
class Extension07EscalationAndReopeningIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CitizenAuthService citizenAuthService;

    @Autowired
    private JanAavashyaktaService janService;

    @Autowired
    private CitizenDevelopmentRequestRepository requestRepository;

    @Autowired
    private CitizenPhotoEvidenceService photoService;

    @Autowired
    private CitizenComplaintPhotoRepository photoRepository;

    @Autowired
    private EscalationLifecycleService escalationService;

    @Autowired
    private NotificationService notificationService;

    private String loginCitizen(String mobile, String name) {
        var otp = citizenAuthService.requestOtp(mobile);
        return citizenAuthService.verifyOtp(mobile, otp.devOtpPreview(), name).sessionToken();
    }

    private byte[] tinyPng() throws Exception {
        BufferedImage img = new BufferedImage(40, 40, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(new Color(40, 90, 140));
        g.fillRect(0, 0, 40, 40);
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        return baos.toByteArray();
    }

    @Test
    void fullDisputeReopenAndThreeTierMissedDeadlineEscalationWithIdempotencyAndRbac() throws Exception {
        String ownerToken = loginCitizen("9833300011", "Owner Citizen");
        String otherToken = loginCitizen("9833300022", "Other Citizen");

        CitizenRequestCreationResponse created = janService.createRequest(new CreateCitizenRequestDto(
                "Main road culvert collapsed near bridge",
                "ROADS_CIVIL",
                "Uttar Pradesh",
                "Varanasi",
                "Pindra",
                null,
                "Phoolpur",
                "Culvert wall collapsed causing waterlogging and unsafe traffic.",
                "Prevent accidents for school buses and commuters.",
                500,
                null, null, null, null, true,
                null, null, null,
                "ext07-idem-" + UUID.randomUUID()
        ), ownerToken);

        CitizenDevelopmentRequest original = requestRepository.findByReferenceId(created.referenceId()).orElseThrow();
        UUID originalId = original.getId();
        OffsetDateTime originalCreatedAt = original.getCreatedAt();
        OffsetDateTime dutyDeadline = originalCreatedAt.plusDays(3);

        // Attach original citizen BEFORE photo
        CitizenComplaintPhoto beforePhoto = photoService.uploadPhoto(
                created.referenceId(), created.trackingToken(),
                new MockMultipartFile("file", "culvert_before.png", "image/png", tinyPng()),
                "citizen", 25.3176, 82.9739, 8.0, "2026-12-01T09:15:00Z"
        );
        String originalPhotoSha = beforePhoto.getSha256Checksum();

        // Simulate Duty Officer marking resolved -> AWAITING_CITIZEN_CONFIRMATION
        original.setStatus("AWAITING_CITIZEN_CONFIRMATION");
        original.setCurrentEscalationTier(EscalationLifecycleService.TIER_DUTY_OFFICER);
        original.setEscalationDeadlineAt(dutyDeadline);
        original.setResponseDeadlineAt(dutyDeadline);
        requestRepository.saveAndFlush(original);

        // Unauthorized citizen cannot dispute another citizen's grievance
        assertThatThrownBy(() -> escalationService.disputeAndReopen(
                created.referenceId(), otherToken, "wrong-token", "Not fixed", "dup-1", null
        )).isInstanceOf(AccessDeniedException.class);

        // 1. Citizen disputes resolution -> reopens SAME ID & escalates Duty Officer -> Supervisor
        OffsetDateTime t1Dispute = originalCreatedAt.plusDays(1);
        EscalationTimelineDto afterDispute = escalationService.disputeAndReopen(
                created.referenceId(), ownerToken, null,
                "Culvert wall is still broken and water is overflowing.", "dispute-key-1", t1Dispute
        );
        assertThat(afterDispute.requestId()).isEqualTo(originalId);
        assertThat(afterDispute.referenceId()).isEqualTo(created.referenceId());
        assertThat(afterDispute.createdAt()).isEqualTo(originalCreatedAt);
        assertThat(afterDispute.status()).isEqualTo("REOPENED");
        assertThat(afterDispute.currentEscalationTier()).isEqualTo(EscalationLifecycleService.TIER_SUPERVISOR);
        assertThat(afterDispute.escalationLevel()).isEqualTo(1);
        assertThat(afterDispute.events()).hasSize(1);
        assertThat(afterDispute.events().get(0).previousDeadline()).isEqualTo(dutyDeadline);
        assertThat(afterDispute.events().get(0).newDeadline()).isAfter(t1Dispute);

        // Verify Supervisor notified
        assertThat(notificationService.getNotificationsForUser("ROLE_DISTRICT_REVIEWER", "Varanasi", "Uttar Pradesh", false))
                .anyMatch(n -> n.title().contains(created.referenceId()));

        // Verify original photo preserved untouched
        CitizenComplaintPhoto reloadedPhoto = photoRepository.findById(beforePhoto.getId()).orElseThrow();
        assertThat(reloadedPhoto.getSha256Checksum()).isEqualTo(originalPhotoSha);

        // 2. Duplicate dispute with same idempotencyKey does NOT escalate twice
        EscalationTimelineDto dupDispute = escalationService.disputeAndReopen(
                created.referenceId(), ownerToken, null,
                "Culvert wall is still broken and water is overflowing.", "dispute-key-1", t1Dispute.plusMinutes(5)
        );
        assertThat(dupDispute.currentEscalationTier()).isEqualTo(EscalationLifecycleService.TIER_SUPERVISOR);
        assertThat(dupDispute.events()).hasSize(1);

        // 3. Simulated clock advances past Supervisor deadline -> escalates Supervisor -> Senior Officer
        OffsetDateTime supDeadline = afterDispute.currentDeadline();
        OffsetDateTime t2SupMissed = supDeadline.plusHours(2);
        UserGeographicScope varanasiScope = new UserGeographicScope(false, "Uttar Pradesh", "Varanasi", null, false);
        int esc1 = escalationService.processMissedDeadlines(t2SupMissed, varanasiScope);
        assertThat(esc1).isGreaterThanOrEqualTo(1);

        // Repeated scheduler run at same timestamp processes deadline only once
        int esc1Repeat = escalationService.processMissedDeadlines(t2SupMissed.plusMinutes(10), varanasiScope);
        assertThat(esc1Repeat).isEqualTo(0);

        EscalationTimelineDto afterSupMiss = escalationService.getTimelineForOfficer(created.referenceId(), varanasiScope);
        assertThat(afterSupMiss.currentEscalationTier()).isEqualTo(EscalationLifecycleService.TIER_SENIOR_OFFICER);
        assertThat(afterSupMiss.escalationLevel()).isEqualTo(2);
        assertThat(afterSupMiss.events()).hasSize(2);
        assertThat(notificationService.getNotificationsForUser("ROLE_RISK_ANALYST", "Varanasi", "Uttar Pradesh", false))
                .anyMatch(n -> n.title().contains(created.referenceId()));

        // 4. Simulated clock advances past Senior Officer deadline -> HUMAN_INTERVENTION_REQUIRED (no 4th tier)
        OffsetDateTime seniorDeadline = afterSupMiss.currentDeadline();
        OffsetDateTime t3SeniorMissed = seniorDeadline.plusHours(2);
        int esc2 = escalationService.processMissedDeadlines(t3SeniorMissed, varanasiScope);
        assertThat(esc2).isGreaterThanOrEqualTo(1);

        // Repeated scheduler run does NOT create a 4th tier
        int esc2Repeat = escalationService.processMissedDeadlines(t3SeniorMissed.plusHours(1), varanasiScope);
        assertThat(esc2Repeat).isEqualTo(0);

        EscalationTimelineDto finalState = escalationService.getTimelineForOfficer(created.referenceId(), varanasiScope);
        assertThat(finalState.currentEscalationTier()).isEqualTo(EscalationLifecycleService.TIER_HUMAN_INTERVENTION);
        assertThat(finalState.status()).isEqualTo("HUMAN_INTERVENTION_REQUIRED");
        assertThat(finalState.humanInterventionRequired()).isTrue();
        assertThat(finalState.escalationLevel()).isEqualTo(3);
        assertThat(finalState.events()).hasSize(3);
        assertThat(finalState.events().get(2).humanReviewStatus()).isEqualTo("HUMAN_INTERVENTION_REQUIRED");

        // 5. Cross-jurisdiction officer denied
        UserGeographicScope gorakhpurScope = new UserGeographicScope(false, "Uttar Pradesh", "Gorakhpur", null, false);
        assertThatThrownBy(() -> escalationService.getTimelineForOfficer(created.referenceId(), gorakhpurScope))
                .isInstanceOf(AccessDeniedException.class);

        // 6. Complete timeline accessible to owning citizen under same referenceId
        EscalationTimelineDto citizenTimeline = escalationService.getTimelineForCitizen(created.referenceId(), ownerToken, null);
        assertThat(citizenTimeline.events()).hasSize(3);
        assertThat(citizenTimeline.referenceId()).isEqualTo(created.referenceId());

        // 7. Simulated clock synthetic demo endpoint
        mockMvc.perform(get("/citizen/requests/escalations/demo/simulated-clock")
                        .header("Authorization", "Bearer mock-jwt-reviewer-varanasi"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dataOrigin").value("SYNTHETIC_DEMO_DATA"))
                .andExpect(jsonPath("$.persistedToProduction").value(false))
                .andExpect(jsonPath("$.finalStatus").value("HUMAN_INTERVENTION_REQUIRED"))
                .andExpect(jsonPath("$.timeline.length()").value(5));
    }
}
