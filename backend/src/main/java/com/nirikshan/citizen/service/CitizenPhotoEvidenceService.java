package com.nirikshan.citizen.service;

import com.nirikshan.citizen.entity.CitizenComplaintPhoto;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenComplaintPhotoRepository;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.nio.charset.StandardCharsets;

@Service
public class CitizenPhotoEvidenceService {

    private static final long MAX_FILE_BYTES = 5 * 1024 * 1024;
    private static final Set<String> ALLOWED_TYPES = Set.of("image/jpeg", "image/jpg", "image/png", "image/webp");

    private final CitizenDevelopmentRequestRepository requestRepository;
    private final CitizenComplaintPhotoRepository photoRepository;
    private final Path storageRoot;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nirikshan.security.adversarial.AdversarialInputGuard adversarialInputGuard;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nirikshan.security.adversarial.SecurityAuditService securityAuditService;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ImageForensicsExtractor forensicsExtractor;

    public CitizenPhotoEvidenceService(
            CitizenDevelopmentRequestRepository requestRepository,
            CitizenComplaintPhotoRepository photoRepository,
            @Value("${nirikshan.uploads.citizen-evidence-dir:./uploads/citizen-evidence}") String storageDir) {
        this.requestRepository = requestRepository;
        this.photoRepository = photoRepository;
        this.storageRoot = Paths.get(storageDir).toAbsolutePath().normalize();
    }

    @Transactional
    public CitizenComplaintPhoto uploadPhoto(
            String referenceId,
            String trackingToken,
            MultipartFile file,
            String uploadedBy,
            Double latitude,
            Double longitude,
            Double gpsAccuracyMeters,
            String capturedAtIso) throws IOException {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint reference not found: " + referenceId));
        verifyOwnership(req, trackingToken);
        return storePhoto(req, file, uploadedBy, latitude, longitude, gpsAccuracyMeters, capturedAtIso, "BEFORE");
    }

    @Transactional
    public CitizenComplaintPhoto uploadAuthorizedPhoto(
            UUID requestId,
            MultipartFile file,
            String uploadedBy,
            Double latitude,
            Double longitude,
            Double gpsAccuracyMeters,
            String capturedAtIso) throws IOException {
        CitizenDevelopmentRequest req = requestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Complaint not found: " + requestId));
        return storePhoto(req, file, uploadedBy, latitude, longitude, gpsAccuracyMeters, capturedAtIso, "AFTER");
    }

    private CitizenComplaintPhoto storePhoto(
            CitizenDevelopmentRequest req,
            MultipartFile file,
            String uploadedBy,
            Double latitude,
            Double longitude,
            Double gpsAccuracyMeters,
            String capturedAtIso,
            String evidencePhase) throws IOException {

        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Image file must not be empty.");
        }
        if (file.getSize() > MAX_FILE_BYTES) {
            throw new IllegalArgumentException("Image exceeds maximum allowed size of 5 MB.");
        }
        String contentType = file.getContentType() != null ? file.getContentType().toLowerCase() : "";
        if (!ALLOWED_TYPES.contains(contentType)) {
            throw new IllegalArgumentException("Unsupported image format. Allowed: JPEG, PNG, WEBP.");
        }
        String originalName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "upload.jpg";
        if (originalName.contains("..") || originalName.contains("/") || originalName.contains("\\")) {
            throw new IllegalArgumentException("Invalid file name.");
        }
        if (adversarialInputGuard != null) {
            var nameCheck = adversarialInputGuard.inspect(originalName.replace('_', ' '), "UPLOAD_FILENAME", 255);
            if (!"SAFE".equals(nameCheck.outcome())) {
                if (securityAuditService != null) {
                    securityAuditService.recordSecurityEvent(
                            String.join(",", nameCheck.attackCategories()),
                            nameCheck.severity(),
                            "UPLOAD_FILENAME",
                            "BLOCKED",
                            req.getReferenceId(),
                            "MALICIOUS_UPLOAD_METADATA",
                            "DENY",
                            uploadedBy,
                            "CITIZEN_OR_OFFICER",
                            nameCheck.sanitizedExplanation(),
                            originalName
                    );
                }
                throw new IllegalArgumentException("Uploaded file metadata failed security validation.");
            }
        }

        byte[] bytes = file.getBytes();
        String checksum = sha256(bytes);

        // Validate that bytes decode as a real image (reject spoofed Content-Type or malformed files)
        ImageForensicsExtractor extractor = this.forensicsExtractor != null ? this.forensicsExtractor : new ImageForensicsExtractor();
        var forensics = extractor.extract(bytes);
        if (forensics.width() == null || forensics.height() == null || forensics.width() <= 0 || forensics.height() <= 0) {
            throw new IllegalArgumentException("Uploaded file is not a valid readable image.");
        }

