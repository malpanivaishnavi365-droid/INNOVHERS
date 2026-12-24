package com.nirikshan.bulk;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.audit.AuditService;
import com.nirikshan.entity.Project;
import com.nirikshan.importing.DataImportService;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.DepartmentRoutingService;
import com.nirikshan.security.ProjectSecurityService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

@ExtendWith(MockitoExtension.class)
class BulkVerificationServiceTest {

    @Mock private BulkVerificationJobRepository jobRepository;
    @Mock private BulkVerificationResultRepository resultRepository;
    @Mock private BulkVerificationFindingRepository findingRepository;
    @Mock private DataImportService dataImportService;
    @Mock private ProjectRepository projectRepository;
    @Mock private DepartmentRoutingService departmentRoutingService;
    @Mock private NotificationService notificationService;
    @Mock private AuditService auditService;

    private MockRestServiceServer mockServer;
    private BulkVerificationService service;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        mockServer = MockRestServiceServer.bindTo(builder).build();
        service = new BulkVerificationService(
                jobRepository,
                resultRepository,
                findingRepository,
                dataImportService,
                projectRepository,
                departmentRoutingService,
                notificationService,
                auditService,
                objectMapper,
                builder,
                "http://ai.local"
        );
    }

    @Test
    void previewDatasetDetectsFlexibleColumnsDuplicatesAndInvalidCoords() throws Exception {
        String csv = String.join("\n",
                "Project ID,Work Name,Approved Cost,District Name,Latitude,Longitude",
                "PRJ-101,Solar Water Pump,500000,Varanasi,25.3176,82.9739",
                "PRJ-101,Duplicate Pump,600000,Varanasi,95.0000,82.9739"
        );

        BulkVerificationService.BulkPreviewDto preview = service.previewDataset(
                "sample.csv", csv.getBytes(StandardCharsets.UTF_8), Map.of());

        assertThat(preview.totalRecords()).isEqualTo(2);
        assertThat(preview.validRecords()).isEqualTo(1);
        assertThat(preview.invalidRecords()).isEqualTo(1);
        assertThat(preview.duplicateIdsCount()).isEqualTo(1);
        assertThat(preview.suggestedMapping()).containsEntry("Project ID", "workCode");
        assertThat(preview.suggestedMapping()).containsEntry("Work Name", "title");
        assertThat(preview.errors()).anyMatch(e -> e.field().equals("workCode") && e.message().contains("Duplicate"));
        assertThat(preview.errors()).anyMatch(e -> e.field().equals("latitude"));
    }

    @Test
    void sandboxDemoVerificationDoesNotPersistOrRouteToOfficials() throws Exception {
        String csv = "work_code,title,district,state,sanctioned_amount\nDEMO-1,Water Tank,Varanasi,Uttar Pradesh,500000\n";
        mockServer.expect(requestTo("http://ai.local/api/v1/ai/bulk-assess"))
                .andRespond(withSuccess("""
                        {
                          "datasetName": "demo.csv",
                          "sandboxMode": true,
                          "totalProcessed": 1,
                          "results": [{
                            "workCode": "DEMO-1",
                            "title": "Water Tank",
                            "district": "Varanasi",
                            "state": "Uttar Pradesh",
                            "verificationStatus": "POTENTIAL_ANOMALY",
                            "verificationPriorityScore": 65.0,
                            "dataCompletenessIndex": 72.0,
                            "findings": []
                          }]
                        }
                        """, MediaType.APPLICATION_JSON));

        Map<String, Object> out = service.runSandboxDemoVerification(
                "demo.csv", csv.getBytes(StandardCharsets.UTF_8), Map.of());

        assertThat(out.get("sandboxMode")).isEqualTo(true);
        assertThat(String.valueOf(out.get("notice"))).contains("SANDBOX DEMO");
        verifyNoInteractions(jobRepository, resultRepository, findingRepository, dataImportService, notificationService);
        mockServer.verify();
    }

    @Test
    void governmentBulkJobPersistsAndRoutesAuthorityNotifications() throws Exception {
        String csv = "work_code,title,work_category,district,state,sanctioned_amount\n"
                + "GOV-001,Handpump Repair,DRINKING_WATER,Varanasi,Uttar Pradesh,1200000\n";

        when(jobRepository.findFirstByFileChecksumAndSandboxDemoFalseOrderByStartedAtDesc(anyString()))
                .thenReturn(Optional.empty());
        when(dataImportService.commit(anyString(), any(), anyString(), anyMap(), anyString()))
                .thenReturn(new DataImportService.ImportCommitResponse(
                        UUID.randomUUID(), "IMP-TEST", "COMMITTED", "abc123", 1, 1, 0, List.of()));
        java.util.concurrent.atomic.AtomicReference<BulkVerificationJob> storedJob = new java.util.concurrent.atomic.AtomicReference<>();
        when(jobRepository.save(any(BulkVerificationJob.class))).thenAnswer(inv -> {
            BulkVerificationJob j = inv.getArgument(0);
            if (j.getId() == null) j.setId(UUID.randomUUID());
            storedJob.set(j);
            return j;
        });
        when(jobRepository.findById(any(UUID.class))).thenAnswer(inv -> Optional.ofNullable(storedJob.get()));
        when(projectRepository.findByWorkCode("GOV-001")).thenReturn(Optional.empty());
        when(resultRepository.save(any(BulkVerificationResult.class))).thenAnswer(inv -> {
            BulkVerificationResult r = inv.getArgument(0);
            if (r.getId() == null) r.setId(UUID.randomUUID());
            return r;
        });

        mockServer.expect(requestTo("http://ai.local/api/v1/ai/bulk-assess"))
                .andRespond(withSuccess("""
                        {
                          "datasetName": "gov.csv",
                          "sandboxMode": false,
                          "totalProcessed": 1,
                          "noAnomalyCount": 0,
                          "potentialAnomalyCount": 1,
                          "duplicateSuspectedCount": 0,
                          "delayRiskCount": 0,
                          "progressMismatchCount": 0,
                          "visualMismatchCount": 0,
                          "insufficientDataCount": 0,
                          "humanReviewCount": 1,
                          "results": [{
                            "workCode": "GOV-001",
                            "title": "Handpump Repair",
                            "district": "Varanasi",
                            "state": "Uttar Pradesh",
                            "workCategory": "DRINKING_WATER",
                            "verificationStatus": "POTENTIAL_ANOMALY",
                            "verificationPriorityScore": 78.5,
                            "dataCompletenessIndex": 80.0,
                            "engineStatuses": {"costAnomaly": "FLAGGED"},
                            "findings": [{
                              "engineName": "Cost Anomaly Detection",
                              "findingCategory": "POTENTIAL_ANOMALY",
                              "explanation": "Sanctioned amount exceeds peer median.",
                              "supportingInputs": {"sanctionedAmount": 1200000},
                              "evidenceRefs": "GOV-001",
                              "confidence": 0.82,
                              "recommendedAction": "Verify estimate rates"
                            }]
                          }]
                        }
                        """, MediaType.APPLICATION_JSON));

        BulkVerificationJob job = service.startGovernmentBulkJob(
                "gov.csv", csv.getBytes(StandardCharsets.UTF_8), "GOV_UPLOAD", Map.of(),
                "admin-1", "ROLE_NIRIKSHAN_ADMIN");

        assertThat(job.getStatus()).isEqualTo("COMPLETED");
        assertThat(job.getAnomalyCount()).isEqualTo(1);
        verify(findingRepository, times(1)).save(any(BulkVerificationFinding.class));
        verify(notificationService).sendNotification(
                eq("ROLE_DISTRICT_REVIEWER"), eq("Varanasi"), eq("Uttar Pradesh"),
                anyString(), anyString(), eq("DISTRICT_BULK_FINDINGS"), eq("HIGH"), anyString());
        verify(notificationService).sendNotification(
                eq("ROLE_RISK_ANALYST"), isNull(), eq("Uttar Pradesh"),
                anyString(), anyString(), eq("STATE_BULK_SUMMARY"), eq("MEDIUM"), anyString());
        verify(notificationService).sendNotification(
                eq("ROLE_NIRIKSHAN_ADMIN"), isNull(), isNull(),
                anyString(), anyString(), eq("NATIONAL_BULK_SUMMARY"), eq("LOW"), anyString());
    }

    @Test
    void fieldInspectorIsBlockedAndDistrictReviewerIsScoped() {
        UUID jobId = UUID.randomUUID();
        ProjectSecurityService.UserGeographicScope inspectorScope =
                new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_FIELD_INSPECTOR", true);

        assertThatThrownBy(() -> service.getJobResultsForCaller(jobId, inspectorScope))
                .isInstanceOf(AccessDeniedException.class);

        ProjectSecurityService.UserGeographicScope reviewerScope =
                new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_DISTRICT_REVIEWER", true);
        when(resultRepository.findByJobIdAndDistrictIgnoreCaseOrderByVerificationPriorityScoreDesc(jobId, "Varanasi"))
                .thenReturn(List.of());

        assertThat(service.getJobResultsForCaller(jobId, reviewerScope)).isEmpty();
        verify(resultRepository).findByJobIdAndDistrictIgnoreCaseOrderByVerificationPriorityScoreDesc(jobId, "Varanasi");
    }

    @Test
    void reviewerCanRequestFieldVerificationAndCrossDistrictIsDenied() {
        UUID resultId = UUID.randomUUID();
        UUID projId = UUID.randomUUID();
        BulkVerificationResult res = new BulkVerificationResult();
        res.setId(resultId);
        res.setProjectId(projId);
        res.setWorkCode("GOV-001");
        res.setWorkCategory("DRINKING_WATER");
        res.setDistrict("Varanasi");
        res.setState("Uttar Pradesh");

        when(resultRepository.findById(resultId)).thenReturn(Optional.of(res));

        ProjectSecurityService.UserGeographicScope otherDistrictReviewer =
                new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Gorakhpur", "ROLE_DISTRICT_REVIEWER", true);
        assertThatThrownBy(() -> service.reviewResult(resultId, otherDistrictReviewer, "rev-gkp", "CONFIRMED", "ok"))
                .isInstanceOf(AccessDeniedException.class);

        ProjectSecurityService.UserGeographicScope varanasiReviewer =
                new ProjectSecurityService.UserGeographicScope(false, "Uttar Pradesh", "Varanasi", "ROLE_DISTRICT_REVIEWER", true);
        CaseAssignment assignment = new CaseAssignment();
        assignment.setInspectorActorRef("insp-water-vns");
        assignment.setStatus("ASSIGNED");
        when(departmentRoutingService.routeAndAssign(any())).thenReturn(assignment);
        when(resultRepository.save(any(BulkVerificationResult.class))).thenAnswer(inv -> inv.getArgument(0));

        BulkVerificationResult updated = service.reviewResult(
                resultId, varanasiReviewer, "rev-vns", "FIELD_VERIFICATION_REQUESTED", "Verify site pump");

        assertThat(updated.getReviewStatus()).isEqualTo("FIELD_VERIFICATION_REQUESTED");
        assertThat(updated.getAssignedInspectorRef()).isEqualTo("insp-water-vns");
        verify(departmentRoutingService).routeAndAssign(any());
    }

    @Test
    void exportsGenerateCsvAndPdfReportsWithDisclaimer() {
        UUID jobId = UUID.randomUUID();
        BulkVerificationJob job = new BulkVerificationJob();
        job.setId(jobId);
        job.setJobReference("BVJ-EXP1");
        job.setFileName("works.csv");
        job.setStatus("COMPLETED");
        job.setTotalRecords(1);
        job.setProcessedRecords(1);
        job.setAnomalyCount(1);

        BulkVerificationResult res = new BulkVerificationResult();
        res.setWorkCode("GOV-001");
        res.setProjectTitle("Water Supply");
        res.setDistrict("Varanasi");
        res.setState("Uttar Pradesh");
        res.setWorkCategory("DRINKING_WATER");
        res.setVerificationStatus("POTENTIAL_ANOMALY");
        res.setFindingsCount(1);

        ProjectSecurityService.UserGeographicScope adminScope =
                new ProjectSecurityService.UserGeographicScope(true, null, null, "ROLE_NIRIKSHAN_ADMIN", true);

        when(jobRepository.findById(jobId)).thenReturn(Optional.of(job));
        when(resultRepository.findByJobIdOrderByVerificationPriorityScoreDesc(jobId)).thenReturn(List.of(res));
        when(findingRepository.findByJobIdOrderByCreatedAtDesc(jobId)).thenReturn(List.of());

        String projectsCsv = new String(service.exportCsv(jobId, "projects", adminScope), StandardCharsets.UTF_8);
        String districtCsv = new String(service.exportCsv(jobId, "district", adminScope), StandardCharsets.UTF_8);
        String engineCsv = new String(service.exportCsv(jobId, "engine", adminScope), StandardCharsets.UTF_8);
        byte[] pdf = service.exportPdfReport(jobId, adminScope);

        assertThat(projectsCsv).contains("Disclaimer:").contains("GOV-001").contains("POTENTIAL_ANOMALY");
        assertThat(districtCsv).contains("District,State,TotalProjects");
        assertThat(engineCsv).contains("EngineName,WorkCode,District");
        assertThat(new String(pdf, 0, 4, StandardCharsets.US_ASCII)).isEqualTo("%PDF");
    }
}
