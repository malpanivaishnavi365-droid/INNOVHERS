package com.nirikshan.routing;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.coordination.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.time.OffsetDateTime;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DepartmentCoordinationServiceTest {

    private CitizenDevelopmentRequestRepository requestRepo;
    private DepartmentRepository deptRepo;
    private DepartmentDependencyRepository depRepo;
    private DepartmentHandoffRepository handoffRepo;
    private RequestStatusHistoryRepository historyRepo;
    private DepartmentRoutingService routingService;
    private NotificationService notificationService;
    private AuditService auditService;
    private DepartmentCoordinationService service;

    private final Map<String, CitizenDevelopmentRequest> requests = new HashMap<>();
    private final Map<String, Department> depts = new HashMap<>();
    private final List<DepartmentDependency> deps = new ArrayList<>();
    private final List<DepartmentHandoff> handoffs = new ArrayList<>();

    @BeforeEach
    void setUp() {
        requestRepo = mock(CitizenDevelopmentRequestRepository.class);
        deptRepo = mock(DepartmentRepository.class);
        depRepo = mock(DepartmentDependencyRepository.class);
        handoffRepo = mock(DepartmentHandoffRepository.class);
        historyRepo = mock(RequestStatusHistoryRepository.class);
        routingService = mock(DepartmentRoutingService.class);
        notificationService = mock(NotificationService.class);
        auditService = mock(AuditService.class);

        for (String[] pair : new String[][]{
                {"WATER", "Drinking Water Supply"},
                {"ELECTRICAL", "Electricity & Streetlights"},
                {"ROADS_CIVIL", "Road Inspection / Public Works"}
        }) {
            Department d = new Department();
            d.setCode(pair[0]);
            d.setName(pair[1]);
            d.setActive(true);
            depts.put(pair[0], d);
        }

        when(deptRepo.findByCodeIgnoreCase(any())).thenAnswer(inv ->
                Optional.ofNullable(depts.get(inv.getArgument(0, String.class).toUpperCase())));
        when(requestRepo.findByReferenceId(any())).thenAnswer(inv ->
                Optional.ofNullable(requests.get(inv.getArgument(0, String.class))));
        when(requestRepo.save(any())).thenAnswer(inv -> {
            CitizenDevelopmentRequest r = inv.getArgument(0);
            if (r.getId() == null) r.setId(UUID.randomUUID());
            requests.put(r.getReferenceId(), r);
            return r;
        });
        when(depRepo.findByRequestIdOrderByCreatedAtAsc(any())).thenAnswer(inv -> {
            UUID rid = inv.getArgument(0);
            return deps.stream().filter(d -> rid.equals(d.getRequestId())).toList();
        });
        when(depRepo.findByRequestIdAndDepartmentCodeIgnoreCase(any(), any())).thenAnswer(inv -> {
            UUID rid = inv.getArgument(0);
            String code = inv.getArgument(1);
            return deps.stream().filter(d -> rid.equals(d.getRequestId()) && d.getDepartmentCode().equalsIgnoreCase(code)).findFirst();
        });
        when(depRepo.save(any())).thenAnswer(inv -> {
            DepartmentDependency d = inv.getArgument(0);
            if (d.getId() == null) d.setId(UUID.randomUUID());
            if (d.getCreatedAt() == null) d.setCreatedAt(OffsetDateTime.now());
            deps.removeIf(x -> x.getId().equals(d.getId()));
            deps.add(d);
            return d;
        });
        when(handoffRepo.findByRequestIdOrderByHopNumberAscCreatedAtAsc(any())).thenAnswer(inv -> {
            UUID rid = inv.getArgument(0);
            return handoffs.stream().filter(h -> rid.equals(h.getRequestId()))
                    .sorted(Comparator.comparingInt(DepartmentHandoff::getHopNumber)).toList();
        });
        when(handoffRepo.save(any())).thenAnswer(inv -> {
            DepartmentHandoff h = inv.getArgument(0);
            if (h.getId() == null) h.setId(UUID.randomUUID());
            if (h.getCreatedAt() == null) h.setCreatedAt(OffsetDateTime.now());
            handoffs.removeIf(x -> x.getId().equals(h.getId()));
            handoffs.add(h);
            return h;
        });

        service = new DepartmentCoordinationService(
                requestRepo, deptRepo, depRepo, handoffRepo, historyRepo, routingService, notificationService, auditService
        );
    }

    private CitizenDevelopmentRequest seed(String ref, String dept) {
        CitizenDevelopmentRequest r = new CitizenDevelopmentRequest();
        r.setId(UUID.randomUUID());
        r.setReferenceId(ref);
        r.setDistrict("Nanded");
        r.setState("Maharashtra");
        r.setCategory("DRINKING_WATER");
        r.setAssignedDepartmentCode(dept);
        r.setStatus("SUBMITTED");
        r.setResponseDeadlineAt(OffsetDateTime.now().plusDays(5));
        requests.put(ref, r);
        return r;
    }

    @Test
    void burstPipeAutoUnblocksRoadAfterWaterCompletesAndEnforcesParentClosure() {
        CitizenDevelopmentRequest req = seed("JA-EXT3-PIPE", "WATER");
        OffsetDateTime elecDue = OffsetDateTime.now().plusDays(2);
        OffsetDateTime roadDue = OffsetDateTime.now().plusDays(6);

        var summary = service.registerDependencies(
                req.getReferenceId(), "WATER", List.of("ELECTRICAL", "ROADS_CIVIL"),
                "Burst water pipe damaged streetlight and road",
                Map.of("ELECTRICAL", elecDue, "ROADS_CIVIL", roadDue),
                Map.of("ROADS_CIVIL", "WATER"),
                "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null
        );

        assertThat(summary.dependencies()).hasSize(3);
        var roadInit = summary.dependencies().stream().filter(d -> d.departmentCode().equals("ROADS_CIVIL")).findFirst().orElseThrow();
        var elecInit = summary.dependencies().stream().filter(d -> d.departmentCode().equals("ELECTRICAL")).findFirst().orElseThrow();
        var waterInit = summary.dependencies().stream().filter(d -> d.departmentCode().equals("WATER")).findFirst().orElseThrow();

        // Owners & deadlines populated
        assertThat(waterInit.assignedAuthorityRef()).isNotBlank();
        assertThat(elecInit.assignedAuthorityRef()).isNotBlank();
        assertThat(roadInit.assignedAuthorityRef()).isNotBlank();
        assertThat(elecInit.deadlineAt()).isEqualTo(elecDue);
        assertThat(roadInit.deadlineAt()).isEqualTo(roadDue);

        // Initial states
        assertThat(waterInit.status()).isEqualTo("IN_PROGRESS");
        assertThat(elecInit.status()).isEqualTo("PENDING");
        assertThat(roadInit.status()).isEqualTo("BLOCKED");

        // Premature road start rejected
        assertThatThrownBy(() -> service.updateDependencyStatus(
                req.getReferenceId(), "ROADS_CIVIL", "IN_PROGRESS", "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null
        )).isInstanceOf(IllegalStateException.class).hasMessageContaining("WATER");

        // Electricity completes in parallel
        service.updateDependencyStatus(req.getReferenceId(), "ELECTRICAL", "COMPLETED", "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null);
        assertThatThrownBy(() -> service.assertAllDependenciesCompleted(req.getId()))
                .isInstanceOf(IllegalStateException.class);

        // Completing WATER automatically unblocks ROADS_CIVIL (BLOCKED -> PENDING)
        var afterWater = service.updateDependencyStatus(req.getReferenceId(), "WATER", "COMPLETED", "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null);
        var roadAfterWater = afterWater.dependencies().stream().filter(d -> d.departmentCode().equals("ROADS_CIVIL")).findFirst().orElseThrow();
        assertThat(roadAfterWater.status()).isEqualTo("PENDING");

        // Parent still cannot close while road is pending
        assertThatThrownBy(() -> service.assertAllDependenciesCompleted(req.getId()))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("ROADS_CIVIL");

        // Road starts and completes -> parent closure unblocked
        service.updateDependencyStatus(req.getReferenceId(), "ROADS_CIVIL", "IN_PROGRESS", "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null);
        service.updateDependencyStatus(req.getReferenceId(), "ROADS_CIVIL", "COMPLETED", "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null);
        service.assertAllDependenciesCompleted(req.getId());
    }

    @Test
    void detectsCircularHandOffLoopHaltsSubsequentTransfersAndRetainsSeniorOwner() {
        CitizenDevelopmentRequest req = seed("JA-EXT3-LOOP", "WATER");

        // A -> B (WATER -> ROADS_CIVIL)
        var h1 = service.executeHandoff(req.getReferenceId(), "ROADS_CIVIL", "Road repair needed", false, "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null);
        assertThat(h1.status()).isEqualTo("COMPLETED");
        assertThat(h1.loopDetected()).isFalse();

        // B -> A (ROADS_CIVIL -> WATER) -> LOOP_BLOCKED
        var h2 = service.executeHandoff(req.getReferenceId(), "WATER", "Returning to water", false, "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null);
        assertThat(h2.status()).isEqualTo("LOOP_BLOCKED");
        assertThat(h2.loopDetected()).isTrue();
        assertThat(req.isHandoffLoopDetected()).isTrue();
        assertThat(req.getAssignedDepartmentCode()).isEqualTo("ROADS_CIVIL"); // never unassigned
        assertThat(req.getAssignedAuthorityRef()).contains("Senior Escalation Authority");
        assertThat(req.getStatus()).isEqualTo("HUMAN_REVIEW_REQUIRED");

        // Any subsequent ordinary transfer (even to C) must stay blocked once loop flagged
        var h3 = service.executeHandoff(req.getReferenceId(), "ELECTRICAL", "Try forwarding elsewhere", false, "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null);
        assertThat(h3.status()).isEqualTo("LOOP_BLOCKED");
        assertThat(h3.loopDetected()).isTrue();

        // Transfer to same department rejected
        assertThatThrownBy(() -> service.executeHandoff(req.getReferenceId(), "ROADS_CIVIL", "Same dept", false, "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null))
                .isInstanceOf(IllegalArgumentException.class);

        // Unauthorized inspector & cross-district reviewer rejected
        assertThatThrownBy(() -> service.executeHandoff(req.getReferenceId(), "ELECTRICAL", "Try", false, "insp-1", "ROLE_FIELD_INSPECTOR", "Nanded"))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> service.executeHandoff(req.getReferenceId(), "ELECTRICAL", "Try", false, "rev-1", "ROLE_DISTRICT_REVIEWER", "Varanasi"))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void rejectsMutualPrerequisiteCycleAndDeduplicatesPendingRequests() {
        CitizenDevelopmentRequest req = seed("JA-EXT3-CYCLE", "WATER");
        assertThatThrownBy(() -> service.registerDependencies(
                req.getReferenceId(), "WATER", List.of("ROADS_CIVIL"),
                "Invalid mutual cycle", null,
                Map.of("WATER", "ROADS_CIVIL", "ROADS_CIVIL", "WATER"),
                "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null
        )).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("Circular prerequisite");

        var r1 = service.requestHandoff(req.getReferenceId(), "ROADS_CIVIL", "Need excavation", "insp-1", "ROLE_FIELD_INSPECTOR", "Nanded");
        var r2 = service.requestHandoff(req.getReferenceId(), "ROADS_CIVIL", "Retry excavation", "insp-1", "ROLE_FIELD_INSPECTOR", "Nanded");
        assertThat(r2.handoffId()).isEqualTo(r1.handoffId());
        assertThat(handoffs).hasSize(1);
    }
}