        // Idempotent retry protection: deduplicate identical upload within the SAME evidence phase
        // (keeps cross-phase BEFORE-reused-as-AFTER detection intact for Extension 04 anti-spoofing!)
        String normalizedPhase = evidencePhase != null ? evidencePhase : "BEFORE";
        List<CitizenComplaintPhoto> existingForReq = photoRepository.findByRequestIdOrderByCreatedAtDesc(req.getId());
        for (CitizenComplaintPhoto existing : existingForReq) {
            if (normalizedPhase.equalsIgnoreCase(existing.getEvidencePhase())
                    && checksum.equalsIgnoreCase(existing.getSha256Checksum())) {
                return existing;
            }
        }

        String ext = contentType.contains("png") ? ".png" : (contentType.contains("webp") ? ".webp" : ".jpg");
        UUID photoId = UUID.randomUUID();
        Path targetDir = storageRoot.resolve(req.getReferenceId()).normalize();
        if (!targetDir.startsWith(storageRoot)) {
            throw new SecurityException("Invalid storage path.");
        }
        Files.createDirectories(targetDir);
        Path targetFile = targetDir.resolve(photoId + ext).normalize();
        Files.write(targetFile, bytes);

        CitizenComplaintPhoto entity = new CitizenComplaintPhoto();
        entity.setId(photoId);
        entity.setRequestId(req.getId());
        entity.setUploadedBy(uploadedBy != null && !uploadedBy.isBlank() ? uploadedBy : "CITIZEN");
        entity.setFileName(file.getOriginalFilename() != null ? file.getOriginalFilename() : photoId + ext);
        entity.setContentType(contentType);
        entity.setFileSizeBytes(bytes.length);
        entity.setStoragePath(targetFile.toString());
        entity.setSha256Checksum(checksum);
        boolean hasGps = latitude != null && longitude != null;
        entity.setLatitude(hasGps ? latitude : null);
        entity.setLongitude(hasGps ? longitude : null);
        entity.setGpsAccuracyMeters(hasGps ? gpsAccuracyMeters : null);
        entity.setGpsAvailable(hasGps);
        entity.setEvidencePhase(normalizedPhase);

        entity.setImageWidth(forensics.width());
        entity.setImageHeight(forensics.height());
        entity.setPerceptualHash(forensics.perceptualHash());
        entity.setCropSignature(forensics.cropSignature());
        entity.setBlurScore(forensics.blurScore());
        entity.setBrightnessScore(forensics.brightnessScore());

        if (capturedAtIso != null && !capturedAtIso.isBlank()) {
            try {
                entity.setCapturedAt(OffsetDateTime.parse(capturedAtIso));
                entity.setExifTimestampPresent(true);
            } catch (Exception ignored) {
                entity.setCapturedAt(null);
                entity.setExifTimestampPresent(false);
            }
        } else {
            entity.setCapturedAt(null);
            entity.setExifTimestampPresent(false);
        }
        return photoRepository.save(entity);
    }

    @Transactional(readOnly = true)
    public List<CitizenComplaintPhoto> listPhotos(String referenceId) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Complaint reference not found: " + referenceId));
        return photoRepository.findByRequestIdOrderByCreatedAtDesc(req.getId());
    }

    @Transactional(readOnly = true)
    public CitizenComplaintPhoto getPhotoForRequest(String referenceId, UUID photoId, String trackingToken) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Photo not found."));
        verifyOwnership(req, trackingToken);
        return photoRepository.findByIdAndRequestId(photoId, req.getId())
                .orElseThrow(() -> new IllegalArgumentException("Photo not found."));
    }

    @Transactional(readOnly = true)
    public CitizenComplaintPhoto getPhotoForGovernment(String referenceId, UUID photoId) {
        CitizenDevelopmentRequest req = requestRepository.findByReferenceId(referenceId.trim())
                .orElseThrow(() -> new IllegalArgumentException("Photo not found."));
        return photoRepository.findByIdAndRequestId(photoId, req.getId())
                .orElseThrow(() -> new IllegalArgumentException("Photo not found."));
    }

    private static void verifyOwnership(CitizenDevelopmentRequest req, String token) {
        if (token == null || token.isBlank()) {
            throw new org.springframework.security.access.AccessDeniedException("Invalid request ownership proof.");
        }
        byte[] expected = req.getTrackingTokenHash().getBytes(StandardCharsets.US_ASCII);
        byte[] actual = sha256(token.trim()).getBytes(StandardCharsets.US_ASCII);
        if (!MessageDigest.isEqual(expected, actual)) {
            throw new org.springframework.security.access.AccessDeniedException("Invalid request ownership proof.");
        }
    }

    public byte[] loadPhotoBytes(CitizenComplaintPhoto photo) throws IOException {
        Path p = Paths.get(photo.getStoragePath()).normalize();
        if (!p.startsWith(storageRoot) || !Files.exists(p)) {
            throw new IOException("Stored photo file unavailable.");
        }
        return Files.readAllBytes(p);
    }

    private static String sha256(byte[] data) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(data);
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 failure", e);
        }
    }

    private static String sha256(String value) {
        return sha256(value.getBytes(StandardCharsets.UTF_8));
    }
}
