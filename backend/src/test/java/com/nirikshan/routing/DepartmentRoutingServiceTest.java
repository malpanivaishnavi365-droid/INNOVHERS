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
    @DisplayName("D001 remains stored as D001 while routing to a legacy ROADS_CIVIL inspector")
    void testD001UsesLegacyRoadsSpecializationWithoutChangingStoredDepartment() {
        Department d001 = new Department();
        d001.setId(UUID.randomUUID());
        d001.setCode("D001");
        d001.setName("Public Works Department");
        d001.setActive(true);

        InspectorProfile roadsInspector = new InspectorProfile();
        roadsInspector.setId(UUID.randomUUID());
        roadsInspector.setActorRef("insp-roads-sambhajinagar");
        roadsInspector.setSpecialization("ROADS_CIVIL");
        roadsInspector.setDistrict("Sambhajinagar");
        roadsInspector.setState("Maharashtra");
        roadsInspector.setAvailable(true);
        roadsInspector.setActiveWorkload(0);
        roadsInspector.setMaxWorkload(10);

        when(departmentRepository.findByCodeIgnoreCase("D001")).thenReturn(Optional.of(d001));
        when(inspectorProfileRepository.findBySpecializationIgnoreCaseAndDistrictIgnoreCaseAndAvailableTrue(
                "ROADS_CIVIL", "Sambhajinagar")).thenReturn(List.of(roadsInspector));

        CaseAssignment result = routingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                "REQUEST", UUID.randomUUID(), "REQ-C001", "C001",
                "Sambhajinagar", "Maharashtra", null, null, "HIGH",
                "ai-router", "AI_SYSTEM"
        ), "D001");

        assertEquals("ASSIGNED", result.getStatus());
        assertEquals("D001", result.getDepartment().getCode());
        assertEquals("ROADS_CIVIL", result.getInspector().getSpecialization());
        assertEquals(1, roadsInspector.getActiveWorkload());
        assertEquals(0.830, routingService.computeAssignmentScore(roadsInspector, "D001", null, null), 0.0001);
    }

    @Test
    @DisplayName("Legacy ROADS_CIVIL routing continues to work")
    void testLegacyRoadsCivilRoutingStillWorks() {
        Department legacyRoads = new Department();
        legacyRoads.setId(UUID.randomUUID());
        legacyRoads.setCode("ROADS_CIVIL");
        legacyRoads.setActive(true);

        InspectorProfile roadsInspector = new InspectorProfile();
        roadsInspector.setId(UUID.randomUUID());
        roadsInspector.setActorRef("insp-roads-pune");
        roadsInspector.setSpecialization("ROADS_CIVIL");
        roadsInspector.setDistrict("Pune");
        roadsInspector.setState("Maharashtra");
        roadsInspector.setAvailable(true);
        roadsInspector.setActiveWorkload(0);
        roadsInspector.setMaxWorkload(10);

        when(departmentRepository.findByCodeIgnoreCase("ROADS_CIVIL")).thenReturn(Optional.of(legacyRoads));
        when(inspectorProfileRepository.findBySpecializationIgnoreCaseAndDistrictIgnoreCaseAndAvailableTrue(
                "ROADS_CIVIL", "Pune")).thenReturn(List.of(roadsInspector));

        CaseAssignment result = routingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                "REQUEST", UUID.randomUUID(), "REQ-ROADS", "ROADS",
                "Pune", "Maharashtra", null, null, "MEDIUM",
                "ai-router", "AI_SYSTEM"
        ), "ROADS_CIVIL");

        assertEquals("ASSIGNED", result.getStatus());
        assertEquals("ROADS_CIVIL", result.getDepartment().getCode());
        assertEquals("insp-roads-pune", result.getInspectorActorRef());
    }

    @Test
    @DisplayName("C001 and D001 are authoritative, while unknown synthetic codes fail safely")
    void testSyntheticDepartmentResolutionIsNarrow() {
        assertEquals("D001", DepartmentRoutingService.resolveDepartmentCode("C001"));
        assertEquals("D001", DepartmentRoutingService.resolveSupportedLegacyDepartmentCode("D001").orElseThrow());
        assertTrue(DepartmentRoutingService.resolveSupportedLegacyDepartmentCode("D002").isEmpty());
        assertTrue(DepartmentRoutingService.resolveSupportedLegacyDepartmentCode("D020").isEmpty());
        assertTrue(DepartmentRoutingService.resolveSupportedLegacyDepartmentCode("D999").isEmpty());

        when(departmentRepository.findByCodeIgnoreCase("D999")).thenReturn(Optional.empty());

        CaseAssignment result = routingService.routeAndAssign(new DepartmentRoutingService.RoutingRequest(
                "REQUEST", UUID.randomUUID(), "REQ-UNKNOWN", "C999",
                "Sambhajinagar", "Maharashtra", null, null, "MEDIUM",
                "ai-router", "AI_SYSTEM"
        ), "D999");

        assertEquals(DepartmentRoutingService.STATUS_UNASSIGNED_ESCALATION, result.getStatus());
        assertNull(result.getInspector());
        assertNull(result.getInspectorActorRef());
        verify(inspectorProfileRepository, never())
                .findBySpecializationIgnoreCaseAndDistrictIgnoreCaseAndAvailableTrue(any(), any());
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
