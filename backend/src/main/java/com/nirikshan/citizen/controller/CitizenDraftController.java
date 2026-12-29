package com.nirikshan.citizen.controller;

import com.nirikshan.citizen.service.CitizenDraftService;
import com.nirikshan.citizen.service.CitizenDraftService.DraftDto;
import com.nirikshan.citizen.service.CitizenDraftService.DraftPayload;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/public/citizen/drafts")
public class CitizenDraftController {

    private final CitizenDraftService draftService;

    public CitizenDraftController(CitizenDraftService draftService) {
        this.draftService = draftService;
    }

    @GetMapping
    public ResponseEntity<?> listMyDrafts(
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken) {
        try {
            List<DraftDto> drafts = draftService.listMyDrafts(citizenToken);
            return ResponseEntity.ok(drafts);
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", e.getMessage()));
        }
    }

    @GetMapping("/{draftId}")
    public ResponseEntity<?> getMyDraft(
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken,
            @PathVariable UUID draftId) {
        try {
            return ResponseEntity.ok(draftService.getMyDraft(citizenToken, draftId));
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping
    public ResponseEntity<?> saveDraft(
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken,
            @RequestBody DraftPayload payload) {
        try {
            return ResponseEntity.ok(draftService.saveOrUpdateDraft(citizenToken, null, payload));
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }
    }

    @PutMapping("/{draftId}")
    public ResponseEntity<?> updateDraft(
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken,
            @PathVariable UUID draftId,
            @RequestBody DraftPayload payload) {
        try {
            return ResponseEntity.ok(draftService.saveOrUpdateDraft(citizenToken, draftId, payload));
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }
    }

    @DeleteMapping("/{draftId}")
    public ResponseEntity<?> deleteDraft(
            @RequestHeader(value = "X-Citizen-Token", required = false) String citizenToken,
            @PathVariable UUID draftId) {
        try {
            draftService.deleteMyDraft(citizenToken, draftId);
            return ResponseEntity.noContent().build();
        } catch (AccessDeniedException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }
    }
}
