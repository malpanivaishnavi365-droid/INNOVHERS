package com.nirikshan.importing;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.audit.AuditService;
import com.nirikshan.entity.Constituency;
import com.nirikshan.entity.ImportedSourceRecord;
import com.nirikshan.entity.MP;
import com.nirikshan.entity.SourceImportBatch;
import com.nirikshan.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class DataImportServiceTest {

    @Mock private SourceImportBatchRepository batchRepository;
    @Mock private ImportedSourceRecordRepository sourceRecordRepository;
    @Mock private ImportBatchMappingRepository mappingRepository;
    @Mock private ImportRowErrorRepository rowErrorRepository;
    @Mock private ProjectRepository projectRepository;
    @Mock private ConstituencyRepository constituencyRepository;
    @Mock private MPRepository mpRepository;

    private DataImportService importService;

    @BeforeEach
    void setUp() {
        importService = new DataImportService(
                batchRepository,
                sourceRecordRepository,
                mappingRepository,
                rowErrorRepository,
                projectRepository,
                constituencyRepository,
                mpRepository,
                new AuditService(),
                new ObjectMapper()
        );
    }

    @Test
    @DisplayName("Preview parses CSV with flexible column mapping, reports row errors and missing engine dependencies")
    void testCsvPreviewAndValidation() throws Exception {
        String csv = "Project Code,Work Title,Sector,Dist,State,Cost\n"
                + "EXT-001,Village Tank Repair,WATER,Varanasi,Uttar Pradesh,500000\n"
                + "EXT-002,,WATER,Varanasi,Uttar Pradesh,not-a-number\n";

        when(batchRepository.findFirstByFileChecksumAndStatusNot(any(), eq("ROLLED_BACK")))
                .thenReturn(Optional.empty());
        when(projectRepository.findByWorkCode("EXT-001")).thenReturn(Optional.empty());
        when(projectRepository.findByWorkCode("EXT-002")).thenReturn(Optional.empty());

        DataImportService.ImportPreviewResponse preview = importService.preview(
                "future_hackathon.csv",
                csv.getBytes(StandardCharsets.UTF_8),
                Map.of("Cost", "sanctionedAmount")
        );

        assertEquals("CSV", preview.fileFormat());
        assertEquals(2, preview.totalRows());
        assertEquals(1, preview.validRows());
        assertEquals(2, preview.errors().size());
        assertTrue(preview.missingEngineDependencies().stream().anyMatch(d -> d.contains("latitude/longitude")));
    }

    @Test
    @DisplayName("XLSX parser reads ZIP/XML workbook, commits batch, rejects repeat checksum, and rolls back cleanly")
    void testXlsxParseCommitDuplicateAndRollback() throws Exception {
        byte[] xlsxBytes = buildMinimalXlsx();

        when(batchRepository.findFirstByFileChecksumAndStatusNot(any(), eq("ROLLED_BACK")))
                .thenReturn(Optional.empty());
        when(projectRepository.findByWorkCode("XLS-101")).thenReturn(Optional.empty());
        when(batchRepository.save(any())).thenAnswer(inv -> {
            SourceImportBatch b = inv.getArgument(0);
            if (b.getId() == null) b.setId(UUID.randomUUID());
            return b;
        });
        when(sourceRecordRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(constituencyRepository.findAll()).thenReturn(List.of(new Constituency()));
        when(mpRepository.findAll()).thenReturn(List.of(new MP()));

        DataImportService.ImportCommitResponse commit = importService.commit(
                "works.xlsx", xlsxBytes, "HACKATHON_XLSX", Map.of(), "usr-analyst-up"
        );

        assertEquals("COMPLETED", commit.status());
        assertEquals(1, commit.importedCount());
        verify(projectRepository, times(1)).save(any());

        SourceImportBatch activeBatch = new SourceImportBatch();
        activeBatch.setId(commit.batchId());
        activeBatch.setBatchReference(commit.batchReference());
        activeBatch.setStatus("COMPLETED");

        when(batchRepository.findFirstByFileChecksumAndStatusNot(commit.fileChecksum(), "ROLLED_BACK"))
                .thenReturn(Optional.of(activeBatch));

        assertThrows(IllegalStateException.class, () ->
                importService.commit("works.xlsx", xlsxBytes, "HACKATHON_XLSX", Map.of(), "usr-analyst-up")
        );

        when(batchRepository.findById(commit.batchId())).thenReturn(Optional.of(activeBatch));
        when(sourceRecordRepository.findByImportBatchId(commit.batchId())).thenReturn(List.of(
                new ImportedSourceRecord(UUID.randomUUID(), activeBatch, "PROJECT", "XLS-101", "{}")
        ));

        DataImportService.ImportBatchSummaryDto rolledBack = importService.rollbackBatch(commit.batchId(), "usr-admin-01");
        assertEquals("ROLLED_BACK", rolledBack.status());
        assertNotNull(rolledBack.rolledBackAt());
        verify(sourceRecordRepository, times(1)).deleteAll(any());
    }

    private byte[] buildMinimalXlsx() throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            zos.putNextEntry(new ZipEntry("xl/worksheets/sheet1.xml"));
            String sheetXml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                    + "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">"
                    + "<sheetData>"
                    + "<row r=\"1\">"
                    + "<c r=\"A1\" t=\"inlineStr\"><is><t>workCode</t></is></c>"
                    + "<c r=\"B1\" t=\"inlineStr\"><is><t>title</t></is></c>"
                    + "<c r=\"C1\" t=\"inlineStr\"><is><t>workCategory</t></is></c>"
                    + "<c r=\"D1\" t=\"inlineStr\"><is><t>district</t></is></c>"
                    + "<c r=\"E1\" t=\"inlineStr\"><is><t>state</t></is></c>"
                    + "<c r=\"F1\" t=\"inlineStr\"><is><t>latitude</t></is></c>"
                    + "<c r=\"G1\" t=\"inlineStr\"><is><t>longitude</t></is></c>"
                    + "</row>"
                    + "<row r=\"2\">"
                    + "<c r=\"A2\" t=\"inlineStr\"><is><t>XLS-101</t></is></c>"
                    + "<c r=\"B2\" t=\"inlineStr\"><is><t>Solar Pump</t></is></c>"
                    + "<c r=\"C2\" t=\"inlineStr\"><is><t>DRINKING_WATER</t></is></c>"
                    + "<c r=\"D2\" t=\"inlineStr\"><is><t>Varanasi</t></is></c>"
                    + "<c r=\"E2\" t=\"inlineStr\"><is><t>Uttar Pradesh</t></is></c>"
                    + "<c r=\"F2\"><v>25.31</v></c>"
                    + "<c r=\"G2\"><v>82.97</v></c>"
                    + "</row>"
                    + "</sheetData></worksheet>";
            zos.write(sheetXml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
        }
        return baos.toByteArray();
    }
}
