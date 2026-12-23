package com.nirikshan.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.entity.AdministrativeLocation;
import com.nirikshan.importing.AdministrativeLocationImportService;
import com.nirikshan.repository.AdministrativeLocationRepository;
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
public class AdministrativeLocationController {

    public record AdminLocationDto(
            String state,
            String district,
            String tehsil,
            String block,
            String village,
            String aliases,
            String provenance
    ) {}

    private final AdministrativeLocationRepository locationRepository;
    private final AdministrativeLocationImportService locationImportService;
    private final ObjectMapper objectMapper;

    public AdministrativeLocationController(
            AdministrativeLocationRepository locationRepository,
            AdministrativeLocationImportService locationImportService,
            ObjectMapper objectMapper) {
        this.locationRepository = locationRepository;
        this.locationImportService = locationImportService;
        this.objectMapper = objectMapper;
    }

    /**
     * Public read-only master list of imported administrative locations for GIS verification.
     */
    @GetMapping("/public/locations/master")
    public ResponseEntity<List<AdminLocationDto>> listMasterLocations() {
        List<AdminLocationDto> result = locationRepository.findAll().stream()
                .map(loc -> new AdminLocationDto(
                        loc.getStateName(),
                        loc.getDistrictName(),
                        loc.getTehsilName(),
                        loc.getBlockName(),
                        loc.getVillageName(),
                        loc.getAliases(),
                        loc.getProvenance()))
                .toList();
        return ResponseEntity.ok(result);
    }

    @PostMapping(value = "/imports/locations/commit", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
    public ResponseEntity<AdministrativeLocationImportService.LocationImportResult> commitLocationImport(
            Authentication authentication,
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "sourceSystem", defaultValue = "ADMIN_MASTER_UPLOAD") String sourceSystem,
            @RequestParam(value = "mappingJson", required = false) String mappingJson) throws IOException {
        Map<String, String> mapping = (mappingJson == null || mappingJson.isBlank())
                ? Map.of()
                : objectMapper.readValue(mappingJson, new TypeReference<>() {});
        return ResponseEntity.status(HttpStatus.CREATED).body(
                locationImportService.importLocations(
                        file.getOriginalFilename(),
                        file.getBytes(),
                        sourceSystem,
                        mapping,
                        authentication.getName()));
    }

    @PostMapping("/imports/locations/batches/{batchId}/rollback")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST')")
    public ResponseEntity<Map<String, String>> rollbackLocationImport(
            Authentication authentication,
            @PathVariable UUID batchId) {
        locationImportService.rollbackLocationBatch(batchId, authentication.getName());
        return ResponseEntity.ok(Map.of("status", "ROLLED_BACK", "batchId", batchId.toString()));
    }
}
