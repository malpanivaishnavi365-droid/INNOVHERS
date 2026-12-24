package com.nirikshan.routing;

import com.nirikshan.audit.AuditService;
import com.nirikshan.notification.NotificationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DepartmentRoutingServiceTest {

    @Mock private DepartmentRepository departmentRepository;
    @Mock private InspectorProfileRepository inspectorProfileRepository;
    @Mock private CaseAssignmentRepository caseAssignmentRepository;
    @Mock private CaseAssignmentHistoryRepository historyRepository;

    private DepartmentRoutingService routingService;
    private AuditService auditService;
    private NotificationService notificationService;

    @BeforeEach
    void setUp() {
        auditService = new AuditService();
        notificationService = new NotificationService();
        routingService = new DepartmentRoutingService(
                departmentRepository,
                inspectorProfileRepository,
                caseAssignmentRepository,
                historyRepository,
                notificationService,
                auditService
        );
        lenient().when(caseAssignmentRepository.save(any())).thenAnswer(inv -> {
            CaseAssignment a = inv.getArgument(0);
            if (a.getId() == null) a.setId(UUID.randomUUID());
            return a;
        });
    }

    @Test
    @DisplayName("Water complaint routes strictly to WATER inspector in matching district and block")
    void testWaterComplaintRoutesToWaterInspector() {
        Department waterDept = new Department();
        waterDept.setId(UUID.randomUUID());
        waterDept.setCode("WATER");
        waterDept.setName("Water");

        InspectorProfile blockInspector = new InspectorProfile();
        blockInspector.setId(UUID.randomUUID());
        blockInspector.setActorRef("insp-water-gangapur");
        blockInspector.setSpecialization("WATER");
        blockInspector.setDistrict("Sambhajinagar");
        blockInspector.setState("Maharashtra");
        blockInspector.setBlockTehsil("Gangapur");
        blockInspector.setAvailable(true);
        blockInspector.setActiveWorkload(1);
        blockInspector.setMaxWorkload(10);

        InspectorProfile otherBlockInspector = new InspectorProfile();
        otherBlockInspector.setId(UUID.randomUUID());
        otherBlockInspector.setActorRef("insp-water-paithan");
        otherBlockInspector.setSpecialization("WATER");
        otherBlockInspector.setDistrict("Sambhajinagar");
        otherBlockInspector.setState("Maharashtra");
        otherBlockInspector.setBlockTehsil("Paithan");
        otherBlockInspector.setAvailable(true);
        otherBlockInspector.setActiveWorkload(0);
        otherBlockInspector.setMaxWorkload(10);

        when(departmentRepository.findByCodeIgnoreCase("WATER")).thenReturn(Optional.of(waterDept));
        when(inspectorProfileRepository.findBySpecializationIgnoreCaseAndDistrictIgnoreCaseAndAvailableTrue("WATER", "Sambhajinagar"))
                .thenReturn(List.of(otherBlockInspector, blockInspector));

        CaseAssignment result = routingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                "REQUEST", UUID.randomUUID(), "REQ-2026-001", "DRINKING_WATER",
                "Sambhajinagar", "Maharashtra", "Gangapur", "Lasur", "HIGH",
                "ai-router", "AI_SYSTEM"
        ));

        assertEquals("ASSIGNED", result.getStatus());
        assertEquals("insp-water-gangapur", result.getInspectorActorRef());
        assertEquals("AI_SYSTEM", result.getActorProvenance());
        assertEquals(2, blockInspector.getActiveWorkload());
        verify(historyRepository, times(1)).save(any(CaseAssignmentHistory.class));
    }

    @Test
    @DisplayName("Water complaint never routes to Health inspector when no Water inspector is available; enters UNASSIGNED_ESCALATION")
    void testNoCrossDepartmentMisroutingEntersUnassignedEscalation() {
        Department waterDept = new Department();
        waterDept.setId(UUID.randomUUID());
        waterDept.setCode("WATER");
        waterDept.setName("Water");

        when(departmentRepository.findByCodeIgnoreCase("WATER")).thenReturn(Optional.of(waterDept));
        when(inspectorProfileRepository.findBySpecializationIgnoreCaseAndDistrictIgnoreCaseAndAvailableTrue("WATER", "Varanasi"))
                .thenReturn(List.of());

        CaseAssignment result = routingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                "PROJECT", UUID.randomUUID(), "MPLADS-2024-VNS-004", "DRINKING_WATER",
                "Varanasi", "Uttar Pradesh", "Pindra", null, "CRITICAL",
                "ai-router", "AI_SYSTEM"
        ));

        assertEquals("UNASSIGNED_ESCALATION", result.getStatus());
        assertNull(result.getInspectorActorRef());
        assertNull(result.getInspector());
        assertTrue(result.getRoutingReason().contains("UNASSIGNED_ESCALATION"));
        verify(inspectorProfileRepository, never()).findByDistrictIgnoreCase(any());
        verify(historyRepository, times(1)).save(any(CaseAssignmentHistory.class));
    }

    @Test
    @DisplayName("Computes weighted routing score S = 0.35D + 0.30J + 0.20W + 0.15A and supports configurable mapping")
    void testWeightedScoreAndConfigurableMapping() {
        routingService.setConfigurableCategoryMap(java.util.Map.of("CUSTOM_CANAL", "WATER"));
        assertEquals("WATER", routingService.resolveDepartmentCodeForCategory("CUSTOM_CANAL"));

        InspectorProfile p = new InspectorProfile();
        p.setActorRef("insp-water-1");
        p.setSpecialization("WATER");
        p.setDistrict("Varanasi");
        p.setBlockTehsil("Pindra");
        p.setVillageTown("Baragaon");
        p.setAvailable(true);
        p.setActiveWorkload(2);
        p.setMaxWorkload(10);

        // D=1.0, J=1.0, W=0.8, A=1.0 => 0.35 + 0.30 + 0.16 + 0.15 = 0.96
        double score = routingService.computeAssignmentScore(p, "WATER", "Pindra", "Baragaon");
        assertEquals(0.96, score, 0.0001);
    }
}
