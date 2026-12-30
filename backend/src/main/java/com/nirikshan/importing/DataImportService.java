package com.nirikshan.importing;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.audit.AuditService;
import com.nirikshan.entity.Constituency;
import com.nirikshan.entity.ImportedSourceRecord;
import com.nirikshan.entity.MP;
import com.nirikshan.entity.Project;
import com.nirikshan.entity.SourceImportBatch;
import com.nirikshan.repository.ConstituencyRepository;
import com.nirikshan.repository.ImportedSourceRecordRepository;
import com.nirikshan.repository.MPRepository;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.repository.SourceImportBatchRepository;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Reusable Excel/CSV import service supporting flexible column mapping,
 * schema/datatype validation, duplicate detection, checksum repeat-import protection,
 * provenance tracking, and batch rollback.
 */
@Service
public class DataImportService {

    private static final GeometryFactory GEOMETRY_FACTORY = new GeometryFactory(new PrecisionModel(), 4326);
    private static final List<String> REQUIRED_FIELDS = List.of("workCode", "title", "workCategory", "district", "state");

    public record RowValidationErrorDto(
            int rowNumber,
            String fieldName,
            String errorCode,
            String errorMessage,
            String rawRowPreview
    ) {}

    public record ImportPreviewResponse(
            String fileFormat,
            String fileChecksum,
            boolean duplicateFileDetected,
            UUID existingBatchId,
            List<String> detectedHeaders,
            Map<String, String> appliedMapping,
            int totalRows,
            int validRows,
            int errorRows,
            int duplicateRows,
            List<String> missingEngineDependencies,
            List<RowValidationErrorDto> errors,
            List<Map<String, String>> sampleNormalizedRows
    ) {}

    public record ImportCommitResponse(
            UUID batchId,
            String batchReference,
            String status,
            String fileChecksum,
            int importedCount,
            int skippedDuplicates,
            int errorCount,
            List<String> missingEngineDependencies
    ) {}

    public record ImportBatchSummaryDto(
            UUID batchId,
            String batchReference,
            String sourceSystem,
            String fileFormat,
            String fileChecksum,
            String status,
            Integer recordsCount,
            String importedBy,
            OffsetDateTime startedAt,
            OffsetDateTime completedAt,
            OffsetDateTime rolledBackAt
    ) {}

    private final SourceImportBatchRepository batchRepository;
    private final ImportedSourceRecordRepository sourceRecordRepository;
    private final ImportBatchMappingRepository mappingRepository;
    private final ImportRowErrorRepository rowErrorRepository;
    private final ProjectRepository projectRepository;
    private final ConstituencyRepository constituencyRepository;
    private final MPRepository mpRepository;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;

    public DataImportService(
            SourceImportBatchRepository batchRepository,
            ImportedSourceRecordRepository sourceRecordRepository,
            ImportBatchMappingRepository mappingRepository,
            ImportRowErrorRepository rowErrorRepository,
            ProjectRepository projectRepository,
            ConstituencyRepository constituencyRepository,
            MPRepository mpRepository,
            AuditService auditService,
            ObjectMapper objectMapper) {
        this.batchRepository = batchRepository;
        this.sourceRecordRepository = sourceRecordRepository;
        this.mappingRepository = mappingRepository;
        this.rowErrorRepository = rowErrorRepository;
        this.projectRepository = projectRepository;
        this.constituencyRepository = constituencyRepository;
        this.mpRepository = mpRepository;
        this.auditService = auditService;
        this.objectMapper = objectMapper;
    }

    public Map<String, String> resolveMapping(List<String> headers, Map<String, String> userMapping) {
        Map<String, String> resolved = new LinkedHashMap<>();
        for (String header : headers) {
            if (userMapping != null && userMapping.containsKey(header) && !userMapping.get(header).isBlank()) {
                resolved.put(header, userMapping.get(header).trim());
                continue;
            }
            String guessed = autoMapHeader(header);
            if (guessed != null) {
                resolved.put(header, guessed);
            }
        }
        return resolved;
    }

