package com.nirikshan.citizen;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.auth.CitizenAuthService;
import com.nirikshan.citizen.entity.CitizenAccount;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.CitizenFollowupRequest;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.CitizenFollowupRequestRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.citizen.service.SilentCitizenFollowupService;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.security.ProjectSecurityService;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.time.OffsetDateTime;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class SilentCitizenFollowupServiceTest {

    @Test
    void silentCitizenReminderDedupEscalationNeverClosesAndAnonymousCitizenNotified() {
        CitizenDevelopmentRequestRepository reqRepo = mock(CitizenDevelopmentRequestRepository.class);
        CitizenFollowupRequestRepository fRepo = mock(CitizenFollowupRequestRepository.class);
        RequestStatusHistoryRepository histRepo = mock(RequestStatusHistoryRepository.class);
        NotificationService notif = mock(NotificationService.class);
        AuditService audit = mock(AuditService.class);
        CitizenAuthService auth = mock(CitizenAuthService.class);

        Map<UUID, CitizenDevelopmentRequest> reqs = new HashMap<>();
        Map<UUID, CitizenFollowupRequest> followups = new HashMap<>();

        CitizenDevelopmentRequest urgentAnon = new CitizenDevelopmentRequest();
        urgentAnon.setId(UUID.randomUUID());
        urgentAnon.setReferenceId("JA-EXT5-SILENT");
        urgentAnon.setDistrict("Nanded");
        urgentAnon.setState("Maharashtra");
        urgentAnon.setPriorityLevel("CRITICAL");
        urgentAnon.setStatus("SUBMITTED");
        urgentAnon.setTrackingTokenHash("a".repeat(64));
        reqs.put(urgentAnon.getId(), urgentAnon);

        when(reqRepo.findByReferenceId("JA-EXT5-SILENT")).thenReturn(Optional.of(urgentAnon));
        when(reqRepo.findById(urgentAnon.getId())).thenReturn(Optional.of(urgentAnon));
        when(reqRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(fRepo.save(any())).thenAnswer(inv -> {
            CitizenFollowupRequest f = inv.getArgument(0);
            if (f.getId() == null) f.setId(UUID.randomUUID());
            followups.put(f.getId(), f);
            return f;
        });
        when(fRepo.findFirstByRequestIdOrderByCreatedAtDesc(urgentAnon.getId())).thenAnswer(inv ->
                followups.values().stream().findFirst());
        when(fRepo.findByResponseStatusInAndReminderCountAndReminderDueAtBefore(any(), eq(0), any())).thenAnswer(inv -> {
            OffsetDateTime now = inv.getArgument(2);
            return followups.values().stream()
                    .filter(f -> "AWAITING_CITIZEN_RESPONSE".equals(f.getResponseStatus())
                            && f.getReminderCount() == 0
                            && f.getReminderDueAt().isBefore(now))
                    .toList();
        });
        when(fRepo.findByResponseStatusInAndResponseDeadlineAtBefore(any(), any())).thenAnswer(inv -> {
            OffsetDateTime now = inv.getArgument(1);
            return followups.values().stream()
                    .filter(f -> List.of("AWAITING_CITIZEN_RESPONSE", "REMINDER_SENT").contains(f.getResponseStatus())
                            && f.getResponseDeadlineAt().isBefore(now))
                    .toList();
        });

        SilentCitizenFollowupService svc = new SilentCitizenFollowupService(
                reqRepo, fRepo, histRepo, notif, audit, auth
        );

        // 1. Cross-district officer blocked
        var vnsScope = new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_DISTRICT_REVIEWER", false);
        assertThatThrownBy(() -> svc.createFollowupRequest("JA-EXT5-SILENT", vnsScope, "rev-vns", "ROLE_DISTRICT_REVIEWER", "Landmark?", 24, 72))
                .isInstanceOf(AccessDeniedException.class);

        // 2. Authorized officer requests missing landmark -> anonymous citizen IS notified
        var f = svc.createFollowupRequest("JA-EXT5-SILENT", null, "rev-nanded", "ROLE_DISTRICT_REVIEWER", "Please share exact landmark.", 24, 72);
        assertThat(f.responseStatus()).isEqualTo("AWAITING_CITIZEN_RESPONSE");
        assertThat(urgentAnon.getStatus()).isEqualTo("CLARIFICATION_REQUIRED");
        verify(notif).sendNotification(eq("CITIZEN_PUBLIC:JA-EXT5-SILENT"), any(), any(), contains("Additional Information"), any(), eq("CITIZEN_FOLLOWUP_REQUESTED"), any(), any());

        // 3. Reminder due -> exactly 1 reminder sent even across repeated monitor runs
        CitizenFollowupRequest ent = followups.get(f.id());
        ent.setReminderDueAt(OffsetDateTime.now().minusHours(1));
        assertThat(svc.runFollowupMonitor().remindersSent()).isEqualTo(1);
        assertThat(svc.runFollowupMonitor().remindersSent()).isEqualTo(0);
        assertThat(ent.getReminderCount()).isEqualTo(1);

        // 4. Deadline expired without reply -> CITIZEN_RESPONSE_PENDING + human attention (NEVER CLOSED!)
        ent.setResponseDeadlineAt(OffsetDateTime.now().minusMinutes(5));
        var res = svc.runFollowupMonitor();
        assertThat(res.markedSilentPending()).isEqualTo(1);
        assertThat(res.urgentEscalated()).isEqualTo(1);
        assertThat(urgentAnon.getStatus()).isEqualTo("CITIZEN_RESPONSE_PENDING");
        assertThat(urgentAnon.isHumanInterventionFlagged()).isTrue();
        assertThat(urgentAnon.isFollowupAttentionRequired()).isTrue();
        assertThat(urgentAnon.getFollowupAttentionReason()).containsIgnoringCase("Silence is not treated as resolution");

        // 5. Late citizen reply with matching account resumes original grievance
        UUID accId = UUID.randomUUID();
        urgentAnon.setCitizenAccountId(accId);
        CitizenAccount acc = new CitizenAccount();
        acc.setId(accId);
        when(auth.verifySessionToken("tok-owner")).thenReturn(Optional.of(acc));
        var replied = svc.submitCitizenReply("JA-EXT5-SILENT", "tok-owner", null, "Near Bus Stand gate 2");
        assertThat(replied.responseStatus()).isEqualTo("CITIZEN_RESPONDED");
        assertThat(urgentAnon.getStatus()).isEqualTo("UNDER_VERIFICATION");
        assertThat(urgentAnon.isFollowupAttentionRequired()).isFalse();
    }
}
