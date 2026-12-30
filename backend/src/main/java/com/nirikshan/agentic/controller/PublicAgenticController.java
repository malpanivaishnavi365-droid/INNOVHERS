package com.nirikshan.agentic.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.nirikshan.agentic.entity.CitizenDisputeRecord;
import com.nirikshan.agentic.service.AgenticGovernanceService;
import com.nirikshan.agentic.service.AgenticGovernanceService.ConfirmIntakeDto;
import com.nirikshan.agentic.service.AgenticGovernanceService.ConfirmIntakeResult;
import com.nirikshan.agentic.service.AgenticGovernanceService.DisputeCreateDto;
import com.nirikshan.agentic.service.AgenticGovernanceService.ResolutionConfirmDto;
import com.nirikshan.agentic.service.AgenticGovernanceService.ResolutionConfirmResult;
import com.nirikshan.agentic.service.AgenticGovernanceService.SanitizedTraceDto;
import com.nirikshan.agentic.service.PublicDisputeRateLimiter;
import com.nirikshan.agentic.service.VoiceConversationService;
import com.nirikshan.agentic.service.VoiceTranscriptionService;
import com.nirikshan.agentic.service.VoiceTranscriptionService.TranscribeRequest;
import com.nirikshan.agentic.service.VoiceTranscriptionService.TranscribeResponse;
import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * Public endpoints for citizen dispute reopening and sanitized agent observability traces.
 * Strictly excludes PII, auth tokens, and internal VPS/DCI data.
 */
@RestController
@RequestMapping("/public/agentic")
public class PublicAgenticController {

    private final AgenticGovernanceService service;
    private final PublicDisputeRateLimiter disputeRateLimiter;
    private final VoiceTranscriptionService voiceTranscriptionService;
    private final VoiceConversationService voiceConversationService;

    public PublicAgenticController(
            AgenticGovernanceService service,
            PublicDisputeRateLimiter disputeRateLimiter,
            VoiceTranscriptionService voiceTranscriptionService,
            VoiceConversationService voiceConversationService) {
        this.service = service;
        this.disputeRateLimiter = disputeRateLimiter;
        this.voiceTranscriptionService = voiceTranscriptionService;
        this.voiceConversationService = voiceConversationService;
    }

    @PostMapping("/transcribe")
    public ResponseEntity<TranscribeResponse> transcribeCitizenVoice(@RequestBody TranscribeRequest dto) {
        return ResponseEntity.ok(voiceTranscriptionService.transcribe(dto));
    }

    @PostMapping("/tts")
    public ResponseEntity<JsonNode> synthesizeAssistantVoice(@RequestBody Map<String, Object> dto) {
        return ResponseEntity.ok(voiceConversationService.synthesizeSpeech(dto));
    }

    @PostMapping("/voice-conversation/turn")
    public ResponseEntity<JsonNode> runVoiceConversationTurn(@RequestBody Map<String, Object> dto) {
        return ResponseEntity.ok(voiceConversationService.processConversationTurn(dto));
    }

    @PostMapping("/disputes")
    public ResponseEntity<CitizenDisputeRecord> submitDispute(
            @Valid @RequestBody DisputeCreateDto dto, HttpServletRequest request) {
        if (!disputeRateLimiter.allow(request.getRemoteAddr(), dto.targetReferenceId())) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).build();
        }
        try {
            return ResponseEntity.status(HttpStatus.CREATED).body(service.submitDisputeAndReopen(dto));
        } catch (IllegalStateException | DataIntegrityViolationException conflict) {
            return ResponseEntity.status(HttpStatus.CONFLICT).build();
        }
    }

    @PostMapping("/confirm-intake")
    public ResponseEntity<ConfirmIntakeResult> confirmIntakeAndRoute(@Valid @RequestBody ConfirmIntakeDto dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.confirmVoiceIntakeAndRoute(dto));
    }

    @GetMapping("/observability")
    public ResponseEntity<Map<String, List<SanitizedTraceDto>>> getSanitizedObservability(
            @RequestParam(defaultValue = "30") int limit) {
        return ResponseEntity.ok(Map.of("traces", service.getSanitizedObservabilityTraces(limit)));
    }

    @GetMapping("/observability/traces/{traceId}")
    public ResponseEntity<Map<String, Object>> getSanitizedTraceById(@PathVariable String traceId) {
        return ResponseEntity.ok(service.getSanitizedTraceById(traceId));
    }

    @PostMapping("/complaints/{referenceId}/confirm-resolution")
    public ResponseEntity<ResolutionConfirmResult> confirmCitizenResolution(
            @PathVariable String referenceId,
            @Valid @RequestBody ResolutionConfirmDto dto) {
        return ResponseEntity.ok(service.confirmCitizenResolution(referenceId, dto));
    }

    @GetMapping("/complaints/{referenceId}/notifications")
    public ResponseEntity<Map<String, Object>> getComplaintSimulatedNotifications(
            @PathVariable String referenceId) {
        return ResponseEntity.ok(Map.of(
                "referenceId", referenceId,
                "notifications", service.getSimulatedNotifications(referenceId)
        ));
    }
}