    private String autoMapHeader(String header) {
        String norm = header.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        return switch (norm) {
            case "workcode", "projectcode", "code", "workid" -> "workCode";
            case "title", "workname", "projecttitle", "name", "worktitle" -> "title";
            case "description", "details", "scope" -> "description";
            case "category", "workcategory", "sector", "department" -> "workCategory";
            case "district", "dist" -> "district";
            case "state" -> "state";
            case "block", "blocktehsil", "tehsil" -> "blockTehsil";
            case "village", "villagetown", "town" -> "villageTown";
            case "estimatedcost", "estimate", "estcost" -> "estimatedCost";
            case "sanctionedamount", "sanctionamount", "amount", "cost" -> "sanctionedAmount";
            case "expenditure", "cumulativeexpenditure", "spent" -> "cumulativeExpenditure";
            case "progress", "physicalprogress", "physicalprogresspct", "progresspct", "reportedphysicalprogresspct" -> "reportedPhysicalProgressPct";
            case "latitude", "lat" -> "latitude";
            case "longitude", "lon", "lng" -> "longitude";
            case "implementingagency", "agency", "implementingagencyname" -> "implementingAgencyName";
            case "contractor", "contractorname" -> "contractorName";
            case "workorder", "workorderref", "workorderno" -> "workOrderRef";
            case "mbnumber", "mbno", "measurementbook" -> "mbNumber";
            case "billnumber", "billno", "voucher", "voucherref" -> "billNumber";
            case "grievanceref", "grievanceid", "complaintid" -> "grievanceRef";
            default -> null;
        };
    }

    @Transactional(readOnly = true)
    public ImportPreviewResponse preview(String filename, byte[] bytes, Map<String, String> userMapping) throws IOException {
        TabularFileParser.ParsedTable table = TabularFileParser.parse(filename, bytes);
        Map<String, String> mapping = resolveMapping(table.headers(), userMapping);
        Optional<SourceImportBatch> existing = batchRepository
                .findFirstByFileChecksumAndStatusNot(table.checksumSha256(), "ROLLED_BACK");

        ValidationOutcome outcome = validateRows(table.rows(), mapping);
        List<String> missingEngineDeps = detectMissingEngineDependencies(mapping);

        List<Map<String, String>> sample = outcome.validNormalizedRows().stream().limit(5).toList();
        return new ImportPreviewResponse(
                table.fileFormat(),
                table.checksumSha256(),
                existing.isPresent(),
                existing.map(SourceImportBatch::getId).orElse(null),
                table.headers(),
                mapping,
                table.rows().size(),
                outcome.validNormalizedRows().size(),
                outcome.errors().size(),
                outcome.duplicateCount(),
                missingEngineDeps,
                outcome.errors(),
                sample
        );
    }

