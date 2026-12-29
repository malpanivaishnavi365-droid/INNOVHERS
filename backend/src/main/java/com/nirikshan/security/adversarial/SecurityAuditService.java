package com.nirikshan.security.adversarial;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Persists and queries Extension 02 security audit events without storing
 * sensitive complaint text, passwords, tokens, or citizen PII.
 */
@Service
public class SecurityAuditService {

    public record SecurityAuditEventDto(
            UUID eventId,
            OffsetDateTime createdAt,
            String attackCategory,
            String severity,
            String sourceChannel,
            String detectionOutcome,
            String grievanceReference,
            String attemptedAction,
            String authorizationDecision,
            String principalId,
            String principalRole,
            String sanitizedExplanation
    ) {}

    private final JdbcTemplate jdbcTemplate;

    public SecurityAuditService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public UUID recordSecurityEvent(
            String attackCategory,
            String severity,
            String sourceChannel,
            String detectionOutcome,
            String grievanceReference,
            String attemptedAction,
            String authorizationDecision,
            String principalId,
            String principalRole,
            String rawExplanation,
            String rawEvidenceForHash) {
        UUID eventId = UUID.randomUUID();
        String safeExplanation = AdversarialInputGuard.maskPii(rawExplanation != null ? rawExplanation : "Security policy event");
        if (safeExplanation.length() > 500) {
            safeExplanation = safeExplanation.substring(0, 500);
        }
        String hash = rawEvidenceForHash != null ? sha256(rawEvidenceForHash) : null;

        jdbcTemplate.update(
                """
                INSERT INTO security_audit_events (
                    event_id, attack_category, severity, source_channel, detection_outcome,
                    grievance_reference, attempted_action, authorization_decision,
                    principal_id, principal_role, sanitized_explanation, evidence_hash
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                eventId,
                truncate(attackCategory, 128),
                truncate(severity, 24),
                truncate(sourceChannel, 64),
                truncate(detectionOutcome, 32),
                truncate(grievanceReference, 64),
                truncate(attemptedAction, 128),
                truncate(authorizationDecision, 32),
                truncate(principalId != null ? principalId : "ANONYMOUS", 120),
                truncate(principalRole != null ? principalRole : "ROLE_GUEST", 64),
                safeExplanation,
                hash
        );
        return eventId;
    }

    public List<SecurityAuditEventDto> listRecentEvents(int limit) {
        int clamped = Math.min(Math.max(limit, 1), 200);
        return jdbcTemplate.queryForList(
                "SELECT * FROM security_audit_events ORDER BY created_at DESC LIMIT ?",
                clamped
        ).stream().map(this::mapRow).toList();
    }

    private SecurityAuditEventDto mapRow(Map<String, Object> r) {
        OffsetDateTime createdAt = null;
        Object rawTs = r.get("created_at");
        if (rawTs instanceof OffsetDateTime odt) createdAt = odt;
        else if (rawTs instanceof Timestamp ts) createdAt = ts.toInstant().atOffset(ZoneOffset.UTC);

        return new SecurityAuditEventDto(
                (UUID) r.get("event_id"),
                createdAt,
                str(r.get("attack_category")),
                str(r.get("severity")),
                str(r.get("source_channel")),
                str(r.get("detection_outcome")),
                r.get("grievance_reference") != null ? str(r.get("grievance_reference")) : null,
                r.get("attempted_action") != null ? str(r.get("attempted_action")) : null,
                str(r.get("authorization_decision")),
                str(r.get("principal_id")),
                str(r.get("principal_role")),
                AdversarialInputGuard.maskPii(str(r.get("sanitized_explanation")))
        );
    }

    private static String sha256(String raw) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            return null;
        }
    }

    private static String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }
}
