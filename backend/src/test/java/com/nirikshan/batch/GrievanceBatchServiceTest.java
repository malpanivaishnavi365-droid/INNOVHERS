package com.nirikshan.batch;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.DuplicateIssueGroup;
import com.nirikshan.citizen.entity.RequestStatusHistory;
import com.nirikshan.citizen.repository.CitizenComplaintPhotoRepository;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.DuplicateIssueGroupRepository;
import com.nirikshan.citizen.repository.RequestAttachmentRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.Department;
import com.nirikshan.routing.DepartmentRoutingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

@ExtendWith(MockitoExtension.class)
class GrievanceBatchServiceTest {

    @TempDir
    Path tempDir;

    @Mock private GrievanceBatchRepository batchRepository;
    @Mock private GrievanceBatchItemRepository itemRepository;
    @Mock private CitizenDevelopmentRequestRepository requestRepository;
    @Mock private RequestAttachmentRepository attachmentRepository;
    @Mock private CitizenComplaintPhotoRepository photoRepository;
    @Mock private DuplicateIssueGroupRepository duplicateGroupRepository;
    @Mock private RequestStatusHistoryRepository historyRepository;
    @Mock private DepartmentRoutingService departmentRoutingService;
    @Mock private NotificationService notificationService;
    @Mock private AuditService auditService;

    private MockRestServiceServer mockServer;
    private GrievanceBatchService service;

    private final Map<UUID, GrievanceBatch> batches = new LinkedHashMap<>();
    private final Map<UUID, GrievanceBatchItem> items = new LinkedHashMap<>();
    private final Map<UUID, CitizenDevelopmentRequest> requests = new LinkedHashMap<>();
    private final AtomicInteger batchSeq = new AtomicInteger(0);

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        mockServer = MockRestServiceServer.bindTo(builder).build();
        service = new GrievanceBatchService(
                batchRepository,
                itemRepository,
                requestRepository,
                attachmentRepository,
                photoRepository,
                duplicateGroupRepository,
                historyRepository,
                departmentRoutingService,
                notificationService,
                auditService,
                builder,
                "http://ai.local",
                tempDir.toString()
        );

        lenient().when(batchRepository.save(any(GrievanceBatch.class))).thenAnswer(inv -> {
            GrievanceBatch b = inv.getArgument(0);
            if (b.getId() == null) b.setId(UUID.randomUUID());
            batches.put(b.getId(), b);
            return b;
        });
        lenient().when(batchRepository.findById(any(UUID.class))).thenAnswer(inv -> Optional.ofNullable(batches.get(inv.getArgument(0))));
        lenient().when(batchRepository.findFirstByStatusOrderByBatchNumberDesc("COLLECTING")).thenAnswer(inv ->
                batches.values().stream()
                        .filter(b -> "COLLECTING".equals(b.getStatus()))
                        .max(Comparator.comparingInt(GrievanceBatch::getBatchNumber)));
        lenient().when(batchRepository.findTopByOrderByBatchNumberDesc()).thenAnswer(inv ->
                batches.values().stream().max(Comparator.comparingInt(GrievanceBatch::getBatchNumber)));

        lenient().when(itemRepository.save(any(GrievanceBatchItem.class))).thenAnswer(inv -> {
            GrievanceBatchItem it = inv.getArgument(0);
            if (it.getId() == null) it.setId(UUID.randomUUID());
            items.put(it.getId(), it);
            return it;
        });
        lenient().when(itemRepository.findByRequestId(any(UUID.class))).thenAnswer(inv ->
                items.values().stream().filter(i -> i.getRequestId().equals(inv.getArgument(0))).findFirst());
        lenient().when(itemRepository.findByBatchIdOrderByIncludedAtAsc(any(UUID.class))).thenAnswer(inv ->
                items.values().stream().filter(i -> i.getBatchId().equals(inv.getArgument(0))).toList());