    @Transactional
    public ImportCommitResponse commit(
            String filename,
            byte[] bytes,
            String sourceSystem,
            Map<String, String> userMapping,
            String actor) throws IOException {
        TabularFileParser.ParsedTable table = TabularFileParser.parse(filename, bytes);
        Optional<SourceImportBatch> duplicateBatch = batchRepository
                .findFirstByFileChecksumAndStatusNot(table.checksumSha256(), "ROLLED_BACK");
        if (duplicateBatch.isPresent()) {
            throw new IllegalStateException("Duplicate import rejected: file checksum already imported in active batch "
                    + duplicateBatch.get().getBatchReference());
        }

        Map<String, String> mapping = resolveMapping(table.headers(), userMapping);
        ValidationOutcome outcome = validateRows(table.rows(), mapping);
        List<String> missingEngineDeps = detectMissingEngineDependencies(mapping);

        SourceImportBatch batch = new SourceImportBatch();
        batch.setSourceSystem((sourceSystem != null && !sourceSystem.isBlank()) ? sourceSystem.trim() : "EXTERNAL_DATASET_UPLOAD");
        batch.setBatchReference("IMP-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT));
        batch.setImportType("PROJECT_TABULAR");
        batch.setImportedBy(actor);
        batch.setFileChecksum(table.checksumSha256());
        batch.setFileFormat(table.fileFormat());
        batch.setStatus("IN_PROGRESS");
        batch = batchRepository.save(batch);

        for (Map.Entry<String, String> entry : mapping.entrySet()) {
            ImportBatchMapping m = new ImportBatchMapping();
            m.setBatch(batch);
            m.setSourceColumn(entry.getKey());
            m.setTargetField(entry.getValue());
            m.setRequired(REQUIRED_FIELDS.contains(entry.getValue()));
            mappingRepository.save(m);
        }

        for (RowValidationErrorDto err : outcome.errors()) {
            ImportRowError re = new ImportRowError();
            re.setBatch(batch);
            re.setRowNumber(err.rowNumber());
            re.setFieldName(err.fieldName());
            re.setErrorCode(err.errorCode());
            re.setErrorMessage(err.errorMessage());
            re.setRawRowPreview(err.rawRowPreview());
            rowErrorRepository.save(re);
        }

        int importedCount = 0;
        for (Map<String, String> normRow : outcome.validNormalizedRows()) {
            String workCode = normRow.get("workCode");
            // Never overwrite existing verified records during import
            if (projectRepository.findByWorkCode(workCode).isPresent()) {
                continue;
            }
            String payloadJson = objectMapper.writeValueAsString(normRow);
            ImportedSourceRecord rawRec = new ImportedSourceRecord(
                    UUID.randomUUID(), batch, "PROJECT", workCode, payloadJson
            );
            rawRec = sourceRecordRepository.save(rawRec);

            Project project = buildProjectFromRow(normRow, rawRec);
            if (project != null) {
                projectRepository.save(project);
            }
            importedCount++;
        }

        batch.setRecordsCount(importedCount);
        batch.setCompletedAt(OffsetDateTime.now(ZoneOffset.UTC));
        batch.setStatus(outcome.errors().isEmpty() ? "COMPLETED" : "COMPLETED_WITH_ERRORS");
        batchRepository.save(batch);

        auditService.recordEvent(
                actor,
                "ROLE_DATA_IMPORTER",
                null,
                null,
                "COMMIT_TABULAR_IMPORT",
                "SourceImportBatch",
                batch.getId().toString(),
                batch.getBatchReference(),
                "SUCCESS",
                "Imported=" + importedCount + ", errors=" + outcome.errors().size()
        );

        return new ImportCommitResponse(
                batch.getId(),
                batch.getBatchReference(),
                batch.getStatus(),
                batch.getFileChecksum(),
                importedCount,
                outcome.duplicateCount(),
                outcome.errors().size(),
                missingEngineDeps
        );
    }

    @Transactional
    public ImportBatchSummaryDto rollbackBatch(UUID batchId, String actor) {
        SourceImportBatch batch = batchRepository.findById(batchId)
                .orElseThrow(() -> new IllegalArgumentException("Import batch not found: " + batchId));
        if ("ROLLED_BACK".equalsIgnoreCase(batch.getStatus())) {
            throw new IllegalStateException("Batch is already rolled back: " + batchId);
        }

        List<ImportedSourceRecord> sourceRecords = sourceRecordRepository.findByImportBatchId(batchId);
        for (ImportedSourceRecord rec : sourceRecords) {
            projectRepository.findByWorkCode(rec.getSourceRecordId()).ifPresent(project -> {
                if (project.getSourceRecordRef() != null && rec.getId().equals(project.getSourceRecordRef().getId())) {
                    projectRepository.delete(project);
                }
            });
        }
        sourceRecordRepository.deleteAll(sourceRecords);

        batch.setStatus("ROLLED_BACK");
        batch.setRolledBackAt(OffsetDateTime.now(ZoneOffset.UTC));
        batch.setRolledBackBy(actor);
        batchRepository.save(batch);

        auditService.recordEvent(
                actor,
                "ROLE_DATA_IMPORTER",
                null,
                null,
                "ROLLBACK_TABULAR_IMPORT",
                "SourceImportBatch",
                batch.getId().toString(),
                batch.getBatchReference(),
                "SUCCESS",
                "Rolled back imported records=" + sourceRecords.size()
        );

        return toSummary(batch);
    }

    @Transactional(readOnly = true)
    public List<ImportBatchSummaryDto> listBatches() {
        return batchRepository.findAllByOrderByStartedAtDesc().stream().map(this::toSummary).toList();
    }

    @Transactional(readOnly = true)
    public List<ImportRowError> getBatchErrors(UUID batchId) {
        return rowErrorRepository.findByBatchIdOrderByRowNumberAsc(batchId);
    }

    private record ValidationOutcome(
            List<Map<String, String>> validNormalizedRows,
            List<RowValidationErrorDto> errors,
            int duplicateCount
    ) {}

    private ValidationOutcome validateRows(List<Map<String, String>> rows, Map<String, String> mapping) {
        List<Map<String, String>> valid = new ArrayList<>();
        List<RowValidationErrorDto> errors = new ArrayList<>();
        Set<String> seenWorkCodes = new HashSet<>();
        int duplicateCount = 0;

        for (int idx = 0; idx < rows.size(); idx++) {
            int rowNumber = idx + 2; // 1-based including header
            Map<String, String> raw = rows.get(idx);
            Map<String, String> norm = new LinkedHashMap<>();
            for (Map.Entry<String, String> m : mapping.entrySet()) {
                norm.put(m.getValue(), raw.getOrDefault(m.getKey(), "").trim());
            }

            boolean rowInvalid = false;
            for (String req : REQUIRED_FIELDS) {
                if (norm.getOrDefault(req, "").isBlank()) {
                    errors.add(new RowValidationErrorDto(
                            rowNumber, req, "MISSING_REQUIRED_FIELD",
                            "Required field '" + req + "' is missing or blank.",
                            raw.toString()
                    ));
                    rowInvalid = true;
                }
            }

            for (String numField : List.of("estimatedCost", "sanctionedAmount", "cumulativeExpenditure", "reportedPhysicalProgressPct", "latitude", "longitude")) {
                String val = norm.get(numField);
                if (val != null && !val.isBlank()) {
                    try {
                        Double.parseDouble(val.replace(",", ""));
                    } catch (NumberFormatException ex) {
                        errors.add(new RowValidationErrorDto(
                                rowNumber, numField, "INVALID_NUMERIC_VALUE",
                                "Field '" + numField + "' is not a valid number: '" + val + "'",
                                raw.toString()
                        ));
                        rowInvalid = true;
                    }
                }
            }

            String workCode = norm.getOrDefault("workCode", "");
            if (!workCode.isBlank()) {
                if (!seenWorkCodes.add(workCode.toUpperCase(Locale.ROOT)) || projectRepository.findByWorkCode(workCode).isPresent()) {
                    duplicateCount++;
                    errors.add(new RowValidationErrorDto(
                            rowNumber, "workCode", "DUPLICATE_WORK_CODE",
                            "Work code '" + workCode + "' already exists in file or database.",
                            raw.toString()
                    ));
                    rowInvalid = true;
                }
            }

            if (!rowInvalid) {
                valid.add(norm);
            }
        }
        return new ValidationOutcome(valid, errors, duplicateCount);
    }

    private List<String> detectMissingEngineDependencies(Map<String, String> mapping) {
        Set<String> targets = new HashSet<>(mapping.values());
        List<String> missing = new ArrayList<>();
        if (!targets.contains("sanctionedAmount")) {
            missing.add("sanctionedAmount (required for Progress-Expenditure & Cost Anomaly -> INSUFFICIENT_DATA)");
        }
        if (!targets.contains("latitude") || !targets.contains("longitude")) {
            missing.add("latitude/longitude (required for GIS Duplicate & Visual Evidence -> INSUFFICIENT_DATA)");
        }
        return missing;
    }

    private Project buildProjectFromRow(Map<String, String> row, ImportedSourceRecord sourceRecord) {
        String latStr = row.get("latitude");
        String lonStr = row.get("longitude");
        if (latStr == null || latStr.isBlank() || lonStr == null || lonStr.isBlank()) {
            // Do not invent coordinates for projects lacking verified GIS coordinates
            return null;
        }
        double lat = Double.parseDouble(latStr);
        double lon = Double.parseDouble(lonStr);
        if (lat < -90.0 || lat > 90.0 || lon < -180.0 || lon > 180.0) {
            return null;
        }
        List<Constituency> constituencies = constituencyRepository.findAll();
        Constituency constituency;
        if (constituencies.isEmpty()) {
            String dName = (row.get("district") != null && !row.get("district").isBlank()) ? row.get("district").trim() : "General";
            String sName = (row.get("state") != null && !row.get("state").isBlank()) ? row.get("state").trim() : "India";
            constituency = constituencyRepository.save(new Constituency(UUID.randomUUID(), dName + " Constituency", sName, "LOK_SABHA"));
        } else {
            constituency = constituencies.get(0);
        }

        List<MP> mps = mpRepository.findAll();
        MP mp;
        if (mps.isEmpty()) {
            String dName = (row.get("district") != null && !row.get("district").isBlank()) ? row.get("district").trim() : "General";
            MP createdMp = new MP(UUID.randomUUID(), "District Nodal Authority", "LOK_SABHA", LocalDate.now().minusYears(1), dName);
            createdMp.setConstituency(constituency);
            mp = mpRepository.save(createdMp);
        } else {
            mp = mps.get(0);
        }

        Project p = new Project();
        p.setSourceRecordRef(sourceRecord);
        p.setConstituency(constituency);
        p.setMp(mp);
        p.setWorkCode(row.get("workCode"));
        p.setTitle(row.get("title"));
        p.setDescription(row.getOrDefault("description", ""));
        p.setWorkCategory(row.get("workCategory").toUpperCase(Locale.ROOT).replace(' ', '_'));
        p.setDistrict(row.get("district"));
        p.setState(row.get("state"));
        p.setBlockTehsil(row.get("blockTehsil"));
        p.setVillageTown(row.get("villageTown"));
        p.setEstimatedCost(parseDecimalOrZero(row.get("estimatedCost")));
        p.setSanctionedAmount(parseDecimalOrZero(row.get("sanctionedAmount")));
        p.setCumulativeExpenditure(parseDecimalOrZero(row.get("cumulativeExpenditure")));
        p.setReportedPhysicalProgressPct(parseDecimalOrZero(row.get("reportedPhysicalProgressPct")));
        LocalDate recDate = parseLocalDateOrNull(row.get("recommendedDate"));
        if (recDate == null) recDate = parseLocalDateOrNull(row.get("startDate"));
        p.setRecommendedDate(recDate != null ? recDate : LocalDate.now());
        LocalDate expectedDate = parseLocalDateOrNull(row.get("expectedCompletionDate"));
        if (expectedDate == null) expectedDate = parseLocalDateOrNull(row.get("stipulatedCompletionDate"));
        if (expectedDate != null) p.setStipulatedCompletionDate(expectedDate);
        LocalDate actualDate = parseLocalDateOrNull(row.get("actualCompletionDate"));
        if (actualDate != null) p.setActualCompletionDate(actualDate);
        String rawStatus = row.get("status");
        p.setStatus((rawStatus != null && !rawStatus.isBlank()) ? rawStatus.trim().toUpperCase(Locale.ROOT) : "SANCTIONED");
        p.setLocationGeom(GEOMETRY_FACTORY.createPoint(new Coordinate(lon, lat)));
        p.setLocationPrecision("IMPORTED_COORDINATES");
        return p;
    }

    private LocalDate parseLocalDateOrNull(String val) {
        if (val == null || val.isBlank()) return null;
        try {
            return LocalDate.parse(val.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private BigDecimal parseDecimalOrZero(String val) {
        if (val == null || val.isBlank()) return BigDecimal.ZERO;
        return new BigDecimal(val.replace(",", "").trim());
    }

    private ImportBatchSummaryDto toSummary(SourceImportBatch b) {
        return new ImportBatchSummaryDto(
                b.getId(),
                b.getBatchReference(),
                b.getSourceSystem(),
                b.getFileFormat(),
                b.getFileChecksum(),
                b.getStatus(),
                b.getRecordsCount(),
                b.getImportedBy(),
                b.getStartedAt(),
                b.getCompletedAt(),
                b.getRolledBackAt()
        );
    }
}
