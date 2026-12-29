package com.nirikshan.bulk;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.batch.GrievanceBatchService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/**
 * Public Sandbox/Demo endpoints for NIRIKSHAN AI Verification Lab in Citizen Portal.
 * Strictly isolated from official government tables and never routes findings to officials.
 */
@RestController
@RequestMapping("/public/ai-lab")
public class CitizenAiLabController {

    private final BulkVerificationService service;
    private final ObjectMapper objectMapper;
    @Autowired(required = false)
    private GrievanceBatchService grievanceBatchService;

    public CitizenAiLabController(BulkVerificationService service, ObjectMapper objectMapper) {
        this.service = service;
        this.objectMapper = objectMapper;
    }

    @GetMapping("/active-batch")
    public ResponseEntity<?> getActiveSevenDayBatch() {
        if (grievanceBatchService == null) {
            return ResponseEntity.ok(Map.of("recordCount", 0, "status", "UNAVAILABLE"));
        }
        return ResponseEntity.ok(grievanceBatchService.getActiveBatchPublicSummary());
    }

    @PostMapping("/verify-active-batch")
    public ResponseEntity<?> verifyActiveSevenDayBatch() throws IOException {
        if (grievanceBatchService == null) {
            return ResponseEntity.badRequest().body(Map.of("message", "7-day grievance batch service is unavailable."));
        }
        return ResponseEntity.ok(grievanceBatchService.verifyAndRouteActiveBatch(service));
    }

    @GetMapping(value = "/sample-dataset.csv", produces = "text/csv")
    public ResponseEntity<byte[]> downloadSampleCsv() {
        byte[] bytes = service.getSampleDatasetCsv().getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=nirikshan_sample_public_works.csv")
                .header(HttpHeaders.CONTENT_TYPE, "text/csv; charset=UTF-8")
                .body(bytes);
    }

    @PostMapping(value = "/preview", consumes = "multipart/form-data")
    public ResponseEntity<?> previewDemoDataset(
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "mappingJson", required = false) String mappingJson) throws IOException {
        Map<String, String> mapping = (mappingJson == null || mappingJson.isBlank())
                ? Map.of()
                : objectMapper.readValue(mappingJson, new TypeReference<>() {});
        return ResponseEntity.ok(service.previewDataset(file.getOriginalFilename(), file.getBytes(), mapping));
    }

    @PostMapping(value = "/verify-demo", consumes = "multipart/form-data")
    public ResponseEntity<?> runDemoVerification(
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "mappingJson", required = false) String mappingJson) throws IOException {
        Map<String, String> mapping = (mappingJson == null || mappingJson.isBlank())
                ? Map.of()
                : objectMapper.readValue(mappingJson, new TypeReference<>() {});
        return ResponseEntity.ok(service.runSandboxDemoVerification(file.getOriginalFilename(), file.getBytes(), mapping));
    }
}
