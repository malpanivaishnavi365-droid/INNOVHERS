package com.nirikshan.agentic.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Proxies public conversational voice assistant and neural TTS requests to ai-service
 * so frontend clients never need direct access to ai-service or API keys.
 */
@Service
public class VoiceConversationService {

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    @Value("${nirikshan.ai-service.base-url:${AI_SERVICE_BASE_URL:http://localhost:8000}}")
    private String aiServiceBaseUrl;

    public VoiceConversationService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public JsonNode synthesizeSpeech(Map<String, Object> requestBody) {
        try {
            String base = aiServiceBaseUrl.replaceAll("/+$", "");
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/api/v1/ai/agents/tts"))
                    .timeout(Duration.ofSeconds(25))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(requestBody)))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                return objectMapper.readTree(resp.body());
            }
            return errorNode("TTS_FAILED", "AI speech service returned HTTP " + resp.statusCode());
        } catch (Exception e) {
            return errorNode("TTS_FAILED", "Could not reach AI speech service: " + e.getMessage());
        }
    }

    public JsonNode processConversationTurn(Map<String, Object> requestBody) {
        try {
            String base = aiServiceBaseUrl.replaceAll("/+$", "");
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/api/v1/ai/agents/voice-conversation/turn"))
                    .timeout(Duration.ofSeconds(35))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(requestBody)))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                return objectMapper.readTree(resp.body());
            }
            throw new IllegalStateException("Conversational AI service returned HTTP " + resp.statusCode());
        } catch (Exception e) {
            throw new IllegalStateException("Conversational AI assistant service unavailable: " + e.getMessage(), e);
        }
    }

    private JsonNode errorNode(String status, String error) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("status", status);
        map.put("audioBase64", null);
        map.put("byteLength", 0);
        map.put("provider", "edge-tts-neural");
        map.put("error", error);
        return objectMapper.valueToTree(map);
    }
}
