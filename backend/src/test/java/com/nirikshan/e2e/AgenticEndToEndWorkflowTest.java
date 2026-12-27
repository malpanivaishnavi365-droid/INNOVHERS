package com.nirikshan.e2e;

import com.nirikshan.agentic.entity.AgentExecutionLog;
import com.nirikshan.agentic.repository.*;
import com.nirikshan.agentic.service.AgenticGovernanceService;
import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.ProjectPublicVerification;
import com.nirikshan.citizen.repository.*;
import com.nirikshan.citizen.service.PublicProjectService;
import com.nirikshan.entity.FieldInspectionReport;
import com.nirikshan.entity.Project;
import com.nirikshan.inspection.*;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.repository.*;
import com.nirikshan.routing.*;
import com.nirikshan.security.ProjectSecurityService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AgenticEndToEndWorkflowTest {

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
    @Mock private ProjectRepository projectRepository;
    @Mock private FieldInspectionReportRepository inspectionReportRepository;
    @Mock private PublicProjectUpdateRepository updateRepository;
    @Mock private ProjectPublicVerificationRepository publicVerificationRepository;
    @Mock private ProjectPhotoRepository photoRepository;
    @Mock private AssetHandoverInformationRepository handoverRepository;

    @Test
    @DisplayName("Full E2E: Voice confirmation -> WATER routing -> Inspector submission -> Reviewer approval -> Public-safe Citizen Portal")
    void testCompleteCitizenToInspectorToReviewerToPublicFlow() {
        AuditService auditService = new AuditService();
        NotificationService notificationService = new NotificationService();

        DepartmentRoutingService routingService = new DepartmentRoutingService(
                departmentRepository, inspectorProfileRepository, caseAssignmentRepository,
                assignmentHistoryRepository, notificationService, auditService
        );
        AgenticGovernanceService governanceService = new AgenticGovernanceService(
                executionLogRepository, policyRepository, slaRepository, disputeRepository,
                requestRepository, observationRepository, historyRepository,
                notificationService, auditService, routingService
        );
        FieldInspectionService inspectionService = new FieldInspectionService(
                auditService, notificationService, projectRepository, inspectionReportRepository,
                updateRepository, caseAssignmentRepository, assignmentHistoryRepository, inspectorProfileRepository
        );
        ReviewerInspectionService reviewerService = new ReviewerInspectionService(
                updateRepository, inspectionReportRepository, projectRepository,
                publicVerificationRepository, auditService, notificationService
        );
        PublicProjectService publicProjectService = new PublicProjectService(
                projectRepository, photoRepository, inspectionReportRepository,
                publicVerificationRepository, handoverRepository
        );

        // 1. Setup WATER department & Varanasi Pindra inspector
        Department waterDept = new Department();
        waterDept.setId(UUID.randomUUID());
        waterDept.setCode("WATER");
        waterDept.setName("Water");

        InspectorProfile waterInspector = new InspectorProfile();
        waterInspector.setId(UUID.randomUUID());
        waterInspector.setActorRef("usr-inspector-water-vns");
        waterInspector.setSpecialization("WATER");
        waterInspector.setDistrict("Sambhajinagar");
        waterInspector.setState("Maharashtra");
        waterInspector.setBlockTehsil("Gangapur");
        waterInspector.setAvailable(true);
        waterInspector.setActiveWorkload(0);
        waterInspector.setMaxWorkload(10);

        when(executionLogRepository.findFirstByTraceIdAndAgentName("trace-e2e-1", "VoiceToActionOrchestrator"))
                .thenReturn(Optional.empty());
        when(requestRepository.save(any())).thenAnswer(inv -> {
            CitizenDevelopmentRequest r = inv.getArgument(0);
            if (r.getId() == null) r.setId(UUID.randomUUID());
            return r;
        });
        when(departmentRepository.findByCodeIgnoreCase("WATER")).thenReturn(Optional.of(waterDept));
        when(inspectorProfileRepository.findBySpecializationIgnoreCaseAndDistrictIgnoreCaseAndAvailableTrue("WATER", "Sambhajinagar"))
                .thenReturn(List.of(waterInspector));
        when(caseAssignmentRepository.save(any())).thenAnswer(inv -> {
            CaseAssignment a = inv.getArgument(0);
            if (a.getId() == null) a.setId(UUID.randomUUID());
            return a;
        });

        // 2. Citizen confirms voice intake -> routes to WATER inspector
        var intakeResult = governanceService.confirmVoiceIntakeAndRoute(new AgenticGovernanceService.ConfirmIntakeDto(
                "trace-e2e-1", true, "Broken handpump in Lasur", "DRINKING_WATER",
                "Drinking water handpump broken near school", "Sambhajinagar", "Maharashtra",
                "Gangapur", "Lasur", "HIGH", "hi", "AUD-E2E-1", "Transcript",
                0.91, false, false, "ROUTINE_ELIGIBLE", "Routine water complaint", null, null, true, null, null
        ));
        assertEquals("WATER", intakeResult.departmentCode());
        assertEquals("ASSIGNED", intakeResult.assignmentStatus());

        // 3. Field Inspector submits site inspection for linked project (stays PENDING_REVIEW, not public)
        UUID projectId = UUID.randomUUID();
        Project project = new Project();
        project.setId(projectId);
        project.setWorkCode("MPLADS-2024-VNS-004");
        project.setTitle("Baragaon Solar Tube Well");
        project.setWorkCategory("DRINKING_WATER");
        project.setDistrict("Varanasi");
        project.setState("Uttar Pradesh");
        project.setSanctionedAmount(BigDecimal.valueOf(1000000));
        project.setCumulativeExpenditure(BigDecimal.ZERO);
        project.setReportedPhysicalProgressPct(BigDecimal.ZERO);
        project.setStatus("SANCTIONED");

        when(projectRepository.findById(projectId)).thenReturn(Optional.of(project));
        List<PublicProjectUpdate> savedUpdates = new ArrayList<>();
        when(updateRepository.save(any())).thenAnswer(inv -> {
            PublicProjectUpdate u = inv.getArgument(0);
            if (u.getId() == null) u.setId(UUID.randomUUID());
            savedUpdates.add(u);
            return u;
        });

        var inspRes = inspectionService.processInspectionSubmission(
                new FieldInspectionSubmissionDto(projectId, "FINISHING", 90.0, "Pump installed", "MB-44",
                        25.4851, 82.8122, 3.0, Instant.now(), "draft-e2e-1"),
                "usr-inspector-water-vns", "Varanasi", "Uttar Pradesh", "corr-e2e-1"
        );
        assertEquals("SYNCHRONIZED", inspRes.status());
        PublicProjectUpdate pendingUpdate = savedUpdates.get(0);
        assertFalse(pendingUpdate.getPublishedToPublic());

        // Prior to reviewer approval, PublicProjectService does NOT report FIELD_VERIFIED
        when(publicVerificationRepository.findByProjectId(projectId)).thenReturn(Optional.empty());
        when(inspectionReportRepository.findByProjectIdOrderByInspectionDateDesc(projectId)).thenReturn(List.of());
        assertNotEquals("FIELD_VERIFIED", publicProjectService.getPublicProject(projectId).publicVerification().verificationLabel());

        // 4. District Reviewer approves -> publishedToPublic = true & PublicProjectVerification upserted
        when(updateRepository.findById(pendingUpdate.getId())).thenReturn(Optional.of(pendingUpdate));
        List<ProjectPublicVerification> savedVer = new ArrayList<>();
        when(publicVerificationRepository.save(any())).thenAnswer(inv -> {
            ProjectPublicVerification v = inv.getArgument(0);
            savedVer.add(v);
            return v;
        });

        var reviewerScope = new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_DISTRICT_REVIEWER", true);
        var approved = reviewerService.decideInspection(
                pendingUpdate.getId(), reviewerScope, "usr-reviewer-varanasi",
                new ReviewerInspectionService.InspectionDecisionInput("APPROVE", "Solar pump verified operational at 90%.", "EV-E2E", "Internal OK")
        );
        assertTrue(approved.publishedToPublic());
        assertEquals(1, savedVer.size());

        when(publicVerificationRepository.findByProjectId(projectId)).thenReturn(Optional.of(savedVer.get(0)));
        var publicView = publicProjectService.getPublicProject(projectId);
        assertEquals("FIELD_VERIFIED", publicView.publicVerification().verificationLabel());
        assertEquals("Solar pump verified operational at 90%.", publicView.publicVerification().publicSummary());
    }
}
