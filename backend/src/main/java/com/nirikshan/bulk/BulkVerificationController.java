package com.nirikshan.bulk;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.security.ProjectSecurityService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/bulk-verification")
public class BulkVerificationController {

    private final BulkVerificationService service;
    private final BulkVerificationJobRepository jobRepository;
    private final ProjectSecurityService securityService;
    private final ObjectMapper objectMapper;

    public BulkVerificationController(
            BulkVerificationService service,
            BulkVerificationJobRepository jobRepository,
            ProjectSecurityService securityService,
            ObjectMapper objectMapper) {
        this.service = service;
        this.jobRepository = jobRepository;
        this.securityService = securityService;
        this.objectMapper = objectMapper;
    }

    public record ReviewDecisionBody(String decision, String remarks) {}

    @PostMapping(value = "/jobs", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<BulkVerificationJob> startJob(
            Authentication authentication,
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "sourceSystem", defaultValue = "GOV_BULK_VERIFICATION") String sourceSystem,
            @RequestParam(value = "mappingJson", required = false) String mappingJson) throws IOException {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveCallerScope(authentication);
        Map<String, String> mapping = (mappingJson == null || mappingJson.isBlank())
                ? Map.of()
                : objectMapper.readValue(mappingJson, new TypeReference<>() {});
        BulkVerificationJob job = service.startGovernmentBulkJob(
                file.getOriginalFilename(), file.getBytes(), sourceSystem, mapping,
                authentication.getName(), scope.primaryRole());
        return ResponseEntity.status(HttpStatus.CREATED).body(job);
    }

    @GetMapping("/jobs")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<List<BulkVerificationJob>> listJobs() {
        return ResponseEntity.ok(jobRepository.findBySandboxDemoFalseOrderByStartedAtDesc());
    }

    @GetMapping("/jobs/{jobId}/results")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<List<BulkVerificationResult>> getJobResults(
            Authentication authentication,
            @PathVariable UUID jobId) {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveCallerScope(authentication);
        return ResponseEntity.ok(service.getJobResultsForCaller(jobId, scope));
    }

    @PostMapping("/results/{resultId}/review")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<BulkVerificationResult> reviewResult(
            Authentication authentication,
            @PathVariable UUID resultId,
            @RequestBody ReviewDecisionBody body) {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveCallerScope(authentication);
        return ResponseEntity.ok(service.reviewResult(
                resultId, scope, authentication.getName(), body.decision(), body.remarks()));
    }

    @GetMapping(value = "/jobs/{jobId}/export/csv", produces = "text/csv")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<byte[]> exportCsv(
            Authentication authentication,
            @PathVariable UUID jobId,
            @RequestParam(value = "mode", defaultValue = "projects") String mode) {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveCallerScope(authentication);
        byte[] csv = service.exportCsv(jobId, mode, scope);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=nirikshan_bulk_" + mode + "_report.csv")
                .header(HttpHeaders.CONTENT_TYPE, "text/csv; charset=UTF-8")
                .body(csv);
    }

    @GetMapping(value = "/jobs/{jobId}/export/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<byte[]> exportPdf(
            Authentication authentication,
            @PathVariable UUID jobId) {
        ProjectSecurityService.UserGeographicScope scope = securityService.resolveCallerScope(authentication);
        byte[] pdf = service.exportPdfReport(jobId, scope);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=nirikshan_bulk_ai_report.pdf")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }
}
