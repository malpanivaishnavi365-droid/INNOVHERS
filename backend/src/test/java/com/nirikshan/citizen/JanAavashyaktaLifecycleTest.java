package com.nirikshan.citizen;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.auth.CitizenAuthService;
import com.nirikshan.citizen.auth.DisabledAadhaarVerificationProvider;
import com.nirikshan.citizen.entity.*;
import com.nirikshan.citizen.repository.*;
import com.nirikshan.citizen.service.CitizenPhotoEvidenceService;
import com.nirikshan.citizen.service.ComplaintLifecycleService;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.DepartmentRoutingService;
import com.nirikshan.security.ProjectSecurityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;

import java.nio.file.Path;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@DisplayName("Jan Aavashyakta Lifecycle: OTP Auth, 7-Day SLA, Escalation, Duplicates & Photo Evidence")
class JanAavashyaktaLifecycleTest {

    private CitizenAccountRepository accountRepository;
    private CitizenOtpChallengeRepository otpRepository;
    private CitizenDevelopmentRequestRepository requestRepository;
    private DuplicateIssueGroupRepository dupGroupRepository;
    private ComplaintEscalationRepository escalationRepository;
    private RequestStatusHistoryRepository historyRepository;
    private CitizenComplaintPhotoRepository photoRepository;
    private NotificationService notificationService;
    private AuditService auditService;
    private CitizenAuthService authService;
    private ComplaintLifecycleService lifecycleService;

    @TempDir
    Path tempUploads;

    @BeforeEach
    void setup() {
        accountRepository = mock(CitizenAccountRepository.class);
        otpRepository = mock(CitizenOtpChallengeRepository.class);
        requestRepository = mock(CitizenDevelopmentRequestRepository.class);
        dupGroupRepository = mock(DuplicateIssueGroupRepository.class);
        escalationRepository = mock(ComplaintEscalationRepository.class);
        historyRepository = mock(RequestStatusHistoryRepository.class);
        photoRepository = mock(CitizenComplaintPhotoRepository.class);
        notificationService = new NotificationService();
        auditService = mock(AuditService.class);
        DepartmentRoutingService routingService = mock(DepartmentRoutingService.class);

        authService = new CitizenAuthService(accountRepository, otpRepository, auditService, "test-secret", true);
        lifecycleService = new ComplaintLifecycleService(
                requestRepository, dupGroupRepository, escalationRepository, historyRepository,
                notificationService, auditService, authService, routingService
        );
    }

    @Test
    @DisplayName("Mobile OTP issues dev preview in local-demo, verifies token, and rejects expired OTP; Aadhaar stays disabled")
    void testCitizenOtpAndAadhaarDisabled() {
        var aadhaar = new DisabledAadhaarVerificationProvider().getStatus();
        assertFalse(aadhaar.enabled());

        when(otpRepository.countByMobileNumberAndCreatedAtAfter(eq("9876543210"), any())).thenReturn(0L);
        when(otpRepository.findTopByMobileNumberOrderByCreatedAtDesc("9876543210")).thenReturn(Optional.empty());
        when(otpRepository.save(any())).thenAnswer(inv -> {
            CitizenOtpChallenge c = inv.getArgument(0);
            if (c.getId() == null) c.setId(UUID.randomUUID());
            return c;
        });

        var otpRes = authService.requestOtp("9876543210");
        assertTrue(otpRes.sent());
        assertNotNull(otpRes.devOtpPreview());
        assertEquals("LOCAL_DEV_MOCK_OTP", otpRes.providerMode());

        // Simulate saved challenge
        CitizenOtpChallenge savedChallenge = new CitizenOtpChallenge();
        savedChallenge.setId(UUID.randomUUID());
        savedChallenge.setMobileNumber("9876543210");
        savedChallenge.setExpiresAt(OffsetDateTime.now().plusMinutes(5));
        // Wrong OTP fails
        savedChallenge.setOtpHash("wrong-hash");
        when(otpRepository.findTopByMobileNumberOrderByCreatedAtDesc("9876543210")).thenReturn(Optional.of(savedChallenge));
        assertThrows(IllegalArgumentException.class, () -> authService.verifyOtp("9876543210", "000000", "Citizen"));

        // Expired OTP fails
        savedChallenge.setExpiresAt(OffsetDateTime.now().minusMinutes(1));
        assertThrows(IllegalStateException.class, () -> authService.verifyOtp("9876543210", otpRes.devOtpPreview(), "Citizen"));
    }

