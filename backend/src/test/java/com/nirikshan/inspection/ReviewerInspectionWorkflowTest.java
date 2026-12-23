package com.nirikshan.inspection;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.ProjectPublicVerification;
import com.nirikshan.citizen.repository.ProjectPublicVerificationRepository;
import com.nirikshan.entity.FieldInspectionReport;
import com.nirikshan.entity.Project;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.repository.FieldInspectionReportRepository;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.security.ProjectSecurityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ReviewerInspectionWorkflowTest {

    @Mock private ProjectRepository projectRepository;
    @Mock private FieldInspectionReportRepository inspectionReportRepository;
    @Mock private PublicProjectUpdateRepository updateRepository;
    @Mock private ProjectPublicVerificationRepository publicVerificationRepository;

    private FieldInspectionService inspectionService;
    private ReviewerInspectionService reviewerService;

    @BeforeEach
    void setUp() {
        AuditService auditService = new AuditService();
        NotificationService notificationService = new NotificationService();
        inspectionService = new FieldInspectionService(
                auditService, notificationService, projectRepository,
                inspectionReportRepository, updateRepository, null, null, null
        );
        reviewerService = new ReviewerInspectionService(
                updateRepository, inspectionReportRepository, projectRepository,
                publicVerificationRepository, auditService, notificationService
        );
    }

    @Test
    @DisplayName("Inspector submission persists FieldInspectionReport and PENDING_REVIEW update without publishing to public")
    void testInspectorSubmissionPersistsPendingReviewOnly() {
        UUID projectId = UUID.randomUUID();
        Project project = new Project();
        project.setId(projectId);
        project.setWorkCode("MPLADS-2024-VNS-001");
        project.setDistrict("Varanasi");
        project.setState("Uttar Pradesh");

        when(projectRepository.findById(projectId)).thenReturn(Optional.of(project));

        FieldInspectionSubmissionDto dto = new FieldInspectionSubmissionDto(
                projectId, "SUPERSTRUCTURE", 75.0, "Brickwork verified", "MB-112",
                25.4851, 82.8122, 4.0, Instant.now(), "draft-123"
        );

        FieldInspectionService.SubmissionResult result = inspectionService.processInspectionSubmission(
                dto, "usr-inspector-varanasi", "Varanasi", "Uttar Pradesh", "corr-1"
        );

        assertEquals("SYNCHRONIZED", result.status());
        verify(inspectionReportRepository, times(1)).save(any(FieldInspectionReport.class));

        ArgumentCaptor<PublicProjectUpdate> updateCaptor = ArgumentCaptor.forClass(PublicProjectUpdate.class);
        verify(updateRepository, times(1)).save(updateCaptor.capture());
        assertEquals("PENDING_REVIEW", updateCaptor.getValue().getReviewStatus());
        assertFalse(updateCaptor.getValue().getPublishedToPublic());
        verifyNoInteractions(publicVerificationRepository);
    }

    @Test
    @DisplayName("District Reviewer APPROVE publishes public-safe update; cross-district reviewer is denied")
    void testReviewerApprovePublishesPublicUpdateAndEnforcesDistrict() {
        UUID projectId = UUID.randomUUID();
        UUID updateId = UUID.randomUUID();

        Project project = new Project();
        project.setId(projectId);
        project.setWorkCode("MPLADS-2024-VNS-001");
        project.setDistrict("Varanasi");
        project.setState("Uttar Pradesh");

        FieldInspectionReport report = new FieldInspectionReport();
        report.setId(UUID.randomUUID());
        report.setProject(project);
        report.setDisposition("PENDING_REVIEW");

        PublicProjectUpdate update = new PublicProjectUpdate();
        update.setId(updateId);
        update.setProject(project);
        update.setInspectionReport(report);
        update.setReportedStage("SUPERSTRUCTURE");
        update.setReportedProgressPct(BigDecimal.valueOf(75.0));
        update.setReviewStatus("PENDING_REVIEW");
        update.setPublishedToPublic(false);

        when(updateRepository.findById(updateId)).thenReturn(Optional.of(update));
        when(updateRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(publicVerificationRepository.findByProjectId(projectId)).thenReturn(Optional.empty());

        ProjectSecurityService.UserGeographicScope gorakhpurScope =
                new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Gorakhpur", "ROLE_DISTRICT_REVIEWER", true);

        assertThrows(AccessDeniedException.class, () ->
                reviewerService.decideInspection(updateId, gorakhpurScope, "usr-reviewer-gorakhpur",
                        new ReviewerInspectionService.InspectionDecisionInput("APPROVE", "Ok", null, null))
        );

        ProjectSecurityService.UserGeographicScope varanasiScope =
                new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_DISTRICT_REVIEWER", true);

        ReviewerInspectionService.PendingInspectionDto approved = reviewerService.decideInspection(
                updateId, varanasiScope, "usr-reviewer-varanasi",
                new ReviewerInspectionService.InspectionDecisionInput("APPROVE", "Public verified at 75%", "EV-01", "Private check OK")
        );

        assertEquals("APPROVED", approved.reviewStatus());
        assertTrue(approved.publishedToPublic());
        assertEquals("APPROVED", report.getDisposition());
        verify(publicVerificationRepository, times(1)).save(any(ProjectPublicVerification.class));
    }
}
