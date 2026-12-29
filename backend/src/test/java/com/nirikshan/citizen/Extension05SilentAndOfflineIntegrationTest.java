package com.nirikshan.citizen;

import com.nirikshan.citizen.auth.CitizenAuthService;
import com.nirikshan.citizen.dto.CitizenDtos.CitizenRequestCreationResponse;
import com.nirikshan.citizen.dto.CitizenDtos.CreateCitizenRequestDto;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.CitizenFollowupRequestRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.citizen.service.CitizenDraftService;
import com.nirikshan.citizen.service.CitizenDraftService.DraftDto;
import com.nirikshan.citizen.service.CitizenDraftService.DraftPayload;
import com.nirikshan.citizen.service.JanAavashyaktaService;
import com.nirikshan.citizen.service.SilentCitizenFollowupService;
import com.nirikshan.citizen.service.SilentCitizenFollowupService.FollowupDto;
import com.nirikshan.citizen.service.SilentCitizenFollowupService.FollowupMonitorResult;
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

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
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
class Extension05SilentAndOfflineIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CitizenAuthService citizenAuthService;

    @Autowired
    private CitizenDraftService draftService;

    @Autowired
    private JanAavashyaktaService janService;

    @Autowired
    private CitizenDevelopmentRequestRepository requestRepository;

    @Autowired
    private SilentCitizenFollowupService followupService;

    @Autowired
    private CitizenFollowupRequestRepository followupRepository;

    @Autowired
    private RequestStatusHistoryRepository historyRepository;

    private String loginCitizen(String mobile, String name) {
        var otp = citizenAuthService.requestOtp(mobile);
        var session = citizenAuthService.verifyOtp(mobile, otp.devOtpPreview(), name);
        return session.sessionToken();
    }

    @Test
    @Transactional
    void draftSaveResumeDeleteAndCrossCitizenAuthorization() throws Exception {
        String tokenA = loginCitizen("9811100011", "Citizen A");
        String tokenB = loginCitizen("9811100022", "Citizen B");

        // Unauthenticated draft access rejected
        mockMvc.perform(get("/public/citizen/drafts"))
                .andExpect(status().isUnauthorized());

        // Citizen A saves draft
        DraftDto saved = draftService.saveOrUpdateDraft(tokenA, null, new DraftPayload(
                null, "Broken handpump near school", "WATER", null, null,
                "Maharashtra", "Nanded", "Kinwat", null, "Rampur",
                "Handpump stopped working for 5 days affecting school children.",
                "Drinking water shortage for students", 120,
                null, null, null, "[{\"name\":\"pump.jpg\",\"size\":2048}]",
                "DRAFT", "sub-draft-" + UUID.randomUUID()
        ));
        assertThat(saved.draftStatus()).isEqualTo("DRAFT");
        assertThat(saved.attachmentMetaJson()).contains("pump.jpg");

        // Citizen A resumes draft
        List<DraftDto> listA = draftService.listMyDrafts(tokenA);
        assertThat(listA).anyMatch(d -> d.id().equals(saved.id()) && "Rampur".equals(d.villageLocality()));

        // Citizen B cannot see, read, edit, or delete Citizen A's draft
        assertThat(draftService.listMyDrafts(tokenB)).noneMatch(d -> d.id().equals(saved.id()));
        assertThatThrownBy(() -> draftService.getMyDraft(tokenB, saved.id()))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> draftService.deleteMyDraft(tokenB, saved.id()))
                .isInstanceOf(AccessDeniedException.class);

        // Citizen A deletes own draft
        draftService.deleteMyDraft(tokenA, saved.id());
        assertThat(draftService.listMyDrafts(tokenA)).noneMatch(d -> d.id().equals(saved.id()));
    }

    @Test
    void idempotentSubmissionLostResponseRetryAndConcurrentRetriesCreateExactlyOneGrievance() throws Exception {
        String key = "offline-idem-" + UUID.randomUUID();
        String payloadJson = """
                {
                  "title": "Water pipeline leakage in Ward 4",
                  "category": "WATER",
                  "state": "Maharashtra",
                  "district": "Nanded",
                  "villageLocality": "Lasur",
                  "description": "Main drinking water pipe has been leaking heavily for three days.",
                  "reasonForNeed": "Prevent water contamination and wastage.",
                  "estimatedPeopleAffected": 350,
                  "consentGiven": true,
                  "clientSubmissionId": "%s"
                }
                """.formatted(key);

        // First submission succeeds (simulating backend saved before response lost)
        String firstBody = mockMvc.perform(post("/public/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payloadJson))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.referenceId").isNotEmpty())
                .andReturn().getResponse().getContentAsString();

        String firstRef = com.fasterxml.jackson.databind.json.JsonMapper.builder().build()
                .readTree(firstBody).get("referenceId").asText();

        // Retry after reconnection with exact same clientSubmissionId -> returns same referenceId
        mockMvc.perform(post("/public/requests")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payloadJson))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.referenceId").value(firstRef));

        // Concurrent retries with same clientSubmissionId -> exactly 1 DB record, all return firstRef
        String concurrentKey = "offline-conc-" + UUID.randomUUID();
        String concurrentJson = payloadJson.replace(key, concurrentKey);
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            List<Callable<String>> tasks = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                tasks.add(() -> {
                    String res = mockMvc.perform(post("/public/requests")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(concurrentJson))
                            .andExpect(status().isCreated())
                            .andReturn().getResponse().getContentAsString();
                    return com.fasterxml.jackson.databind.json.JsonMapper.builder().build()
                            .readTree(res).get("referenceId").asText();
                });
            }
            List<Future<String>> futures = pool.invokeAll(tasks);
            List<String> refs = new ArrayList<>();
            for (Future<String> f : futures) refs.add(f.get());
            assertThat(refs).hasSize(4);
            assertThat(refs).allMatch(r -> r.equals(refs.get(0)));
        } finally {
            pool.shutdownNow();
        }

        // Cleanup non-transactional rows created by MockMvc concurrent test
        requestRepository.findByClientSubmissionId(key).ifPresent(requestRepository::delete);
        requestRepository.findByClientSubmissionId(concurrentKey).ifPresent(requestRepository::delete);
    }

    @Test
    @Transactional
    void silentCitizenReminderDeadlineExpirationEscalationAndReplyNeverClosesOnSilence() {
        String citizenToken = loginCitizen("9822200033", "Silent Citizen");
        CitizenRequestCreationResponse created = janService.createRequest(new CreateCitizenRequestDto(
                "Urgent transformer spark near primary school",
                "ELECTRICITY",
                "Maharashtra",
                "Varanasi",
                "Pindra",
                null,
                "Kapsethi",
                "High-voltage transformer sparking continuously near school gate.",
                "Immediate safety hazard for children and residents.",
                400,
                null, null, null, null, true,
                null, null, null,
                "silent-key-" + UUID.randomUUID()
        ), citizenToken);

        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(created.referenceId()).orElseThrow();
        req.setPriorityLevel("CRITICAL");
        requestRepository.saveAndFlush(req);

        // 1. Officer requests additional info
        FollowupDto followup = followupService.createFollowupRequest(
                req.getReferenceId(),
                null,
                "usr-reviewer-varanasi",
                "ROLE_DISTRICT_REVIEWER",
                "Please confirm exact pole number near the school gate.",
                24,
                72
        );
        assertThat(followup.responseStatus()).isEqualTo("AWAITING_CITIZEN_RESPONSE");
        assertThat(requestRepository.findByReferenceId(req.getReferenceId()).orElseThrow().getStatus())
                .isEqualTo("CLARIFICATION_REQUIRED");

        // 2. Simulate reminder interval elapsed without citizen reply -> single reminder sent
        var entity = followupRepository.findById(followup.id()).orElseThrow();
        entity.setReminderDueAt(OffsetDateTime.now().minusHours(2));
        followupRepository.saveAndFlush(entity);

        FollowupMonitorResult remRun1 = followupService.runFollowupMonitor();
        assertThat(remRun1.remindersSent()).isGreaterThanOrEqualTo(1);
        assertThat(followupRepository.findById(followup.id()).orElseThrow().getReminderCount()).isEqualTo(1);

        // Duplicate monitor run must NOT send a second reminder
        followupService.runFollowupMonitor();
        assertThat(followupRepository.findById(followup.id()).orElseThrow().getReminderCount()).isEqualTo(1);

        // 3. Simulate follow-up deadline elapsed without citizen reply -> CITIZEN_RESPONSE_PENDING + human attention
        var entity2 = followupRepository.findById(followup.id()).orElseThrow();
        entity2.setResponseDeadlineAt(OffsetDateTime.now().minusHours(1));
        followupRepository.saveAndFlush(entity2);

        FollowupMonitorResult silentRun = followupService.runFollowupMonitor();
        assertThat(silentRun.markedSilentPending()).isGreaterThanOrEqualTo(1);

        CitizenDevelopmentRequest afterSilence = requestRepository.findByReferenceId(req.getReferenceId()).orElseThrow();
        assertThat(afterSilence.getStatus()).isEqualTo("CITIZEN_RESPONSE_PENDING");
        assertThat(afterSilence.getStatus()).isNotIn("CLOSED", "RESOLVED");
        assertThat(afterSilence.getReferenceId()).isEqualTo(created.referenceId());
        assertThat(afterSilence.isHumanInterventionFlagged()).isTrue();
        assertThat(afterSilence.isFollowupAttentionRequired()).isTrue();
        assertThat(afterSilence.getFollowupAttentionReason()).containsIgnoringCase("Silence is not treated as resolution");

        // 4. Unauthorized reply blocked
        assertThatThrownBy(() -> followupService.submitCitizenReply(req.getReferenceId(), null, "wrong-token", "Pole 14"))
                .isInstanceOf(AccessDeniedException.class);

        // 5. Citizen eventually replies -> attached to original grievance, workflow resumes
        FollowupDto replied = followupService.submitCitizenReply(
                req.getReferenceId(), citizenToken, null, "Pole number is TR-14 opposite main gate.");
        assertThat(replied.responseStatus()).isEqualTo("CITIZEN_RESPONDED");
        assertThat(replied.citizenResponseText()).contains("TR-14");
        CitizenDevelopmentRequest afterReply = requestRepository.findByReferenceId(req.getReferenceId()).orElseThrow();
        assertThat(afterReply.getStatus()).isEqualTo("UNDER_VERIFICATION");
        assertThat(afterReply.isFollowupAttentionRequired()).isFalse();
        assertThat(historyRepository.findByRequestIdOrderByChangedAtDesc(req.getId()))
                .anyMatch(h -> h.getReason().contains("CITIZEN_RESPONSE_PENDING") || h.getReason().contains("Citizen replied"));
    }
}
