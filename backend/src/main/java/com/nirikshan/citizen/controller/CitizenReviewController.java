package com.nirikshan.citizen.controller;

import com.nirikshan.citizen.dto.CitizenDtos.*;
import com.nirikshan.citizen.dto.CitizenDtos.PublicAttachmentDto;
import com.nirikshan.citizen.service.CitizenObservationService;
import com.nirikshan.citizen.service.JanAavashyaktaService;
import com.nirikshan.security.ProjectSecurityService;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Authenticated, jurisdiction-enforced reviewer endpoints for Jan Aavashyakta
 * requests and Citizen Ground Observations.
 */
@RestController
@RequestMapping("/reviewer/citizen")
@PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER')")
public class CitizenReviewController {

    private final JanAavashyaktaService janAavashyaktaService;
    private final CitizenObservationService observationService;
    private final ProjectSecurityService projectSecurityService;

    public CitizenReviewController(
            JanAavashyaktaService janAavashyaktaService,
            CitizenObservationService observationService,
            ProjectSecurityService projectSecurityService) {
        this.janAavashyaktaService = janAavashyaktaService;
        this.observationService = observationService;
        this.projectSecurityService = projectSecurityService;
    }

    @GetMapping("/requests")
    public ResponseEntity<Page<PublicRequestDto>> listRequests(
            Authentication authentication,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        return ResponseEntity.ok(janAavashyaktaService.listForReviewer(scope, status, page, size));
    }

    @PostMapping("/requests/{requestId}/decision")
    public ResponseEntity<PublicRequestDto> reviewRequest(
            Authentication authentication,
            @PathVariable UUID requestId,
            @Valid @RequestBody ReviewerDecisionDto dto) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        return ResponseEntity.ok(
                janAavashyaktaService.reviewRequest(requestId, scope, authentication.getName(), dto)
        );
    }

    @PostMapping("/requests/{requestId}/verification")
    public ResponseEntity<Void> recordVerification(
            Authentication authentication,
            @PathVariable UUID requestId,
            @Valid @RequestBody RequestVerificationInputDto dto) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        janAavashyaktaService.recordVerification(requestId, scope, authentication.getName(), dto);
        return ResponseEntity.ok().build();
    }

    @GetMapping("/observations")
    public ResponseEntity<Page<ReviewerObservationViewDto>> listObservations(
            Authentication authentication,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        return ResponseEntity.ok(observationService.listForReviewer(scope, status, page, size));
    }

    @GetMapping("/observations/{observationId}/attachments")
    public ResponseEntity<java.util.List<PublicAttachmentDto>> listObservationAttachments(
            Authentication authentication,
            @PathVariable UUID observationId) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        return ResponseEntity.ok(observationService.listAttachmentsForReviewer(observationId, scope));
    }

    @GetMapping("/observations/{observationId}/attachments/{attachmentId}/file")
    public ResponseEntity<byte[]> downloadObservationAttachment(
            Authentication authentication,
            @PathVariable UUID observationId,
            @PathVariable UUID attachmentId) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        var file = observationService.loadAttachmentFileForReviewer(observationId, attachmentId, scope);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + file.filename() + "\"")
                .contentType(MediaType.parseMediaType(file.mimeType()))
                .body(file.bytes());
    }

    @PostMapping("/observations/{observationId}/decision")
    public ResponseEntity<ReviewerObservationViewDto> reviewObservation(
            Authentication authentication,
            @PathVariable UUID observationId,
            @Valid @RequestBody ObservationReviewDecisionDto dto) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveCallerScope(authentication);
        return ResponseEntity.ok(
                observationService.reviewObservation(observationId, scope, authentication.getName(), dto)
        );
    }
}
