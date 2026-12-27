package com.nirikshan.agentic;

import com.nirikshan.agentic.entity.CitizenDisputeRecord;
import com.nirikshan.agentic.entity.PolicyEvaluationRecord;
import com.nirikshan.agentic.entity.SlaPredictionRecord;
import com.nirikshan.agentic.repository.*;
import com.nirikshan.agentic.service.AgenticGovernanceService;
import com.nirikshan.agentic.service.AgenticGovernanceService.*;
import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.CitizenObservation;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.CitizenObservationRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.entity.Project;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.security.ProjectSecurityService;
import com.nirikshan.routing.Department;
import com.nirikshan.routing.GrievanceCategoryRegistry;
import com.nirikshan.routing.GrievanceCategoryRegistryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Optional;
import java.util.UUID;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AgenticGovernanceTest {

    @Mock private AgentExecutionLogRepository executionLogRepository;
    @Mock private PolicyEvaluationRecordRepository policyRepository;
    @Mock private SlaPredictionRecordRepository slaRepository;
    @Mock private CitizenDisputeRecordRepository disputeRepository;
    @Mock private CitizenDevelopmentRequestRepository requestRepository;
    @Mock private CitizenObservationRepository observationRepository;
    @Mock private RequestStatusHistoryRepository historyRepository;
    @Mock private NotificationService notificationService;
    @Mock private AuditService auditService;
    @Mock private ProjectRepository projectRepository;
    @Mock private GrievanceCategoryRegistryRepository categoryRegistryRepository;

    private AgenticGovernanceService service;

    @BeforeEach
    void setUp() {
        service = new AgenticGovernanceService(
                executionLogRepository, policyRepository, slaRepository, disputeRepository,
                requestRepository, observationRepository, historyRepository,
                notificationService, auditService
        );
    }

    @Test
    void citizenDisputeReopensCaseAndNotifiesReviewer() throws Exception {
        UUID reqId = UUID.randomUUID();
        CitizenDevelopmentRequest req = new CitizenDevelopmentRequest();
        req.setId(reqId);
        req.setReferenceId("JA-2026-DISP0001");
        req.setStatus("CLOSED");
        String trackingToken = "TRK-TEST-OWNER-TOKEN-123456";
        req.setTrackingTokenHash(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(trackingToken.getBytes(StandardCharsets.UTF_8))));
        req.setDistrict("Varanasi");
        req.setState("Uttar Pradesh");

        when(requestRepository.findByReferenceId("JA-2026-DISP0001")).thenReturn(Optional.of(req));
        when(disputeRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        CitizenDisputeRecord dispute = service.submitDisputeAndReopen(
                new DisputeCreateDto("REQUEST", "JA-2026-DISP0001", "Work was marked closed without site visit.", trackingToken)
        );

        assertEquals("OPEN_REOPENED", dispute.getStatus());
        assertEquals("UNDER_VERIFICATION", req.getStatus());
        verify(notificationService).sendNotification(eq("DISTRICT_REVIEWER"), eq("Varanasi"), eq("Uttar Pradesh"), any(), any(), eq("DISPUTE_REOPENED"), eq("HIGH"), any());
        verify(auditService).recordEvent(any(), any(), eq("Varanasi"), eq("Uttar Pradesh"), eq("CITIZEN_DISPUTE_REOPEN"), any(), any(), any(), any(), any());
    }

    @Test
    void observationDisputeRequiresStoredOwnershipProof() {
        CitizenObservation observation = new CitizenObservation();
        observation.setReferenceId("OBS-2026-TEST000001");
        observation.setStatus("CLOSED");
        when(observationRepository.findByReferenceId(observation.getReferenceId()))
                .thenReturn(Optional.of(observation));

        assertThrows(AccessDeniedException.class, () -> service.submitDisputeAndReopen(
                new DisputeCreateDto("OBSERVATION", observation.getReferenceId(),
                        "The result does not match the site condition.", "TRK-OBS-OWNER-TOKEN-00001")));
        verify(disputeRepository, never()).save(any());
    }

    @Test
    void observationDisputeWithOwnershipTokenReopensToReviewerQueue() throws Exception {
        String token = "TRK-OBS-OWNER-TOKEN-00001";
        CitizenObservation observation = new CitizenObservation();
        observation.setReferenceId("OBS-2026-TEST000002");
        observation.setProjectId(UUID.randomUUID());
        observation.setStatus("CLOSED");
        observation.setTrackingTokenHash(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(token.getBytes(StandardCharsets.UTF_8))));
        Project project = new Project();
        project.setDistrict("Varanasi");
        project.setState("Uttar Pradesh");
        ReflectionTestUtils.setField(service, "projectRepository", projectRepository);
        when(observationRepository.findByReferenceId(observation.getReferenceId())).thenReturn(Optional.of(observation));
        when(projectRepository.findById(observation.getProjectId())).thenReturn(Optional.of(project));
        when(observationRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(disputeRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        CitizenDisputeRecord dispute = service.submitDisputeAndReopen(new DisputeCreateDto(
                "OBSERVATION", observation.getReferenceId(), "The observation still applies at the project site.", token));

        assertEquals("OPEN_REOPENED", dispute.getStatus());
        assertEquals("ROUTED_TO_REVIEWER", observation.getStatus());
        assertEquals("PENDING_MODERATION", observation.getModerationStatus());
        verify(notificationService).sendNotification(eq("DISTRICT_REVIEWER"), eq("Varanasi"),
                eq("Uttar Pradesh"), any(), any(), eq("DISPUTE_REOPENED"), eq("HIGH"), any());
    }

    @Test
    void sensitivePolicyForcesMandatoryHumanReview() {
        when(policyRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        ProjectSecurityService.UserGeographicScope scope =
                new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_DISTRICT_REVIEWER", true);

        PolicyEvaluationRecord rec = service.evaluateAndPersistPolicy(scope, "reviewer-vns",
                new PolicyCheckInput("REQUEST", UUID.randomUUID(), "ROADS", "Bribe demanded by contractor", 0.96, 0.90));

        assertTrue(rec.isSensitiveCase());
        assertTrue(rec.isHumanReviewRequired());
        assertEquals("MANDATORY_HUMAN_REVIEW", rec.getOutcome());
    }

    @Test
    void highSlaRiskTriggersEscalationNotification() {
        when(slaRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        ProjectSecurityService.UserGeographicScope scope =
                new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_DISTRICT_REVIEWER", true);

        SlaPredictionRecord sla = service.evaluateAndPersistSla(scope,
                new SlaCheckInput("REQUEST", UUID.randomUUID(), "JA-2026-SLA1", "Varanasi", "Uttar Pradesh", 160, 168, 10, 12));

        assertEquals("HIGH", sla.getDelayRisk());
        verify(notificationService).sendNotification(eq("DISTRICT_REVIEWER"), eq("Varanasi"), eq("Uttar Pradesh"), any(), any(), eq("SLA_WARNING"), eq("HIGH"), any());
    }

    @Test
    void unauthorizedCallerCannotListDisputes() {
        ProjectSecurityService.UserGeographicScope unauthorized =
                new ProjectSecurityService.UserGeographicScope(false, null, null, "ROLE_FIELD_INSPECTOR", false);

        assertThrows(AccessDeniedException.class, () -> service.listDisputesForReviewer(unauthorized));
    }

    @Test
    void exactSensitiveRegistryRowSetsSyntheticDepartmentSlaAndHumanReview() {
        Department department = new Department();
        department.setCode("D017");
        department.setName("District Women Support Cell");
        department.setActive(true);
        GrievanceCategoryRegistry rule = new GrievanceCategoryRegistry();
        rule.setCategoryId("C017");
        rule.setCategoryName("Women and Child Welfare");
        rule.setSubcategory("Women safety / harassment concern");
        rule.setDepartment(department);
        rule.setSlaDays(1);
        rule.setSensitive(true);
        rule.setIdentityHiding(true);
        rule.setDefaultPriority("CRITICAL");
        when(categoryRegistryRepository.findByCategoryIdAndActiveTrue("C017")).thenReturn(Optional.of(rule));
        when(executionLogRepository.findFirstByTraceIdAndAgentName(any(), any())).thenReturn(Optional.empty());
        when(requestRepository.save(any())).thenAnswer(inv -> {
            CitizenDevelopmentRequest request = inv.getArgument(0);
            if (request.getId() == null) request.setId(UUID.randomUUID());
            return request;
        });
        when(policyRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(executionLogRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        AgenticGovernanceService registryService = new AgenticGovernanceService(
                executionLogRepository, policyRepository, slaRepository, disputeRepository,
                requestRepository, observationRepository, historyRepository,
                notificationService, auditService, null, categoryRegistryRepository);
        ConfirmIntakeResult result = registryService.confirmVoiceIntakeAndRoute(new ConfirmIntakeDto(
                "trace-registry-017", true, "Women safety concern", "Women and Child Welfare",
                "Women safety concern", "Pune", "Maharashtra", "Haveli", "Wagholi",
                "HIGH", "mr", null, null, 0.93, true, false,
                "ROUTINE_ELIGIBLE", "Client policy fields must not authorize the case.", null, null, true,
                "C017", "Women safety / harassment concern"));

        assertEquals("D017", result.departmentCode());
        assertTrue(result.humanReviewRequired());
        verify(requestRepository).save(argThat(request ->
                "C017".equals(request.getCategoryId())
                        && "D017".equals(request.getAssignedDepartmentCode())
                        && request.isConfidential()
                        && request.getResponseDeadlineAt().isAfter(request.getCreatedAt())
                        && request.getResponseDeadlineAt().isBefore(request.getCreatedAt().plusDays(2))));
    }
}
