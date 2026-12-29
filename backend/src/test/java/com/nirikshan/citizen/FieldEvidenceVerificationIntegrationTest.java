package com.nirikshan.citizen;

import com.nirikshan.citizen.entity.CitizenComplaintPhoto;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenComplaintPhotoRepository;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.service.CitizenPhotoEvidenceService;
import com.nirikshan.citizen.service.FieldEvidenceComparisonService;
import com.nirikshan.citizen.service.FieldEvidenceComparisonService.EvidenceAssessmentDto;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local-demo")
@org.springframework.transaction.annotation.Transactional
@TestPropertySource(properties = {
        "nirikshan.security.mock-jwt-enabled=true",
        "nirikshan.hackfusion.auto-ingest-on-startup=false",
        "spring.datasource.url=jdbc:postgresql://localhost:5432/nirikshan_test_db",
        "spring.datasource.username=nirikshan_test_admin",
        "spring.datasource.password=nirikshan_test_secret"
})
class FieldEvidenceVerificationIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CitizenDevelopmentRequestRepository requestRepository;

    @Autowired
    private CitizenComplaintPhotoRepository photoRepository;

    @Autowired
    private CitizenPhotoEvidenceService photoService;

    @Autowired
    private FieldEvidenceComparisonService comparisonService;

    private CitizenDevelopmentRequest seedRequest(String district) {
        String ref = "JA-EV4-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        CitizenDevelopmentRequest req = new CitizenDevelopmentRequest();
        req.setReferenceId(ref);
        req.setTrackingTokenHash(sha256Hex("raw-token-" + ref));
        req.setTitle("Pothole repair verification test");
        req.setCategory("ROADS_CIVIL");
        req.setState("Maharashtra");
        req.setDistrict(district);
        req.setVillageLocality("Malegaon");
        req.setDescription("Deep pothole near bus stand");
        req.setReasonForNeed("Road safety");
        req.setLatitude(new BigDecimal("19.138300"));
        req.setLongitude(new BigDecimal("77.321000"));
        req.setStatus("FIELD_VERIFICATION_IN_PROGRESS");
        return requestRepository.save(req);
    }

    private final int runSeed = (int) (System.nanoTime() & 0x3F);

    private byte[] renderPng(String mode) throws Exception {
        BufferedImage img = new BufferedImage(120, 90, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        switch (mode) {
            case "BEFORE" -> {
                g.setPaint(new GradientPaint(0, 0, new Color(110, 115, 120 + (runSeed % 20)), 120, 90, new Color(145, 140, 135)));
                g.fillRect(0, 0, 120, 90);
                g.setColor(new Color(22, 16, 12));
                g.fillOval(25, 20, 70, 50);
                g.setColor(new Color(70, 60, 50));
                g.drawRect(12, 12, 96, 66);
            }
            case "AFTER_PLAUSIBLE" -> {
                g.setPaint(new GradientPaint(120, 0, new Color(210, 215, 220 - (runSeed % 20)), 0, 90, new Color(130, 145, 160)));
                g.fillRect(0, 0, 120, 90);
                g.setColor(new Color(40, 95, 70));
                for (int x = 6; x < 114; x += 18) {
                    g.fillRect(x, 12, 10, 66);
                }
                g.setColor(Color.WHITE);
                g.fillRect(10, 42, 100, 6);
                g.setColor(new Color(200, 180, 120 + (runSeed % 30)));
                g.fillRect(2, 2, 4, 4);
            }
            case "DARK" -> {
                g.setColor(new Color(8, 8, 10));
                g.fillRect(0, 0, 120, 90);
            }
        }
        g.dispose();
        if ("CROPPED_CENTER".equals(mode)) {
            BufferedImage full = ImageIO.read(new java.io.ByteArrayInputStream(renderPng("BEFORE")));
            BufferedImage cropped = full.getSubimage(24, 18, 72, 54);
            try (ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                ImageIO.write(cropped, "png", baos);
                return baos.toByteArray();
            }
        }
        try (ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            ImageIO.write(img, "png", baos);
            return baos.toByteArray();
        }
    }

    @Test
    void plausibleRepairReusedPhotoCroppedCopyDistantGpsMissingMetadataDarkPhotoAndHumanReview() throws Exception {
        CitizenDevelopmentRequest req = seedRequest("Nanded");

        // Upload original BEFORE photo via actual citizen uploadPhoto endpoint/service
        byte[] beforeBytes = renderPng("BEFORE");
        CitizenComplaintPhoto before = photoService.uploadPhoto(
                req.getReferenceId(),
                "raw-token-" + req.getReferenceId(),
                new MockMultipartFile("file", "before.png", "image/png", beforeBytes),
                "citizen", 19.1383, 77.3210, 10.0, "2026-12-28T10:00:00Z"
        );
        assertThat(before.getEvidencePhase()).isEqualTo("BEFORE");
        String originalBeforeSha = before.getSha256Checksum();
        String originalBeforePath = before.getStoragePath();

        // 1. Plausible AFTER repair via actual Field Inspector uploadAuthorizedPhoto
        byte[] afterBytes = renderPng("AFTER_PLAUSIBLE");
        CitizenComplaintPhoto afterPlausible = photoService.uploadAuthorizedPhoto(
                req.getId(),
                new MockMultipartFile("file", "after_repaired.png", "image/png", afterBytes),
                "inspector-1", 19.1384, 77.3211, 10.0, "2026-12-29T10:00:00Z"
        );
        assertThat(afterPlausible.getEvidencePhase()).isEqualTo("AFTER");
        EvidenceAssessmentDto plausibleRes = comparisonService.compareAndRecord(req.getId(), afterPlausible.getId(), "inspector-1");
        assertThat(plausibleRes.overallStatus()).isEqualTo("MATCHED");
        assertThat(plausibleRes.visualComparisonStatus()).isEqualTo("VISUAL_CHANGE_OBSERVED");
        assertThat(plausibleRes.humanReviewRequired()).isTrue();

        // Preserve original BEFORE photo
        List<CitizenComplaintPhoto> allPhotos = photoRepository.findByRequestIdOrderByCreatedAtDesc(req.getId());
        assertThat(allPhotos).anyMatch(p -> p.getId().equals(before.getId()) && "BEFORE".equals(p.getEvidencePhase()));

        // 2. Reused identical BEFORE photo as AFTER
        CitizenComplaintPhoto afterReused = photoService.uploadAuthorizedPhoto(
                req.getId(),
                new MockMultipartFile("file", "reused.png", "image/png", beforeBytes),
                "inspector-1", 19.1383, 77.3210, 10.0, "2026-12-29T10:30:00Z"
        );
        EvidenceAssessmentDto reusedRes = comparisonService.compareAndRecord(req.getId(), afterReused.getId(), "inspector-1");
        assertThat(reusedRes.duplicateReuseStatus()).isEqualTo("REUSED_PHOTO_DETECTED");
        assertThat(reusedRes.overallStatus()).isEqualTo("INCONSISTENT");

        // 3. Cropped copy of BEFORE photo (different SHA-256)
        BufferedImage fullBefore = ImageIO.read(new java.io.ByteArrayInputStream(beforeBytes));
        BufferedImage croppedBefore = fullBefore.getSubimage(24, 18, 72, 54);
        ByteArrayOutputStream croppedBaos = new ByteArrayOutputStream();
        ImageIO.write(croppedBefore, "png", croppedBaos);
        byte[] croppedBytes = croppedBaos.toByteArray();
        CitizenComplaintPhoto afterCropped = photoService.uploadAuthorizedPhoto(
                req.getId(),
                new MockMultipartFile("file", "cropped.png", "image/png", croppedBytes),
                "inspector-1", 19.1383, 77.3210, 10.0, "2026-12-29T11:00:00Z"
        );
        EvidenceAssessmentDto croppedRes = comparisonService.compareAndRecord(req.getId(), afterCropped.getId(), "inspector-1");
        assertThat(croppedRes.croppedCopyStatus()).isEqualTo("CROPPED_COPY_SUSPECTED");
        assertThat(croppedRes.overallStatus()).isEqualTo("INCONSISTENT");

        // 4. Different location (> 1000m)
        CitizenComplaintPhoto afterFar = photoService.uploadAuthorizedPhoto(
                req.getId(),
                new MockMultipartFile("file", "far.png", "image/png", afterBytes),
                "inspector-1", 19.3000, 77.5000, 10.0, "2026-12-29T11:15:00Z"
        );
        EvidenceAssessmentDto farRes = comparisonService.compareAndRecord(req.getId(), afterFar.getId(), "inspector-1");
        assertThat(farRes.locationConsistencyStatus()).isEqualTo("LOCATION_POTENTIALLY_INCONSISTENT");
        assertThat(farRes.overallStatus()).isEqualTo("INCONSISTENT");

        // 5 & 6. Missing GPS & Missing Timestamp (NOT fraud -> POSSIBLE_MATCH)
        CitizenComplaintPhoto afterNoMeta = photoService.uploadAuthorizedPhoto(
                req.getId(),
                new MockMultipartFile("file", "nometa.png", "image/png", afterBytes),
                "inspector-1", null, null, null, null
        );
        EvidenceAssessmentDto noMetaRes = comparisonService.compareAndRecord(req.getId(), afterNoMeta.getId(), "inspector-1");
        assertThat(noMetaRes.locationConsistencyStatus()).isEqualTo("LOCATION_UNAVAILABLE");
        assertThat(noMetaRes.timestampConsistencyStatus()).isEqualTo("TIMESTAMP_MISSING");
        assertThat(noMetaRes.overallStatus()).isEqualTo("POSSIBLE_MATCH");

        // 7. Dark / unclear photo -> INSUFFICIENT_EVIDENCE + additionalEvidenceRequested
        CitizenComplaintPhoto afterDark = photoService.uploadAuthorizedPhoto(
                req.getId(),
                new MockMultipartFile("file", "dark.png", "image/png", renderPng("DARK")),
                "inspector-1", 19.1383, 77.3210, 10.0, "2026-12-29T11:45:00Z"
        );
        EvidenceAssessmentDto darkRes = comparisonService.compareAndRecord(req.getId(), afterDark.getId(), "inspector-1");
        assertThat(darkRes.imageQualityStatus()).isEqualTo("UNCLEAR_PHOTO_QUALITY");
        assertThat(darkRes.overallStatus()).isEqualTo("INSUFFICIENT_EVIDENCE");
        assertThat(darkRes.additionalEvidenceRequested()).isTrue();

        // 8. Missing AFTER photo -> INSUFFICIENT_EVIDENCE
        EvidenceAssessmentDto noAfterRes = comparisonService.compareAndRecord(seedRequest("Nanded").getId(), null, "inspector-1");
        assertThat(noAfterRes.overallStatus()).isEqualTo("INSUFFICIENT_EVIDENCE");

        // 9. Human reviewer decision persists reviewer identity & timestamp, and original BEFORE photo remains unchanged
        EvidenceAssessmentDto reviewed = comparisonService.submitReviewerDecision(
                plausibleRes.id(), "APPROVED", "Verified repair on site.",
                "usr-admin-01", "ROLE_NIRIKSHAN_ADMIN", null
        );
        assertThat(reviewed.reviewerDecision()).isEqualTo("APPROVED");
        assertThat(reviewed.reviewerActor()).isEqualTo("usr-admin-01");
        assertThat(reviewed.reviewedAt()).isNotNull();

        CitizenComplaintPhoto reloadedBefore = photoRepository.findById(before.getId()).orElseThrow();
        assertThat(reloadedBefore.getSha256Checksum()).isEqualTo(originalBeforeSha);
        assertThat(reloadedBefore.getStoragePath()).isEqualTo(originalBeforePath);
        assertThat(reloadedBefore.getEvidencePhase()).isEqualTo("BEFORE");

        // 12. Synthetic Demo Cases A & B
        Map<String, Object> demo = comparisonService.runSyntheticDemoComparison();
        assertThat(demo.get("dataOrigin")).isEqualTo("SYNTHETIC_DEMO_DATA");
        assertThat(demo.get("persistedToProduction")).isEqualTo(false);
    }

    @Test
    void rbacProtectsEvidenceEndpointsFromCitizensInspectorsAndCrossDistrictReviewers() throws Exception {
        CitizenDevelopmentRequest varanasiReq = seedRequest("Varanasi");
        EvidenceAssessmentDto ev = comparisonService.compareAndRecord(varanasiReq.getId(), null, "usr-inspector-varanasi");

        // Unauthenticated citizen blocked from assessments and synthetic demo
        mockMvc.perform(get("/routing/evidence/requests/" + varanasiReq.getReferenceId() + "/assessments"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/routing/evidence/demo/synthetic-cases"))
                .andExpect(status().isUnauthorized());

        // Authorized inspector can access synthetic demo
        mockMvc.perform(get("/routing/evidence/demo/synthetic-cases")
                        .header("Authorization", "Bearer mock-jwt-inspector-varanasi"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.dataOrigin").value("SYNTHETIC_DEMO_DATA"))
                .andExpect(jsonPath("$.persistedToProduction").value(false));

        // Inspector cannot approve/reject evidence
        mockMvc.perform(post("/routing/evidence/assessments/" + ev.id() + "/decision")
                        .header("Authorization", "Bearer mock-jwt-inspector-varanasi")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVED\"}"))
                .andExpect(status().isForbidden());

        // Cross-district reviewer denied
        assertThatThrownBy(() -> comparisonService.submitReviewerDecision(
                ev.id(), "APPROVED", "ok", "usr-reviewer-gorakhpur", "ROLE_DISTRICT_REVIEWER", "Gorakhpur"
        )).isInstanceOf(AccessDeniedException.class);

        // Authorized Varanasi reviewer succeeds and persists identity + timestamp
        mockMvc.perform(post("/routing/evidence/assessments/" + ev.id() + "/decision")
                        .header("Authorization", "Bearer mock-jwt-reviewer-varanasi")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"ADDITIONAL_EVIDENCE_REQUESTED\",\"notes\":\"Please upload daytime photo\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reviewerDecision").value("ADDITIONAL_EVIDENCE_REQUESTED"))
                .andExpect(jsonPath("$.reviewerActor").value("usr-reviewer-varanasi"))
                .andExpect(jsonPath("$.reviewedAt").isNotEmpty())
                .andExpect(jsonPath("$.additionalEvidenceRequested").value(true));
    }

    private static String sha256Hex(String raw) {
        try {
            byte[] hash = java.security.MessageDigest.getInstance("SHA-256")
                    .digest(raw.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
