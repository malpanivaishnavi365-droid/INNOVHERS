package com.nirikshan.citizen;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenComplaintPhoto;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.FieldEvidenceAssessment;
import com.nirikshan.citizen.repository.CitizenComplaintPhotoRepository;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.FieldEvidenceAssessmentRepository;
import com.nirikshan.citizen.repository.RequestStatusHistoryRepository;
import com.nirikshan.citizen.service.CitizenPhotoEvidenceService;
import com.nirikshan.citizen.service.FieldEvidenceComparisonService;
import com.nirikshan.citizen.service.ImageForensicsExtractor;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.routing.CaseAssignmentRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.client.RestClient;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class FieldEvidenceComparisonServiceTest {

    @TempDir
    Path tempDir;

    private static byte[] renderRoadPng(String mode) throws Exception {
        BufferedImage img = new BufferedImage(120, 90, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        switch (mode) {
            case "BEFORE" -> {
                g.setPaint(new GradientPaint(0, 0, new Color(110, 115, 120), 120, 90, new Color(145, 140, 135)));
                g.fillRect(0, 0, 120, 90);
                g.setColor(new Color(22, 16, 12));
                g.fillOval(25, 20, 70, 50);
                g.setColor(new Color(70, 60, 50));
                g.drawRect(12, 12, 96, 66);
            }
            case "AFTER_PLAUSIBLE" -> {
                g.setPaint(new GradientPaint(120, 0, new Color(210, 215, 220), 0, 90, new Color(130, 145, 160)));
                g.fillRect(0, 0, 120, 90);
                g.setColor(new Color(40, 95, 70));
                for (int x = 6; x < 114; x += 18) g.fillRect(x, 12, 10, 66);
                g.setColor(Color.WHITE);
                g.fillRect(10, 42, 100, 6);
            }
            case "DARK" -> {
                g.setColor(new Color(8, 8, 10));
                g.fillRect(0, 0, 120, 90);
            }
        }
        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        return baos.toByteArray();
    }

    @Test
    void syntheticDemoCasesAndUploadSecurityChecks() throws Exception {
        CitizenDevelopmentRequestRepository reqRepo = mock(CitizenDevelopmentRequestRepository.class);
        CitizenComplaintPhotoRepository photoRepo = mock(CitizenComplaintPhotoRepository.class);
        FieldEvidenceAssessmentRepository assessRepo = mock(FieldEvidenceAssessmentRepository.class);
        RequestStatusHistoryRepository histRepo = mock(RequestStatusHistoryRepository.class);
        CaseAssignmentRepository assignRepo = mock(CaseAssignmentRepository.class);
        NotificationService notif = mock(NotificationService.class);
        AuditService audit = mock(AuditService.class);

        RestClient.Builder builder = RestClient.builder();
        FieldEvidenceComparisonService cmp = new FieldEvidenceComparisonService(
                reqRepo, photoRepo, assessRepo, histRepo, assignRepo, notif, audit, builder, "http://127.0.0.1:59999"
        );

        Map<String, Object> demo = cmp.runSyntheticDemoComparison();
        assertThat(demo.get("dataOrigin")).isEqualTo("SYNTHETIC_DEMO_DATA");
        assertThat(demo.get("persistedToProduction")).isEqualTo(false);
        @SuppressWarnings("unchecked")
        Map<String, Object> caseA = (Map<String, Object>) ((Map<String, Object>) demo.get("demoCaseA_plausibleRepair")).get("assessment");
        @SuppressWarnings("unchecked")
        Map<String, Object> caseB = (Map<String, Object>) ((Map<String, Object>) demo.get("demoCaseB_reusedOrMismatched")).get("assessment");
        assertThat(caseA.get("overallStatus")).isEqualTo("MATCHED");
        assertThat(caseA.get("humanReviewRequired")).isEqualTo(true);
        assertThat(caseB.get("overallStatus")).isEqualTo("INCONSISTENT");
        assertThat(caseB.get("duplicateReuseStatus")).isEqualTo("REUSED_PHOTO_DETECTED");

        // Reject spoofed non-image upload and deduplicate identical same-phase retry
        CitizenPhotoEvidenceService uploadSvc = new CitizenPhotoEvidenceService(reqRepo, photoRepo, tempDir.toString());
        CitizenDevelopmentRequest req = new CitizenDevelopmentRequest();
        req.setId(UUID.randomUUID());
        req.setReferenceId("JA-EXT4-UNIT");
        req.setDistrict("Nanded");
        req.setState("Maharashtra");
        when(reqRepo.findById(req.getId())).thenReturn(Optional.of(req));

        List<CitizenComplaintPhoto> savedPhotos = new ArrayList<>();
        when(photoRepo.findByRequestIdOrderByCreatedAtDesc(req.getId())).thenAnswer(inv -> new ArrayList<>(savedPhotos));
        when(photoRepo.save(any())).thenAnswer(inv -> {
            CitizenComplaintPhoto p = inv.getArgument(0);
            savedPhotos.add(p);
            return p;
        });

        MockMultipartFile fakeJpg = new MockMultipartFile("file", "fake.jpg", "image/jpeg", "not a real image".getBytes(StandardCharsets.UTF_8));
        assertThatThrownBy(() -> uploadSvc.uploadAuthorizedPhoto(req.getId(), fakeJpg, "insp-1", null, null, null, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("not a valid readable image");

        byte[] realAfter = renderRoadPng("AFTER_PLAUSIBLE");
        CitizenComplaintPhoto p1 = uploadSvc.uploadAuthorizedPhoto(
                req.getId(), new MockMultipartFile("file", "after.png", "image/png", realAfter),
                "insp-1", 19.1384, 77.3211, 10.0, OffsetDateTime.now().toString()
        );
        CitizenComplaintPhoto p2 = uploadSvc.uploadAuthorizedPhoto(
                req.getId(), new MockMultipartFile("file", "after.png", "image/png", realAfter),
                "insp-1", 19.1384, 77.3211, 10.0, OffsetDateTime.now().toString()
        );
        assertThat(p2.getId()).isEqualTo(p1.getId());
        assertThat(savedPhotos).hasSize(1);

        // Reject cross-district reviewer decision and inspector self-approval
        FieldEvidenceAssessment assess = new FieldEvidenceAssessment();
        assess.setId(UUID.randomUUID());
        assess.setRequestId(req.getId());
        assess.setReferenceId(req.getReferenceId());
        when(assessRepo.findById(assess.getId())).thenReturn(Optional.of(assess));

        assertThatThrownBy(() -> cmp.submitReviewerDecision(
                assess.getId(), "APPROVED", "ok", "insp-1", "ROLE_FIELD_INSPECTOR", "Nanded"
        )).isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> cmp.submitReviewerDecision(
                assess.getId(), "APPROVED", "ok", "rev-vns", "ROLE_DISTRICT_REVIEWER", "Varanasi"
        )).isInstanceOf(AccessDeniedException.class);

        // Verify pure-Java dHash & crop signature extraction on real PNGs
        ImageForensicsExtractor extractor = new ImageForensicsExtractor();
        byte[] beforeBytes = renderRoadPng("BEFORE");
        var bf = extractor.extract(beforeBytes);
        BufferedImage full = ImageIO.read(new java.io.ByteArrayInputStream(beforeBytes));
        ByteArrayOutputStream croppedOut = new ByteArrayOutputStream();
        ImageIO.write(full.getSubimage(24, 18, 72, 54), "png", croppedOut);
        var cf = extractor.extract(croppedOut.toByteArray());
        assertThat(bf.perceptualHash()).hasSize(16);
        assertThat(cf.perceptualHash()).hasSize(16);
        assertThat(bf.cropSignature()).contains("|");
        assertThat(extractor.extract(renderRoadPng("DARK")).brightnessScore()).isLessThan(35.0);
    }
}