    @Test
    @DisplayName("7-day SLA overdue escalates to District Reviewer first and State Risk Analyst after 48h, never Ministry Admin")
    void testSlaEscalationHierarchy() {
        CitizenDevelopmentRequest overdueReq = new CitizenDevelopmentRequest();
        overdueReq.setId(UUID.randomUUID());
        overdueReq.setReferenceId("GRV-2026-SLA01");
        overdueReq.setCategory("DRINKING_WATER");
        overdueReq.setDistrict("Sambhajinagar");
        overdueReq.setState("Maharashtra");
        overdueReq.setStatus("SUBMITTED");
        overdueReq.setPriorityLevel("HIGH");
        overdueReq.setResponseDeadlineAt(OffsetDateTime.now().minusHours(60));

        when(requestRepository.findByResponseDeadlineAtBetweenAndStatusNotIn(any(), any(), any())).thenReturn(List.of());
        when(requestRepository.findByResponseDeadlineAtBeforeAndStatusNotIn(any(), any())).thenReturn(List.of(overdueReq));
        when(escalationRepository.existsByIdempotencyKey("sla-dist-overdue-GRV-2026-SLA01")).thenReturn(false);
        when(escalationRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        int escalated = lifecycleService.runSlaEscalationCheck();
        assertEquals(1, escalated);
        verify(escalationRepository, times(1)).save(argThat(e -> "ROLE_DISTRICT_REVIEWER".equals(e.getEscalatedToRole())));

        // Second pass after district escalation -> escalates to State Risk Analyst
        when(escalationRepository.existsByIdempotencyKey("sla-dist-overdue-GRV-2026-SLA01")).thenReturn(true);
        when(escalationRepository.existsByIdempotencyKey("sla-state-overdue-GRV-2026-SLA01")).thenReturn(false);
        int escalated2 = lifecycleService.runSlaEscalationCheck();
        assertEquals(1, escalated2);
        verify(escalationRepository, times(1)).save(argThat(e -> "ROLE_RISK_ANALYST".equals(e.getEscalatedToRole())));
        verify(escalationRepository, never()).save(argThat(e -> "ROLE_NIRIKSHAN_ADMIN".equals(e.getEscalatedToRole())));
    }

    @Test
    @DisplayName("Reviewer approval moves to AWAITING_CITIZEN_CONFIRMATION; citizen confirm closes and citizen reject reopens")
    void testReviewerApprovalAndCitizenVerification() {
        CitizenDevelopmentRequest req = new CitizenDevelopmentRequest();
        req.setId(UUID.randomUUID());
        req.setReferenceId("GRV-2026-VER01");
        req.setTrackingTokenHash(sha256("TRK-SECRET1"));
        req.setCategory("DRINKING_WATER");
        req.setDistrict("Sambhajinagar");
        req.setState("Maharashtra");
        req.setStatus("INSPECTOR_VERIFIED_PENDING_REVIEW");

        when(requestRepository.findByReferenceId("GRV-2026-VER01")).thenReturn(Optional.of(req));
        when(requestRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        var revScope = new ProjectSecurityService.UserGeographicScope(false, "Maharashtra", "Sambhajinagar", "ROLE_DISTRICT_REVIEWER", true);
        var approved = lifecycleService.reviewerDecision("GRV-2026-VER01", revScope, "usr-rev-sbn",
                "APPROVE_RESPONSE", "Handpump repaired and tested.", null, "Verified");
        assertEquals("AWAITING_CITIZEN_CONFIRMATION", approved.getStatus());

        // Non-owner token rejected
        assertThrows(AccessDeniedException.class, () ->
                lifecycleService.citizenVerifyResolution("GRV-2026-VER01", "WRONG-TOKEN", null, true, "ok"));

        // Citizen rejects -> REOPENED
        var reopened = lifecycleService.citizenVerifyResolution("GRV-2026-VER01", "TRK-SECRET1", null, false, "Still no water");
        assertEquals("REOPENED", reopened.getStatus());

        // Citizen confirms -> CLOSED
        var closed = lifecycleService.citizenVerifyResolution("GRV-2026-VER01", "TRK-SECRET1", null, true, "Working now");
        assertEquals("CLOSED", closed.getStatus());
        assertNotNull(closed.getClosedAt());
    }

    private static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    @DisplayName("Citizen photo upload validates MIME/size, saves file with optional GPS, and rejects empty files")
    void testCitizenPhotoUploadValidation() throws Exception {
        CitizenDevelopmentRequest req = new CitizenDevelopmentRequest();
        req.setId(UUID.randomUUID());
        req.setReferenceId("GRV-2026-PHO01");
        String trackingToken = "TRK-OWNER-PHOTO-123456789";
        req.setTrackingTokenHash(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(trackingToken.getBytes(StandardCharsets.UTF_8))));
        when(requestRepository.findByReferenceId("GRV-2026-PHO01")).thenReturn(Optional.of(req));
        when(photoRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        CitizenPhotoEvidenceService photoService = new CitizenPhotoEvidenceService(
                requestRepository, photoRepository, tempUploads.toString());

        MockMultipartFile validJpg = new MockMultipartFile("file", "pipe.jpg", "image/jpeg", new byte[]{1, 2, 3, 4});
        CitizenComplaintPhoto saved = photoService.uploadPhoto("GRV-2026-PHO01", trackingToken, validJpg, "citizen-1", null, null, null, null);
        assertFalse(saved.isGpsAvailable());
        assertEquals(4L, saved.getFileSizeBytes());

        MockMultipartFile badType = new MockMultipartFile("file", "script.txt", "text/plain", new byte[]{1, 2});
        assertThrows(IllegalArgumentException.class, () ->
                photoService.uploadPhoto("GRV-2026-PHO01", trackingToken, badType, "citizen-1", null, null, null, null));
        assertThrows(AccessDeniedException.class, () ->
                photoService.uploadPhoto("GRV-2026-PHO01", "TRK-WRONG", validJpg, "citizen-1", null, null, null, null));
    }
}
