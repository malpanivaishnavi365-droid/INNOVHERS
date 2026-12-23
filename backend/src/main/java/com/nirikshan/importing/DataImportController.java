package com.nirikshan.importing;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.entity.SourceImportBatch;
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

/**
 * Reusable Excel (.xlsx) and CSV data import workflow endpoints.
 */
@RestController
@RequestMapping("/imports")
public class DataImportController {

    private final DataImportService importService;
    private final ObjectMapper objectMapper;

    public DataImportController(DataImportService importService, ObjectMapper objectMapper) {
        this.importService = importService;
        this.objectMapper = objectMapper;
    }

    @PostMapping(value = "/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<DataImportService.ImportPreviewResponse> previewImport(
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "mappingJson", required = false) String mappingJson) throws IOException {
        Map<String, String> mapping = parseMapping(mappingJson);
        return ResponseEntity.ok(importService.preview(file.getOriginalFilename(), file.getBytes(), mapping));
    }

    @PostMapping(value = "/commit", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<DataImportService.ImportCommitResponse> commitImport(
            Authentication authentication,
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "sourceSystem", defaultValue = "EXTERNAL_DATASET_UPLOAD") String sourceSystem,
            @RequestParam(value = "mappingJson", required = false) String mappingJson) throws IOException {
        Map<String, String> mapping = parseMapping(mappingJson);
        try {
            return ResponseEntity.status(HttpStatus.CREATED).body(
                    importService.commit(file.getOriginalFilename(), file.getBytes(), sourceSystem, mapping, authentication.getName())
            );
        } catch (IllegalStateException dup) {
            throw new IllegalArgumentException(dup.getMessage());
        }
    }

    @GetMapping("/batches")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<List<DataImportService.ImportBatchSummaryDto>> listBatches() {
        return ResponseEntity.ok(importService.listBatches());
    }

    @GetMapping("/batches/{batchId}/errors")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<List<ImportRowError>> getBatchErrors(@PathVariable UUID batchId) {
        return ResponseEntity.ok(importService.getBatchErrors(batchId));
    }

    @PostMapping("/batches/{batchId}/rollback")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST')")
    public ResponseEntity<DataImportService.ImportBatchSummaryDto> rollbackBatch(
            Authentication authentication,
            @PathVariable UUID batchId) {
        return ResponseEntity.ok(importService.rollbackBatch(batchId, authentication.getName()));
    }

    private Map<String, String> parseMapping(String mappingJson) throws IOException {
        if (mappingJson == null || mappingJson.isBlank()) {
            return Map.of();
        }
        return objectMapper.readValue(mappingJson, new TypeReference<>() {});
    }
}
