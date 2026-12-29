package com.nirikshan.agentic.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Records simulated department notification dispatches against department_directory.csv
 * mock webhooks and demo channels. Never sends real emails, WhatsApp messages, or external webhooks.
 */
@Service
public class SimulatedDepartmentNotificationService {

    private static final Logger log = LoggerFactory.getLogger(SimulatedDepartmentNotificationService.class);
    private final JdbcTemplate jdbcTemplate;

    public SimulatedDepartmentNotificationService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Transactional
    public Map<String, Object> dispatchSimulatedNotification(
            String referenceId,
            String departmentCode,
            String eventType,
            String payloadSummary) {
        if (referenceId == null || referenceId.isBlank() || departmentCode == null || departmentCode.isBlank()) {
            return Map.of("dispatched", false, "reason", "Missing referenceId or departmentCode");
        }

        List<Map<String, Object>> deptRows = jdbcTemplate.queryForList(
                """
                SELECT code, name, mock_webhook_id, contact_channel, contact_email_demo
                FROM departments
                WHERE code = ?
                """,
                departmentCode
        );
        if (deptRows.isEmpty()) {
            return Map.of("dispatched", false, "reason", "Department not found: " + departmentCode);
        }

        Map<String, Object> dept = deptRows.get(0);
        String mockWebhook = str(dept.get("mock_webhook_id"), "MOCK-WEBHOOK-" + departmentCode);
        String channel = str(dept.get("contact_channel"), "SIMULATED_WEBHOOK");
        String emailDemo = str(dept.get("contact_email_demo"), "demo@nirikshan.local");
        UUID id = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now();

        jdbcTemplate.update(
                """
                INSERT INTO simulated_department_notifications (
                    id, reference_id, department_code, mock_webhook_id,
                    contact_channel, contact_email_demo, event_type,
                    payload_summary, is_simulated, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)
                """,
                id, referenceId, departmentCode, mockWebhook, channel, emailDemo,
                eventType, payloadSummary, now
        );

        log.info("[SIMULATED_NOTIFICATION] ref={} dept={} webhook={} event={}",
                referenceId, departmentCode, mockWebhook, eventType);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id.toString());
        out.put("referenceId", referenceId);
        out.put("departmentCode", departmentCode);
        out.put("departmentName", str(dept.get("name"), departmentCode));
        out.put("mockWebhookId", mockWebhook);
        out.put("contactChannel", channel);
        out.put("eventType", eventType);
        out.put("payloadSummary", payloadSummary);
        out.put("isSimulated", true);
        out.put("createdAt", now.toString());
        return out;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listForReference(String referenceId) {
        return jdbcTemplate.query(
                """
                SELECT n.id, n.reference_id, n.department_code, d.name AS department_name,
                       n.mock_webhook_id, n.contact_channel, n.event_type,
                       n.payload_summary, n.is_simulated, n.created_at
                FROM simulated_department_notifications n
                LEFT JOIN departments d ON d.code = n.department_code
                WHERE n.reference_id = ?
                ORDER BY n.created_at DESC
                """,
                (rs, rowNum) -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", rs.getString("id"));
                    m.put("referenceId", rs.getString("reference_id"));
                    m.put("departmentCode", rs.getString("department_code"));
                    m.put("departmentName", rs.getString("department_name"));
                    m.put("mockWebhookId", rs.getString("mock_webhook_id"));
                    m.put("contactChannel", rs.getString("contact_channel"));
                    m.put("eventType", rs.getString("event_type"));
                    m.put("payloadSummary", rs.getString("payload_summary"));
                    m.put("isSimulated", rs.getBoolean("is_simulated"));
                    m.put("createdAt", rs.getString("created_at"));
                    return m;
                },
                referenceId
        );
    }

    private static String str(Object o, String fallback) {
        if (o == null) return fallback;
        String s = String.valueOf(o).trim();
        return s.isEmpty() ? fallback : s;
    }
}
