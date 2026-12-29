package com.nirikshan.agentic.controller;

import com.nirikshan.agentic.service.HackFusionDatasetIngestionService;
import com.nirikshan.agentic.service.HackFusionDatasetIngestionService.IngestionReport;
import com.nirikshan.agentic.service.HackFusionDatasetVersionService;
import com.nirikshan.agentic.service.RagVectorPersistenceService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/**
 * Authorized internal dataset versioning, staging, validation, atomic activation,
 * and rollback endpoints. Strictly separate from the Citizen Portal.
 */
@RestController
@RequestMapping("/admin/hackfusion/datasets")
@PreAuthorize("hasRole('NIRIKSHAN_ADMIN')")
public class HackFusionDatasetAdminController {

    private final HackFusionDatasetVersionService versionService;
    private final HackFusionDatasetIngestionService ingestionService;
    private final RagVectorPersistenceService ragVectorService;

    public HackFusionDatasetAdminController(
            HackFusionDatasetVersionService versionService,
            HackFusionDatasetIngestionService ingestionService,
            RagVectorPersistenceService ragVectorService) {
        this.versionService = versionService;
        this.ingestionService = ingestionService;
        this.ragVectorService = ragVectorService;
    }

    @PostMapping(value = "/stage", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> stageDatasets(
            @RequestParam("departmentsFile") MultipartFile departmentsFile,
            @RequestParam("categoriesFile") MultipartFile categoriesFile,
            @RequestParam("historyFile") MultipartFile historyFile,
            @RequestParam(defaultValue = "OFFICIAL_HACKFUSION") String dataOrigin,
            Authentication authentication) throws IOException {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.ok(versionService.stageAndValidate(
                new String(departmentsFile.getBytes(), StandardCharsets.UTF_8),
                new String(categoriesFile.getBytes(), StandardCharsets.UTF_8),
                new String(historyFile.getBytes(), StandardCharsets.UTF_8),
                dataOrigin,
                actor
        ));
    }

    @PostMapping(value = "/stage-policy-bundle", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> stagePolicyBundle(
            @RequestParam("version") String version,
            @RequestParam("departmentsFile") MultipartFile departmentsFile,
            @RequestParam("categoriesFile") MultipartFile categoriesFile,
            @RequestParam(value = "localRulesFile", required = false) MultipartFile localRulesFile,
            @RequestParam(value = "fieldsFile", required = false) MultipartFile fieldsFile,
            Authentication authentication) throws IOException {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.ok(versionService.validateAndStagePolicyBundle(
                version,
                new String(departmentsFile.getBytes(), StandardCharsets.UTF_8),
                new String(categoriesFile.getBytes(), StandardCharsets.UTF_8),
                localRulesFile != null ? new String(localRulesFile.getBytes(), StandardCharsets.UTF_8) : null,
                fieldsFile != null ? new String(fieldsFile.getBytes(), StandardCharsets.UTF_8) : null,
                actor
        ));
    }

    @PostMapping("/{versionId}/activate")
    public ResponseEntity<Map<String, Object>> activateVersion(
            @PathVariable String versionId,
            @RequestParam(defaultValue = "false") boolean confirm,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.ok(versionService.activateVersion(versionId, confirm, actor));
    }

    @PostMapping("/{versionId}/rollback")
    public ResponseEntity<Map<String, Object>> rollbackVersion(
            @PathVariable String versionId,
            @RequestParam(defaultValue = "false") boolean confirm,
            Authentication authentication) {
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        return ResponseEntity.ok(versionService.rollbackToVersion(versionId, confirm, actor));
    }

    @GetMapping("/versions")
    public ResponseEntity<List<Map<String, Object>>> listVersions() {
        return ResponseEntity.ok(versionService.listVersions());
    }

    @PostMapping("/ingest-local")
    public ResponseEntity<IngestionReport> ingestLocalReferenceDatasets() {
        return ResponseEntity.ok(ingestionService.ingestAll());
    }

    @GetMapping("/report")
    public ResponseEntity<IngestionReport> getDatasetIngestionReport() {
        return ResponseEntity.ok(ingestionService.getLatestReport());
    }

    @GetMapping("/rag/stats")
    public ResponseEntity<Map<String, Object>> getRagStats() {
        return ResponseEntity.ok(ragVectorService.getRagStats());
    }

    @PostMapping("/rag/backfill-embeddings")
    public ResponseEntity<Map<String, Object>> backfillRagEmbeddings() {
        return ResponseEntity.ok(ragVectorService.backfillHistoricalEmbeddings());
    }
}
