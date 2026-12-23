package com.nirikshan.importing;

import com.nirikshan.audit.AuditService;
import com.nirikshan.entity.AdministrativeLocation;
import com.nirikshan.entity.SourceImportBatch;
import com.nirikshan.repository.AdministrativeLocationRepository;
import com.nirikshan.repository.SourceImportBatchRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Imports administrative location master hierarchies (Village / Block / Tehsil / District / State)
 * from Excel (.xlsx) or CSV files with flexible column mapping, duplicate protection, and rollback.
 */
@Service
public class AdministrativeLocationImportService {

    public record LocationImportResult(
            UUID batchId,
            String batchReference,
            String status,
            String fileChecksum,
            int importedCount,
            int skippedDuplicates,
            int errorCount,
            List<String> errors
    ) {}

    private static final Map<String, List<String>> HEADER_SYNONYMS = Map.of(
            "villageName", List.of("villagename", "village", "village_name", "gaon", "gaav", "gram", "locality", "broad_location_locality"),
            "blockName", List.of("blockname", "block", "block_name", "panchayat_samiti"),
            "tehsilName", List.of("tehsilname", "tehsil", "taluka", "tehsil_name", "taluka_name", "broad_location_taluka"),
            "districtName", List.of("districtname", "district", "district_name", "zila", "zilla"),
            "stateName", List.of("statename", "state", "state_name"),
            "aliases", List.of("aliases", "alias", "local_names")
    );

    private final SourceImportBatchRepository batchRepository;
    private final ImportBatchMappingRepository mappingRepository;
    private final ImportRowErrorRepository rowErrorRepository;
    private final AdministrativeLocationRepository locationRepository;
    private final AuditService auditService;

    public AdministrativeLocationImportService(
            SourceImportBatchRepository batchRepository,
            ImportBatchMappingRepository mappingRepository,
            ImportRowErrorRepository rowErrorRepository,
            AdministrativeLocationRepository locationRepository,
            AuditService auditService) {
        this.batchRepository = batchRepository;
        this.mappingRepository = mappingRepository;
        this.rowErrorRepository = rowErrorRepository;
        this.locationRepository = locationRepository;
        this.auditService = auditService;
    }

    @Transactional
    public LocationImportResult importLocations(
            String filename,
            byte[] bytes,
            String sourceSystem,
            Map<String, String> explicitMapping,
            String actorId) throws IOException {
        TabularFileParser.ParsedTable table = TabularFileParser.parse(filename, bytes);

        Optional<SourceImportBatch> existing = batchRepository.findFirstByFileChecksumAndStatusNot(
                table.checksumSha256(), "ROLLED_BACK");
        if (existing.isPresent()) {
            throw new IllegalStateException(
                    "Duplicate location import rejected: file already imported in batch " + existing.get().getBatchReference());
        }

        Map<String, String> mapping = resolveMapping(table.headers(), explicitMapping);
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);

