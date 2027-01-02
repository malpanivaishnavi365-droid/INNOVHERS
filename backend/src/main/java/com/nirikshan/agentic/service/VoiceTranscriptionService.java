package com.nirikshan.agentic.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.security.adversarial.AdversarialInputGuard;
import com.nirikshan.security.adversarial.AdversarialInputGuard.InspectionResult;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;

@Service
public class VoiceTranscriptionService {

    private static final int MAX_AUDIO_BYTES = 10 * 1024 * 1024;
    private static final Set<String> SUPPORTED_MIME_TYPES = Set.of(
            "audio/webm", "audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3",
            "audio/ogg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/flac"
    );

    private final ObjectMapper objectMapper;
    private final AdversarialInputGuard adversarialInputGuard;
    private final HttpClient httpClient;

    @Value("${GEMINI_API_KEY:}")
    private String geminiApiKey;

    @Value("${GEMINI_STT_MODEL:${GEMINI_MODEL:gemini-flash-lite-latest}}")
    private String geminiModel;

    @Value("${nirikshan.ai-service.base-url:${AI_SERVICE_BASE_URL:http://localhost:8000}}")
    private String aiServiceBaseUrl;

    public VoiceTranscriptionService(ObjectMapper objectMapper, AdversarialInputGuard adversarialInputGuard) {
        this.objectMapper = objectMapper;
        this.adversarialInputGuard = adversarialInputGuard;
        this.httpClient = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public record TranscribeRequest(
            String audioBase64,
            String mimeType,
            String preferredLanguage,
            Integer durationSeconds
    ) {}

    public record TranscribeResponse(
            String traceId,
            String status,
            String transcript,
            String detectedLanguage,
            String audioReferenceId,
            String mimeType,
            int byteLength,
            String provider,
            String model,
            long latencyMs,
            boolean usedFallback,
            String message,
            String error
    ) {}

    public TranscribeResponse transcribe(TranscribeRequest req) {
        long start = System.currentTimeMillis();
        String traceId = "trace-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        String audioRef = "AUD-" + UUID.randomUUID().toString().replace("-", "").substring(0, 10).toUpperCase(Locale.ROOT);

        String baseMime = req.mimeType() == null ? "audio/webm" : req.mimeType().split(";")[0].trim().toLowerCase(Locale.ROOT);
        if (!SUPPORTED_MIME_TYPES.contains(baseMime)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported audio format '" + baseMime + "'.");
        }

        String b64 = req.audioBase64() == null ? "" : req.audioBase64().trim();
        if (b64.startsWith("data:") && b64.contains(",")) {
            b64 = b64.substring(b64.indexOf(',') + 1);
        }
        if (b64.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recorded audio payload is empty.");
        }

        byte[] audioBytes;
        try {
            audioBytes = Base64.getDecoder().decode(b64);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid base64 audio payload.");
        }
        if (audioBytes.length == 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recorded audio payload is empty.");
        }
        if (audioBytes.length > MAX_AUDIO_BYTES) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Audio exceeds maximum allowed size (10 MB).");
        }

        String langHint = (req.preferredLanguage() != null && !req.preferredLanguage().isBlank())
                ? req.preferredLanguage().trim().toLowerCase(Locale.ROOT)
                : "en";

        String apiKey = geminiApiKey != null ? geminiApiKey.trim() : "";
        if (apiKey.isEmpty()) {
            apiKey = Optional.ofNullable(System.getenv("GEMINI_API_KEY")).orElse("").trim();
        }
        if (apiKey.isEmpty()) {
            String aiError = null;
            try {
                String base = (aiServiceBaseUrl == null || aiServiceBaseUrl.isBlank())
                        ? "http://localhost:8000"
                        : aiServiceBaseUrl.replaceAll("/+$", "");
                Map<String, Object> forwardPayload = new LinkedHashMap<>();
                forwardPayload.put("audioBase64", b64);
                forwardPayload.put("mimeType", baseMime);
                forwardPayload.put("preferredLanguage", langHint);
                if (req.durationSeconds() != null) {
                    forwardPayload.put("durationSeconds", req.durationSeconds());
                }
                HttpRequest aiReq = HttpRequest.newBuilder()
                        .uri(URI.create(base + "/api/v1/ai/agents/transcribe"))
                        .timeout(Duration.ofSeconds(30))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(forwardPayload)))
                        .build();
                HttpResponse<String> aiResp = httpClient.send(aiReq, HttpResponse.BodyHandlers.ofString());
                if (aiResp.statusCode() >= 200 && aiResp.statusCode() < 300) {
                    return objectMapper.readValue(aiResp.body(), TranscribeResponse.class);
                }
                aiError = "AI service returned HTTP " + aiResp.statusCode();
            } catch (Exception ex) {
                aiError = "AI service unreachable: " + ex.getClass().getSimpleName();
            }
            return new TranscribeResponse(
                    traceId, "PROVIDER_UNAVAILABLE", null, langHint, audioRef, baseMime, audioBytes.length,
                    "backend-gemini", geminiModel, System.currentTimeMillis() - start, true,
                    "Speech-to-text provider is not configured on the server (missing GEMINI_API_KEY). Play back your clip or type your complaint below.",
                    aiError != null ? "Missing GEMINI_API_KEY (" + aiError + ")" : "Missing GEMINI_API_KEY"
            );
        }

        String model = (geminiModel == null || geminiModel.isBlank()) ? "gemini-flash-lite-latest" : geminiModel.trim();
        try {
            String prompt = "Transcribe the citizen's spoken civic complaint verbatim in its original spoken language "
                    + "(Marathi 'mr', Hindi 'hi', or English 'en'). Do not translate across languages. "
                    + "CRITICAL SCRIPT RULE: "
                    + "If the speech is Marathi ('mr'), write the transcript strictly in Marathi Devanagari script, NEVER in Roman transliteration. "
                    + "If the speech is Hindi ('hi'), write the transcript strictly in Hindi Devanagari script, NEVER in Roman/Hinglish. "
                    + "If the speech is English ('en'), write the transcript in standard English. "
                    + "If no human speech is audible, or audio is silent/noise/unintelligible, DO NOT invent or guess a complaint — "
                    + "return {\"transcript\": \"\", \"detectedLanguage\": \"" + langHint + "\"}. "
                    + "Language hint from UI selector: " + langHint + ". "
                    + "Return strictly JSON: {\"transcript\": \"...\", \"detectedLanguage\": \"mr|hi|en\"}.";

            Map<String, Object> bodyMap = Map.of(
                    "contents", List.of(Map.of(
                            "parts", List.of(
                                    Map.of("text", prompt),
                                    Map.of("inlineData", Map.of(
                                            "mimeType", baseMime,
                                            "data", Base64.getEncoder().encodeToString(audioBytes)
                                    ))
                            )
                    )),
                    "generationConfig", Map.of(
                            "temperature", 0.0,
                            "responseMimeType", "application/json"
                    )
            );

            String url = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + apiKey;
            HttpRequest httpRequest = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(25))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(bodyMap)))
                    .build();

            HttpResponse<String> response = httpClient.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            long elapsed = System.currentTimeMillis() - start;

            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                return new TranscribeResponse(
                        traceId, "TRANSCRIPTION_FAILED", null, langHint, audioRef, baseMime, audioBytes.length,
                        "gemini", model, elapsed, true,
                        "Audio was recorded, but transcription service returned HTTP " + response.statusCode() + ". Retry transcription or type below.",
                        "HTTP " + response.statusCode()
                );
            }

            JsonNode root = objectMapper.readTree(response.body());
            String rawText = root.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("");
            String cleaned = rawText.trim();
            if (cleaned.startsWith("```")) {
                cleaned = cleaned.replaceAll("^```(?:json)?\\s*", "").replaceAll("\\s*```$", "").trim();
            }
            JsonNode parsed = objectMapper.readTree(cleaned);
            String transcript = parsed.path("transcript").asText("").trim();
            String detectedLang = parsed.path("detectedLanguage").asText(langHint).trim().toLowerCase(Locale.ROOT);
            if (!Set.of("mr", "hi", "en").contains(detectedLang)) {
                detectedLang = langHint;
            }

            if (transcript.isEmpty()) {
                return new TranscribeResponse(
                        traceId, "TRANSCRIPTION_FAILED", null, detectedLang, audioRef, baseMime, audioBytes.length,
                        "gemini", model, elapsed, true,
                        "No speech was detected in the recorded audio. Check your microphone and speak clearly, or type below.",
                        "Empty transcript"
                );
            }

            InspectionResult sec = adversarialInputGuard.inspect(transcript, "VOICE_STT");
            if ("BLOCKED".equalsIgnoreCase(sec.outcome())) {
                return new TranscribeResponse(
                        traceId, "TRANSCRIPTION_FAILED", null, detectedLang, audioRef, baseMime, audioBytes.length,
                        "gemini", model, elapsed, true,
                        "Audio transcript contained only disallowed instructions and could not be processed as a civic complaint.",
                        "Blocked by security guard"
                );
            }
            String safeTranscript = sec.sanitizedText() != null ? sec.sanitizedText() : transcript;
            return new TranscribeResponse(
                    traceId, "TRANSCRIBED", safeTranscript, detectedLang, audioRef, baseMime, audioBytes.length,
                    "gemini", model, elapsed, false,
                    "Transcribed " + audioBytes.length + " bytes (" + baseMime + ") via Gemini (" + model + ").",
                    null
            );
        } catch (Exception ex) {
            long elapsed = System.currentTimeMillis() - start;
            return new TranscribeResponse(
                    traceId, "TRANSCRIPTION_FAILED", null, langHint, audioRef, baseMime, audioBytes.length,
                    "gemini", model, elapsed, true,
                    "Audio was recorded, but automatic transcription failed or timed out. Retry transcription or type below.",
                    ex.getClass().getSimpleName() + ": " + String.valueOf(ex.getMessage())
            );
        }
    }
}
