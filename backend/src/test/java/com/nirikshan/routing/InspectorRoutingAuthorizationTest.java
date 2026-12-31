package com.nirikshan.routing;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.RequestAttachment;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenComplaintPhotoRepository;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.RequestAttachmentRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.citizen.service.ComplaintLifecycleService;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.coordination.DepartmentCoordinationService;
import com.nirikshan.security.ProjectSecurityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class InspectorRoutingAuthorizationTest {

    private DepartmentRoutingService routingService;
    private CaseAssignmentRepository assignmentRepository;
    private InspectorProfileRepository inspectorProfileRepository;
    private ProjectSecurityService projectSecurityService;
    private CitizenDevelopmentRequestRepository requestRepository;
    private RequestStatusHistoryRepository historyRepository;
    private RequestAttachmentRepository attachmentRepository;
    private CitizenComplaintPhotoRepository photoRepository;
    private DepartmentCoordinationService coordinationService;
    private InspectorRoutingController controller;

    private UUID requestId;
    private UUID assignmentId;
    private CitizenDevelopmentRequest request;
    private CaseAssignment assignment;

    @BeforeEach
    void setUp() {
        routingService = mock(DepartmentRoutingService.class);
        assignmentRepository = mock(CaseAssignmentRepository.class);
        inspectorProfileRepository = mock(InspectorProfileRepository.class);
        projectSecurityService = new ProjectSecurityService(null, null, "district", "state", "nationwide_access", "true");
        requestRepository = mock(CitizenDevelopmentRequestRepository.class);
        historyRepository = mock(RequestStatusHistoryRepository.class);
        attachmentRepository = mock(RequestAttachmentRepository.class);
        photoRepository = mock(CitizenComplaintPhotoRepository.class);
        coordinationService = mock(DepartmentCoordinationService.class);

        controller = new InspectorRoutingController(
                routingService, assignmentRepository, inspectorProfileRepository, projectSecurityService);
        ReflectionTestUtils.setField(controller, "requestRepository", requestRepository);
        ReflectionTestUtils.setField(controller, "historyRepository", historyRepository);
        ReflectionTestUtils.setField(controller, "attachmentRepository", attachmentRepository);
        ReflectionTestUtils.setField(controller, "photoRepository", photoRepository);
        ReflectionTestUtils.setField(controller, "departmentCoordinationService", coordinationService);

        requestId = UUID.randomUUID();
        assignmentId = UUID.randomUUID();

        request = new CitizenDevelopmentRequest();
        request.setId(requestId);
        request.setReferenceId("JA-2026-NANDED01");
        request.setTitle("Water pipe leakage");
        request.setCategory("DRINKING_WATER");
        request.setAssignedDepartmentCode("D002");
        request.setState("Maharashtra");
        request.setDistrict("Nanded");
        request.setStatus("FIELD_VERIFICATION_IN_PROGRESS");

        assignment = new CaseAssignment();
        assignment.setId(assignmentId);
        assignment.setTargetType("REQUEST");
        assignment.setTargetId(requestId);
        assignment.setWorkCodeOrRef("JA-2026-NANDED01");
        assignment.setCategory("DRINKING_WATER");
        assignment.setState("Maharashtra");
        assignment.setDistrict("Nanded");
        assignment.setInspectorActorRef("usr-inspector-water-nanded");
        assignment.setStatus(DepartmentRoutingService.STATUS_ASSIGNED);

        when(assignmentRepository.findById(assignmentId)).thenReturn(Optional.of(assignment));
        when(assignmentRepository.save(any(CaseAssignment.class))).thenAnswer(inv -> inv.getArgument(0));
        when(requestRepository.findById(requestId)).thenReturn(Optional.of(request));
        when(requestRepository.save(any(CitizenDevelopmentRequest.class))).thenAnswer(inv -> inv.getArgument(0));
        when(historyRepository.save(any(RequestStatusHistory.class))).thenAnswer(inv -> inv.getArgument(0));
        when(photoRepository.findByRequestIdOrderByCreatedAtDesc(requestId)).thenReturn(List.of());
        when(attachmentRepository.findByRequestId(requestId)).thenReturn(List.of());
    }

    private Authentication inspectorAuth(String sub, String state, String district) {
        Jwt jwt = new Jwt(
                "mock-" + sub,
                Instant.now().minusSeconds(60),
                Instant.now().plusSeconds(3600),
                Map.of("alg", "none"),
                Map.of("sub", sub, "roles", List.of("FIELD_INSPECTOR"), "state", state, "district", district)
        );
        return new JwtAuthenticationToken(jwt, List.of(new SimpleGrantedAuthority("ROLE_FIELD_INSPECTOR")), sub);
    }

    private Authentication reviewerAuth(String sub, String state, String district) {
        Jwt jwt = new Jwt(
                "mock-" + sub,
                Instant.now().minusSeconds(60),
                Instant.now().plusSeconds(3600),
                Map.of("alg", "none"),
                Map.of("sub", sub, "roles", List.of("DISTRICT_REVIEWER"), "state", state, "district", district)
        );
        return new JwtAuthenticationToken(jwt, List.of(new SimpleGrantedAuthority("ROLE_DISTRICT_REVIEWER")), sub);
    }

    @Test
    void assignedInspectorCanCompleteFieldWorkWithEvidenceAndMovesToReviewerApproval() {
        RequestAttachment att = new RequestAttachment();
        when(attachmentRepository.findByRequestId(requestId)).thenReturn(List.of(att));

        Authentication auth = inspectorAuth("usr-inspector-water-nanded", "Maharashtra", "Nanded");
        var resp = controller.submitComplaintVerification(
                auth, assignmentId,
                new InspectorRoutingController.ComplaintVerificationBody("Valve repaired", 19.16, 77.31, null, "FIELD_COMPLETED")
        );

        assertEquals(200, resp.getStatusCode().value());
        assertEquals("COMPLETED", assignment.getStatus());
        // Final administrative closure is reserved for Reviewer + Citizen confirmation
        assertEquals("UNDER_REVIEW", request.getStatus());
        verify(coordinationService).assertAllDependenciesCompleted(requestId);
        verify(historyRepository).save(any(RequestStatusHistory.class));
    }

    @Test
    void unassignedInspectorCannotModifyAnotherInspectorsComplaint() {
        Authentication other = inspectorAuth("usr-inspector-roads-nanded", "Maharashtra", "Nanded");
        assertThrows(AccessDeniedException.class, () -> controller.submitComplaintVerification(
                other, assignmentId,
                new InspectorRoutingController.ComplaintVerificationBody("Trying to close", null, null, "p.jpg", "FIELD_COMPLETED")
        ));
    }

    @Test
    void inspectorFromAnotherDistrictIsDenied() {
        // Even if actor name matched, cross-district JWT must fail closed
        Authentication sbn = inspectorAuth("usr-inspector-water-nanded", "Maharashtra", "Sambhajinagar");
        assertThrows(AccessDeniedException.class, () -> controller.submitComplaintVerification(
                sbn, assignmentId,
                new InspectorRoutingController.ComplaintVerificationBody("Wrong district", null, null, "p.jpg", "FIELD_COMPLETED")
        ));

        Authentication sbnClaim = inspectorAuth("usr-inspector-water-sbn", "Maharashtra", "Sambhajinagar");
        assertThrows(AccessDeniedException.class, () -> controller.claimDistrictWork(sbnClaim, requestId));
        assertThrows(AccessDeniedException.class, () -> controller.listDistrictWork(sbnClaim, "Maharashtra", "Nanded"));
    }

    @Test
    void fieldInspectorCannotPerformFinalAdministrativeClosure() {
        Authentication auth = inspectorAuth("usr-inspector-water-nanded", "Maharashtra", "Nanded");
        assertThrows(AccessDeniedException.class, () -> controller.submitComplaintVerification(
                auth, assignmentId,
                new InspectorRoutingController.ComplaintVerificationBody("Force close", null, null, "p.jpg", "ADMIN_CLOSE")
        ));
        assertThrows(AccessDeniedException.class, () -> controller.submitComplaintVerification(
                auth, assignmentId,
                new InspectorRoutingController.ComplaintVerificationBody("Force close", null, null, "p.jpg", "FINAL_CLOSE")
        ));
    }

    @Test
    void missingEvidenceBlocksFieldWorkCompletion() {
        Authentication auth = inspectorAuth("usr-inspector-water-nanded", "Maharashtra", "Nanded");
        IllegalStateException ex = assertThrows(IllegalStateException.class, () -> controller.submitComplaintVerification(
                auth, assignmentId,
                new InspectorRoutingController.ComplaintVerificationBody("No photo attached", null, null, null, "FIELD_COMPLETED")
        ));
        assertTrue(ex.getMessage().toLowerCase().contains("evidence"));
    }

    @Test
    void incompleteDepartmentDependenciesBlockFieldWorkCompletion() {
        doThrow(new IllegalStateException("Cannot close grievance: dependent department task ROADS_CIVIL is PENDING"))
                .when(coordinationService).assertAllDependenciesCompleted(requestId);
        Authentication auth = inspectorAuth("usr-inspector-water-nanded", "Maharashtra", "Nanded");

        IllegalStateException ex = assertThrows(IllegalStateException.class, () -> controller.submitComplaintVerification(
                auth, assignmentId,
                new InspectorRoutingController.ComplaintVerificationBody("Done", null, null, "after.jpg", "FIELD_COMPLETED")
        ));
        assertTrue(ex.getMessage().contains("ROADS_CIVIL"));
    }

    @Test
    void authorizedReviewerCanApproveResolutionForCitizenConfirmation() {
        ComplaintLifecycleService lifecycle = new ComplaintLifecycleService(
                requestRepository,
                mock(com.nirikshan.citizen.repository.DuplicateIssueGroupRepository.class),
                mock(com.nirikshan.citizen.repository.ComplaintEscalationRepository.class),
                historyRepository,
                mock(NotificationService.class),
                mock(AuditService.class),
                mock(com.nirikshan.citizen.auth.CitizenAuthService.class),
                routingService
        );
        when(requestRepository.findByReferenceId("JA-2026-NANDED01")).thenReturn(Optional.of(request));
        request.setStatus("UNDER_REVIEW");

        var scope = projectSecurityService.resolveInspectorScope(
                reviewerAuth("usr-reviewer-nanded", "Maharashtra", "Nanded"));
        CitizenDevelopmentRequest updated = lifecycle.reviewerDecision(
                "JA-2026-NANDED01", scope, "usr-reviewer-nanded",
                "APPROVE_RESPONSE", "Repaired and verified.", null, "Approved"
        );
        assertEquals("AWAITING_CITIZEN_CONFIRMATION", updated.getStatus());
    }
}