        SourceImportBatch batch = new SourceImportBatch();
        batch.setId(UUID.randomUUID());
        batch.setSourceSystem(sourceSystem != null && !sourceSystem.isBlank() ? sourceSystem : "ADMIN_MASTER_UPLOAD");
        batch.setBatchReference("LOC-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        batch.setImportType("ADMIN_LOCATIONS");
        batch.setImportedBy(actorId);
        batch.setStartedAt(now);
        batch.setStatus("PROCESSING");
        batch.setFileChecksum(table.checksumSha256());
        batch.setFileFormat(table.fileFormat());
        batch.setRecordsCount(0);
        batchRepository.save(batch);

        for (Map.Entry<String, String> e : mapping.entrySet()) {
            ImportBatchMapping m = new ImportBatchMapping();
            m.setId(UUID.randomUUID());
            m.setBatch(batch);
            m.setSourceColumn(e.getKey());
            m.setTargetField(e.getValue());
            m.setRequired(List.of("villageName", "districtName", "stateName").contains(e.getValue()));
            m.setCreatedAt(now);
            mappingRepository.save(m);
        }

        int importedCount = 0;
        int skippedDuplicates = 0;
        int errorCount = 0;
        List<String> errorMessages = new ArrayList<>();
        Set<String> seenKeys = new HashSet<>();

        for (int idx = 0; idx < table.rows().size(); idx++) {
            int rowNum = idx + 2;
            Map<String, String> raw = table.rows().get(idx);
            String village = readMapped(raw, mapping, "villageName");
            String block = readMapped(raw, mapping, "blockName");
            String tehsil = readMapped(raw, mapping, "tehsilName");
            String district = readMapped(raw, mapping, "districtName");
            String state = readMapped(raw, mapping, "stateName");
            String aliases = readMapped(raw, mapping, "aliases");

            if (village == null || district == null || state == null) {
                errorCount++;
                String msg = "Row " + rowNum + " missing required villageName, districtName, or stateName.";
                errorMessages.add(msg);
                saveRowError(batch, rowNum, "location", "MISSING_REQUIRED_FIELD", msg, raw.toString(), now);
                continue;
            }

            if (block == null && tehsil != null) block = tehsil;
            if (tehsil == null && block != null) tehsil = block;
            String normalizedBlock = block != null ? block : "";
            String dedupKey = (state + "|" + district + "|" + normalizedBlock + "|" + village).toLowerCase();

            if (seenKeys.contains(dedupKey)
                    || locationRepository.existsByStateNameIgnoreCaseAndDistrictNameIgnoreCaseAndBlockNameIgnoreCaseAndVillageNameIgnoreCase(
                            state, district, normalizedBlock, village)) {
                skippedDuplicates++;
                continue;
            }
            seenKeys.add(dedupKey);

            AdministrativeLocation loc = new AdministrativeLocation();
            loc.setId(UUID.randomUUID());
            loc.setStateName(state);
            loc.setDistrictName(district);
            loc.setTehsilName(tehsil);
            loc.setBlockName(normalizedBlock);
            loc.setVillageName(village);
            loc.setAliases(aliases);
            loc.setImportBatchId(batch.getId());
            loc.setSourceRowNumber(rowNum);
            loc.setProvenance("IMPORTED_MASTER");
            loc.setCreatedAt(now);
            locationRepository.save(loc);
            importedCount++;
        }

        batch.setCompletedAt(OffsetDateTime.now(ZoneOffset.UTC));
        batch.setRecordsCount(importedCount);
        batch.setStatus(errorCount > 0 && importedCount == 0 ? "FAILED" : "COMPLETED");
        batchRepository.save(batch);

        auditService.recordEvent(
                actorId,
                "AUTHENTICATED_USER",
                null,
                null,
                "ADMIN_LOCATION_IMPORT_COMMITTED",
                "SourceImportBatch",
                batch.getId().toString(),
                null,
                "SUCCESS",
                "Imported " + importedCount + " administrative locations (skipped " + skippedDuplicates + ", errors " + errorCount + ")");

        return new LocationImportResult(
                batch.getId(),
                batch.getBatchReference(),
                batch.getStatus(),
                batch.getFileChecksum(),
                importedCount,
                skippedDuplicates,
                errorCount,
                errorMessages);
    }

    @Transactional
    public void rollbackLocationBatch(UUID batchId, String actorId) {
        SourceImportBatch batch = batchRepository.findById(batchId)
                .orElseThrow(() -> new IllegalArgumentException("Import batch not found: " + batchId));
        if (!"ADMIN_LOCATIONS".equals(batch.getImportType())) {
            throw new IllegalArgumentException("Batch is not an ADMIN_LOCATIONS import: " + batchId);
        }
        locationRepository.deleteByImportBatchId(batchId);
        batch.setStatus("ROLLED_BACK");
        batch.setRolledBackAt(OffsetDateTime.now(ZoneOffset.UTC));
        batch.setRolledBackBy(actorId);
        batchRepository.save(batch);

        auditService.recordEvent(
                actorId,
                "AUTHENTICATED_USER",
                null,
                null,
                "ADMIN_LOCATION_IMPORT_ROLLED_BACK",
                "SourceImportBatch",
                batchId.toString(),
                null,
                "SUCCESS",
                "Rolled back administrative location batch " + batch.getBatchReference());
    }

    private Map<String, String> resolveMapping(List<String> headers, Map<String, String> explicit) {
        Map<String, String> resolved = new LinkedHashMap<>();
        if (explicit != null) {
            resolved.putAll(explicit);
        }
        for (String header : headers) {
            if (resolved.containsKey(header)) continue;
            String norm = header.trim().toLowerCase().replace(" ", "_");
            for (Map.Entry<String, List<String>> entry : HEADER_SYNONYMS.entrySet()) {
                if (entry.getValue().contains(norm)) {
                    resolved.put(header, entry.getKey());
                    break;
                }
            }
        }
        return resolved;
    }

    private String readMapped(Map<String, String> raw, Map<String, String> mapping, String targetField) {
        for (Map.Entry<String, String> e : mapping.entrySet()) {
            if (targetField.equals(e.getValue())) {
                String v = raw.get(e.getKey());
                if (v != null && !v.isBlank()) {
                    return v.trim();
                }
            }
        }
        return null;
    }

    private void saveRowError(SourceImportBatch batch, int rowNum, String field, String code, String msg, String preview, OffsetDateTime now) {
        ImportRowError err = new ImportRowError();
        err.setId(UUID.randomUUID());
        err.setBatch(batch);
        err.setRowNumber(rowNum);
        err.setFieldName(field);
        err.setErrorCode(code);
        err.setErrorMessage(msg);
        err.setRawRowPreview(preview != null && preview.length() > 500 ? preview.substring(0, 500) : preview);
        err.setCreatedAt(now);
        rowErrorRepository.save(err);
    }
}
