package com.nirikshan.agentic.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/** Process-local throttle for public dispute attempts. The database index remains the race-safe guard. */
@Component
public class PublicDisputeRateLimiter {
    private record Window(Instant startedAt, AtomicInteger count) {}

    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();
    private final int maxAttempts;
    private final Duration windowDuration;

    public PublicDisputeRateLimiter(
            @Value("${nirikshan.disputes.rate-limit.max-attempts:5}") int maxAttempts,
            @Value("${nirikshan.disputes.rate-limit.window-seconds:900}") long windowSeconds) {
        this.maxAttempts = Math.max(1, maxAttempts);
        this.windowDuration = Duration.ofSeconds(Math.max(1, windowSeconds));
    }

    public boolean allow(String clientAddress, String targetReferenceId) {
        String key = (clientAddress == null ? "unknown" : clientAddress.trim()) + "|"
                + (targetReferenceId == null ? "unknown" : targetReferenceId.trim().toUpperCase());
        Instant now = Instant.now();
        if (windows.size() > 10_000) {
            windows.entrySet().removeIf(entry -> entry.getValue().startedAt().plus(windowDuration).isBefore(now));
            if (windows.size() > 20_000) return false;
        }
        Window window = windows.compute(key, (ignored, current) -> {
            if (current == null || current.startedAt().plus(windowDuration).isBefore(now)) {
                return new Window(now, new AtomicInteger());
            }
            return current;
        });
        return window.count().incrementAndGet() <= maxAttempts;
    }
}
