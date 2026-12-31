package com.nirikshan.controller;

import com.nirikshan.client.circuitbreaker.AiServiceCircuitBreaker;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.sql.DataSource;
import java.sql.Connection;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Health and Readiness Endpoints for NIRIKSHAN.
 *
 * Exposes:
 * - /health and /health/live: Public liveness indicator (process is running).
 * - /health/ready: Public readiness indicator (safe status without exposing internal topography).
 * - /health/dependencies: Authenticated detailed diagnostic endpoint restricted to NIRIKSHAN_ADMIN.
 */
@RestController
@RequestMapping("/health")
public class HealthController {

    private final AiServiceCircuitBreaker circuitBreaker;
    private final DataSource dataSource;

    public HealthController(AiServiceCircuitBreaker circuitBreaker) {
        this(circuitBreaker, null);
    }

    @Autowired
    public HealthController(
            AiServiceCircuitBreaker circuitBreaker,
            @Autowired(required = false) DataSource dataSource) {
        this.circuitBreaker = circuitBreaker;
        this.dataSource = dataSource;
    }

    private boolean isDatabaseReachable() {
        if (dataSource == null) {
            return true;
        }
        try (Connection conn = dataSource.getConnection()) {
            return conn != null && conn.isValid(2);
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Public liveness probe.
     */
    @GetMapping({"", "/live"})
    public ResponseEntity<Map<String, Object>> checkLiveness() {
        return ResponseEntity.ok(Map.of(
            "status", "UP",
            "service", "nirikshan-backend",
            "timestamp", Instant.now().toString(),
            "modelVersion", "0.1.0-rc1"
        ));
    }

    /**
     * Public readiness probe. Verifies database connectivity and reports AI circuit state
     * separately without exposing credentials, URLs, or internal stack traces.
     */
    @GetMapping("/ready")
    public ResponseEntity<Map<String, Object>> checkReadiness() {
        boolean dbUp = isDatabaseReachable();
        boolean circuitOpen = (circuitBreaker != null && circuitBreaker.getState().name().equals("OPEN"));

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("service", "nirikshan-backend");
        body.put("timestamp", Instant.now().toString());
        body.put("database", dbUp ? "UP" : "DOWN");
        body.put("aiService", circuitOpen ? "DEGRADED" : "AVAILABLE");

        if (!dbUp) {
            body.put("status", "DOWN");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
        }
        body.put("status", circuitOpen ? "DEGRADED" : "READY");
        return ResponseEntity.ok(body);
    }

    /**
     * Detailed dependency diagnostics. Protected by strict role-based access.
     */
    @GetMapping("/dependencies")
    @PreAuthorize("hasRole('NIRIKSHAN_ADMIN')")
    public ResponseEntity<Map<String, Object>> checkDependencies() {
        String cbState = (circuitBreaker != null) ? circuitBreaker.getState().name() : "UNAVAILABLE";
        int cbFailures = (circuitBreaker != null) ? circuitBreaker.getConsecutiveFailures() : 0;
        String dbStatus = dataSource == null ? "UNCONFIGURED" : (isDatabaseReachable() ? "UP" : "DOWN");

        return ResponseEntity.ok(Map.of(
            "timestamp", Instant.now().toString(),
            "service", "nirikshan-backend",
            "dependencies", Map.of(
                "aiServiceCircuitBreaker", Map.of(
                    "state", cbState,
                    "consecutiveFailures", cbFailures
                ),
                "database", Map.of(
                    "type", "PostgreSQL/PostGIS",
                    "status", dbStatus
                ),
                "vault", Map.of(
                    "type", "LocalEvidenceVault",
                    "status", "ACTIVE"
                )
            )
        ));
    }
}
