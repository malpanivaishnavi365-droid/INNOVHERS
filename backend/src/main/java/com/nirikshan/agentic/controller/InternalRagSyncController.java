package com.nirikshan.agentic.controller;

import com.nirikshan.agentic.service.RagVectorPersistenceService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Map;

/**
 * Internal service-to-service sync endpoint for FastAPI AI Service persistent RAG hydration.
 * Strictly protected by X-Nirikshan-Internal-Key; returns 403 Forbidden to citizens and anonymous callers.
 */
@RestController
@RequestMapping("/internal/rag")
public class InternalRagSyncController {

    private final RagVectorPersistenceService ragVectorService;
    private final JdbcTemplate jdbcTemplate;
    private final String expectedKey;

    public InternalRagSyncController(
            RagVectorPersistenceService ragVectorService,
            JdbcTemplate jdbcTemplate,
            @Value("${nirikshan.internal.rag-sync-key:nirikshan-local-rag-sync}") String expectedKey) {
        this.ragVectorService = ragVectorService;
        this.jdbcTemplate = jdbcTemplate;
        this.expectedKey = expectedKey;
    }

    @GetMapping("/cases")
    public ResponseEntity<Map<String, Object>> getPersistedCases(
            @RequestHeader(value = "X-Nirikshan-Internal-Key", required = false) String providedKey,
            @RequestParam(defaultValue = "900") int limit) {
        if (!isAuthorizedKey(providedKey)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        return ResponseEntity.ok(ragVectorService.getPersistedCasesForRag(limit));
    }

    @GetMapping("/reference-metadata")
    public ResponseEntity<Map<String, Object>> getActiveReferenceMetadata(
            @RequestHeader(value = "X-Nirikshan-Internal-Key", required = false) String providedKey) {
        if (!isAuthorizedKey(providedKey)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        List<Map<String, Object>> categories = jdbcTemplate.queryForList(
                """
                SELECT category_id, category_name AS category, subcategory,
                       department_code AS responsible_department_id,
                       sla_days, sensitive, identity_hiding, default_priority,
                       auto_resolution_allowed, default_assignee, policy_note, dataset_version
                FROM grievance_category_registry
                WHERE active = TRUE
                ORDER BY category_id
                """
        );
        List<Map<String, Object>> departments = jdbcTemplate.queryForList(
                """
                SELECT code AS department_id, name AS department_name, service_scope,
                       jurisdiction_type, jurisdiction_mapping, contact_email_demo,
                       contact_channel, mock_webhook_id, is_real_contact, notes
                FROM departments
                WHERE active = TRUE
                ORDER BY code
                """
        );
        return ResponseEntity.ok(Map.of(
                "categories", categories,
                "departments", departments
        ));
    }

    private boolean isAuthorizedKey(String providedKey) {
        if (providedKey == null || expectedKey == null || expectedKey.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                providedKey.trim().getBytes(StandardCharsets.UTF_8),
                expectedKey.trim().getBytes(StandardCharsets.UTF_8)
        );
    }
}