        lenient().when(requestRepository.save(any(CitizenDevelopmentRequest.class))).thenAnswer(inv -> {
            CitizenDevelopmentRequest r = inv.getArgument(0);
            requests.put(r.getId(), r);
            return r;
        });
        lenient().when(requestRepository.findAllById(anyIterable())).thenAnswer(inv -> {
            List<CitizenDevelopmentRequest> out = new ArrayList<>();
            for (Object id : (Iterable<?>) inv.getArgument(0)) {
                CitizenDevelopmentRequest r = requests.get(id);
                if (r != null) out.add(r);
            }
            return out;
        });
        lenient().when(attachmentRepository.findByRequestId(any())).thenReturn(List.of());
        lenient().when(photoRepository.findByRequestIdOrderByCreatedAtDesc(any())).thenReturn(List.of());
        lenient().when(historyRepository.save(any(RequestStatusHistory.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private CitizenDevelopmentRequest buildRequest(String ref, String cat, String district, String title, String priority) {
        CitizenDevelopmentRequest r = new CitizenDevelopmentRequest();
        r.setId(UUID.randomUUID());
        r.setReferenceId(ref);
        r.setTrackingTokenHash("hash-" + ref);
        r.setTitle(title);
        r.setCategory(cat);
        r.setState("Maharashtra");
        r.setDistrict(district);
        r.setVillageLocality("Lasur");
        r.setDescription(title);
        r.setReasonForNeed("Public necessity");
        r.setPriorityLevel(priority);
        r.setStatus("SUBMITTED");
        r.setCreatedAt(OffsetDateTime.now());
        r.setUpdatedAt(OffsetDateTime.now());
        requests.put(r.getId(), r);
        return r;
    }

    @Test
    void enrollsComplaintsIntoBatch001WritesCsvAndPreventsDuplicates() throws Exception {
        CitizenDevelopmentRequest water = buildRequest("JA-2026-W01", "DRINKING_WATER", "Sambhajinagar", "Water shortage in Lasur", "NORMAL");

        GrievanceBatchItem item1 = service.enrollComplaint(water);
        GrievanceBatchItem item2 = service.enrollComplaint(water); // idempotent duplicate call

        assertThat(item1.getId()).isEqualTo(item2.getId());
        assertThat(water.getStatus()).isEqualTo("ADDED_TO_BATCH");

        GrievanceBatch active = service.getOrCreateActiveBatch();
        assertThat(active.getBatchCode()).isEqualTo("BATCH-001");
        assertThat(active.getRecordCount()).isEqualTo(1);

        Path csvPath = Path.of(active.getTempFilePath());
        assertThat(Files.exists(csvPath)).isTrue();
        String csv = Files.readString(csvPath);
        assertThat(csv).contains("JA-2026-W01").contains("Water shortage in Lasur").contains("Sambhajinagar");
    }

    @Test
    void closesBatchStartsNextBatchProcessesAiAndRoutesByCategory() {
        CitizenDevelopmentRequest water = buildRequest("JA-2026-W02", "DRINKING_WATER", "Sambhajinagar", "Handpump broken", "NORMAL");
        CitizenDevelopmentRequest road = buildRequest("JA-2026-R02", "ROADS", "Pune", "School road damaged", "NORMAL");
        service.enrollComplaint(water);
        service.enrollComplaint(road);

        GrievanceBatch batch1 = service.getOrCreateActiveBatch();

        when(duplicateGroupRepository.findByGroupCode("DUP-ABCD1234")).thenReturn(Optional.empty());
        when(duplicateGroupRepository.save(any(DuplicateIssueGroup.class))).thenAnswer(inv -> {
            DuplicateIssueGroup g = inv.getArgument(0);
            g.setId(UUID.randomUUID());
            return g;
        });

        when(departmentRoutingService.routeAndAssign(any(), anyString())).thenAnswer(inv -> {
            DepartmentRoutingService.RoutingRequest rr = inv.getArgument(0);
            Department dept = new Department();
            dept.setCode("ROADS".equals(rr.category()) ? "ROADS_CIVIL" : "WATER");
            CaseAssignment ca = new CaseAssignment();
            ca.setId(UUID.randomUUID());
            ca.setStatus("ASSIGNED");
            ca.setDepartment(dept);
            ca.setInspectorActorRef("ROADS".equals(rr.category()) ? "insp-roads-pune" : "insp-water-sbn");
            ca.setRoutingReason("Matched specialization and district");
            return ca;
        });

        mockServer.expect(requestTo("http://ai.local/api/v1/ai/grievances/process-batch"))
                .andRespond(withSuccess("""
                        {
                          "batchCode": "BATCH-001",
                          "totalProcessed": 2,
                          "validCount": 2,
                          "invalidCount": 0,
                          "duplicateGroupsCount": 1,
                          "sensitiveCount": 0,
                          "results": [
                            {
                              "referenceId": "JA-2026-W02",
                              "category": "DRINKING_WATER",
                              "validationStatus": "VALID",
                              "priority": "HIGH",
                              "sensitive": false,
                              "duplicateGroupCode": "DUP-ABCD1234",
                              "recommendedDepartment": "WATER",
                              "summary": "[HIGH] DRINKING_WATER -> Dept WATER"
                            },
                            {
                              "referenceId": "JA-2026-R02",
                              "category": "ROADS",
                              "validationStatus": "VALID",
                              "priority": "NORMAL",
                              "sensitive": false,
                              "duplicateGroupCode": null,
                              "recommendedDepartment": "ROADS_CIVIL",
                              "summary": "[NORMAL] ROADS -> Dept ROADS_CIVIL"
                            }
                          ]
                        }
                        """, MediaType.APPLICATION_JSON));

        GrievanceBatch closed = service.closeBatchAndStartNext(batch1.getId());

        assertThat(closed.getStatus()).isEqualTo("PROCESSED");
        assertThat(closed.getProcessedCount()).isEqualTo(2);
        assertThat(water.getStatus()).isEqualTo("ASSIGNED_TO_INSPECTOR");
        assertThat(water.getRoutedInspectorRef()).isEqualTo("insp-water-sbn");
        assertThat(road.getStatus()).isEqualTo("ASSIGNED_TO_INSPECTOR");
        assertThat(road.getRoutedInspectorRef()).isEqualTo("insp-roads-pune");

        // Next batch BATCH-002 must already be active and collecting
        GrievanceBatch nextBatch = service.getOrCreateActiveBatch();
        assertThat(nextBatch.getBatchCode()).isEqualTo("BATCH-002");
        assertThat(nextBatch.getStatus()).isEqualTo("COLLECTING");
        mockServer.verify();
    }

    @Test
    void failedAiProcessingMarksRetryPendingAndRecoversSafely() {
        CitizenDevelopmentRequest water = buildRequest("JA-2026-REC", "DRINKING_WATER", "Pune", "Pipeline leak", "NORMAL");
        service.enrollComplaint(water);
        GrievanceBatch batch1 = service.getOrCreateActiveBatch();

        mockServer.expect(requestTo("http://ai.local/api/v1/ai/grievances/process-batch"))
                .andRespond(withServerError());

        GrievanceBatch failed = service.closeBatchAndStartNext(batch1.getId());
        assertThat(failed.getStatus()).isEqualTo("FAILED_RETRY_PENDING");
        assertThat(failed.getRetryCount()).isEqualTo(1);

        // Retry succeeds
        mockServer.reset();
        when(departmentRoutingService.routeAndAssign(any(), anyString())).thenAnswer(inv -> {
            Department dept = new Department();
            dept.setCode("WATER");
            CaseAssignment ca = new CaseAssignment();
            ca.setStatus("ASSIGNED");
            ca.setDepartment(dept);
            ca.setInspectorActorRef("insp-water-pune");
            return ca;
        });
        mockServer.expect(requestTo("http://ai.local/api/v1/ai/grievances/process-batch"))
                .andRespond(withSuccess("""
                        {
                          "batchCode": "BATCH-001",
                          "totalProcessed": 1,
                          "results": [{
                            "referenceId": "JA-2026-REC",
                            "category": "DRINKING_WATER",
                            "validationStatus": "VALID",
                            "priority": "NORMAL",
                            "sensitive": false,
                            "recommendedDepartment": "WATER",
                            "summary": "[NORMAL] DRINKING_WATER"
                          }]
                        }
                        """, MediaType.APPLICATION_JSON));

        GrievanceBatch recovered = service.processClosedBatch(failed.getId());
        assertThat(recovered.getStatus()).isEqualTo("PROCESSED");
        assertThat(water.getRoutedInspectorRef()).isEqualTo("insp-water-pune");
    }
}
