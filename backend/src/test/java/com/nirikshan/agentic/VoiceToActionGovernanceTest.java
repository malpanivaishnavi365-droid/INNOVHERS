package com.nirikshan.agentic;

import com.nirikshan.agentic.entity.AgentExecutionLog;
import com.nirikshan.agentic.repository.*;
import com.nirikshan.agentic.service.AgenticGovernanceService;
import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.CitizenObservationRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class VoiceToActionGovernanceTest {

    @Mock private AgentExecutionLogRepository executionLogRepository;
    @Mock private PolicyEvaluationRecordRepository policyRepository;
    @Mock private SlaPredictionRecordRepository slaRepository;
    @Mock private CitizenDisputeRecordRepository disputeRepository;
    @Mock private CitizenDevelopmentRequestRepository requestRepository;
    @Mock private CitizenObservationRepository observationRepository;
    @Mock private RequestStatusHistoryRepository historyRepository;
    @Mock private DepartmentRepository departmentRepository;
    @Mock private InspectorProfileRepository inspectorProfileRepository;
    @Mock private CaseAssignmentRepository caseAssignmentRepository;
    @Mock private CaseAssignmentHistoryRepository assignmentHistoryRepository;

    private NotificationService notificationService;
    private AuditService auditService;
    private AgenticGovernanceService governanceService;

    @BeforeEach
    void setUp() {
        notificationService = new NotificationService();
        auditService = new AuditService();
        DepartmentRoutingService routingService = new DepartmentRoutingService(
                departmentRepository,
                inspectorProfileRepository,
                caseAssignmentRepository,
                assignmentHistoryRepository,
                notificationService,
                auditService
        );
        governanceService = new AgenticGovernanceService(
                executionLogRepository,
                policyRepository,
                slaRepository,
                disputeRepository,
                requestRepository,
                observationRepository,
                historyRepository,
                notificationService,
                auditService,
                routingService
        );
    }

    @Test
    @DisplayName("Citizen confirmation is mandatory before routing")
    void testRequiresCitizenConfirmation() {
        var dto = new AgenticGovernanceService.ConfirmIntakeDto(
                "trace-unconfirmed", false, "Water issue", "DRINKING_WATER",
                "Handpump broken", "Varanasi", "Uttar Pradesh", "Pindra", "Baragaon",
                "HIGH", "hi", "AUD-1", "Transcript", 0.9, false, false,
                "ROUTINE_ELIGIBLE", "Routine", null, null, true
        );
        assertThrows(IllegalArgumentException.class, () -> governanceService.confirmVoiceIntakeAndRoute(dto));
    }

    @Test
    @DisplayName("Confirmed sensitive voice intake routes to WATER, forces HUMAN_REVIEW_REQUIRED, and is idempotent on retry")
    void testConfirmVoiceIntakeRoutesAndIsIdempotent() {
        Department waterDept = new Department();
        waterDept.setId(UUID.randomUUID());
        waterDept.setCode("WATER");
        waterDept.setName("Water");

        when(executionLogRepository.findFirstByTraceIdAndAgentName("trace-voice-01", "VoiceToActionOrchestrator"))
                .thenReturn(Optional.empty());
        when(requestRepository.save(any())).thenAnswer(inv -> {
            CitizenDevelopmentRequest r = inv.getArgument(0);
            if (r.getId() == null) r.setId(UUID.randomUUID());
            return r;
        });
        when(departmentRepository.findByCodeIgnoreCase("WATER")).thenReturn(Optional.of(waterDept));
        when(inspectorProfileRepository.findBySpecializationIgnoreCaseAndDistrictIgnoreCaseAndAvailableTrue("WATER", "Varanasi"))
                .thenReturn(List.of());
        when(caseAssignmentRepository.save(any())).thenAnswer(inv -> {
            CaseAssignment a = inv.getArgument(0);
            if (a.getId() == null) a.setId(UUID.randomUUID());
            return a;
        });

        var dto = new AgenticGovernanceService.ConfirmIntakeDto(
                "trace-voice-01", true, "Bribe demanded for water connection", "DRINKING_WATER",
                "Bribe demanded near Baragaon", "Varanasi", "Uttar Pradesh", "Pindra", "Baragaon",
                "HIGH", "mr", "AUD-MR-01", "पाण्यासाठी लाच मागितली", 0.88, true, true,
                "MANDATORY_HUMAN_REVIEW", "Sensitive keyword detected", null, null, true
        );

        var res = governanceService.confirmVoiceIntakeAndRoute(dto);
        assertEquals("HUMAN_REVIEW_REQUIRED", res.status());
        assertEquals("WATER", res.departmentCode());
        assertEquals("UNASSIGNED_ESCALATION", res.assignmentStatus());
        assertTrue(res.humanReviewRequired());
        assertFalse(res.duplicateSubmission());
        verify(executionLogRepository, times(1)).save(any(AgentExecutionLog.class));

        AgentExecutionLog existing = new AgentExecutionLog();
        existing.setTargetEntityId(res.grievanceReference());
        when(executionLogRepository.findFirstByTraceIdAndAgentName("trace-voice-01", "VoiceToActionOrchestrator"))
                .thenReturn(Optional.of(existing));

        var retryRes = governanceService.confirmVoiceIntakeAndRoute(dto);
        assertTrue(retryRes.duplicateSubmission());
        assertEquals("ALREADY_SUBMITTED", retryRes.status());
        verify(requestRepository, times(1)).save(any());
    }
}
