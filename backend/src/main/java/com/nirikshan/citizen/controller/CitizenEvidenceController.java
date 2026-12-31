package com.nirikshan.citizen.controller;

import com.nirikshan.citizen.entity.CitizenComplaintPhoto;
import com.nirikshan.citizen.service.CitizenPhotoEvidenceService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
public class CitizenEvidenceController {

    private final CitizenPhotoEvidenceService photoService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository requestRepository;

    public CitizenEvidenceController(CitizenPhotoEvidenceService photoService) {
        this.photoService = photoService;
    }

    private void enforceDistrictScope(String referenceId, Authentication auth) {
        if (auth == null || requestRepository == null) return;
        String role = "ROLE_GUEST";
        for (GrantedAuthority ga : auth.getAuthorities()) {
            if (ga.getAuthority() != null && ga.getAuthority().startsWith("ROLE_")) {
                role = ga.getAuthority();
                break;
            }
        }
        if ("ROLE_DISTRICT_REVIEWER".equals(role) || "ROLE_FIELD_INSPECTOR".equals(role)) {
            String district = auth.getPrincipal() instanceof Jwt jwt ? jwt.getClaimAsString("district") : null;
            if (district != null && !district.isBlank()) {
                var reqOpt = requestRepository.findByReferenceId(referenceId.trim());
                if (reqOpt.isPresent()) {
                    String reqDist = reqOpt.get().getDistrict() != null ? reqOpt.get().getDistrict().trim().toLowerCase() : "";
                    String userDist = district.trim().toLowerCase();
                    if (!reqDist.equals(userDist) && !reqDist.contains(userDist)) {
                        throw new AccessDeniedException("Cross-district photo access denied for " + reqOpt.get().getDistrict());
                    }
                }
            }
        }
    }

    public record PhotoMetaDto(
            UUID id,
            String fileName,
            String contentType,
            long fileSizeBytes,
            boolean gpsAvailable,
            Double latitude,
            Double longitude,
            Double gpsAccuracyMeters,
            String gpsNotice,
            String evidencePhase,
            java.time.OffsetDateTime capturedAt
    ) {}

    @PostMapping(value = "/public/citizen/requests/{referenceId}/photos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> uploadCitizenPhoto(
            @PathVariable String referenceId,
            @RequestHeader("X-Citizen-Tracking-Token") String trackingToken,
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "uploadedBy", required = false) String uploadedBy,
            @RequestParam(value = "latitude", required = false) Double latitude,
            @RequestParam(value = "longitude", required = false) Double longitude,
            @RequestParam(value = "gpsAccuracyMeters", required = false) Double gpsAccuracyMeters,
            @RequestParam(value = "capturedAt", required = false) String capturedAt) {
        try {
            CitizenComplaintPhoto saved = photoService.uploadPhoto(
                    referenceId, trackingToken, file, uploadedBy, latitude, longitude, gpsAccuracyMeters, capturedAt);
            return ResponseEntity.status(HttpStatus.CREATED).body(new PhotoMetaDto(
                    saved.getId(),
                    saved.getFileName(),
                    saved.getContentType(),
                    saved.getFileSizeBytes(),
                    saved.isGpsAvailable(),
                    saved.getLatitude(),
                    saved.getLongitude(),
                    saved.getGpsAccuracyMeters(),
                    saved.isGpsAvailable() ? "GPS coordinates recorded with citizen permission." : "GPS metadata unavailable (submitted without location permission).",
                    saved.getEvidencePhase(),
                    saved.getCapturedAt()
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (org.springframework.security.access.AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Invalid request ownership proof."));
        } catch (IOException e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("message", "Failed to store photo evidence."));
        }
    }

    @GetMapping("/citizen/requests/{referenceId}/photos")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER', 'FIELD_INSPECTOR')")
    public ResponseEntity<List<PhotoMetaDto>> listGovernmentPhotos(
            @PathVariable String referenceId,
            Authentication auth) {
        enforceDistrictScope(referenceId, auth);
        List<PhotoMetaDto> list = photoService.listPhotos(referenceId).stream()
                .map(p -> new PhotoMetaDto(
                        p.getId(), p.getFileName(), p.getContentType(), p.getFileSizeBytes(),
                        p.isGpsAvailable(), p.getLatitude(), p.getLongitude(), p.getGpsAccuracyMeters(),
                        p.isGpsAvailable() ? "GPS coordinates captured" : "GPS metadata unavailable",
                        p.getEvidencePhase(),
                        p.getCapturedAt()
                )).toList();
        return ResponseEntity.ok(list);
    }

    @GetMapping("/citizen/requests/{referenceId}/photos/{photoId}/content")
    @PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER', 'FIELD_INSPECTOR')")
    public ResponseEntity<byte[]> getGovernmentPhotoContent(
            @PathVariable String referenceId,
            @PathVariable UUID photoId,
            Authentication auth) {
        enforceDistrictScope(referenceId, auth);
        try {
            CitizenComplaintPhoto photo = photoService.getPhotoForGovernment(referenceId, photoId);
            byte[] bytes = photoService.loadPhotoBytes(photo);
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_TYPE, photo.getContentType())
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.notFound().build();
        }
    }

    @GetMapping("/public/citizen/requests/{referenceId}/photos/{photoId}/content")
    public ResponseEntity<byte[]> getPhotoContent(
            @PathVariable String referenceId,
            @PathVariable UUID photoId,
            @RequestHeader("X-Citizen-Tracking-Token") String trackingToken) {
        try {
            CitizenComplaintPhoto photo = photoService.getPhotoForRequest(referenceId, photoId, trackingToken);
            byte[] bytes = photoService.loadPhotoBytes(photo);
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_TYPE, photo.getContentType())
                    .body(bytes);
        } catch (Exception e) {
            return ResponseEntity.notFound().build();
        }
    }
}
