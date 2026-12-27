package com.nirikshan.agentic;

import com.nirikshan.agentic.service.PublicDisputeRateLimiter;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class PublicDisputeRateLimiterTest {
    @Test
    void limitsAttemptsPerClientAndTarget() {
        PublicDisputeRateLimiter limiter = new PublicDisputeRateLimiter(2, 900);
        assertTrue(limiter.allow("192.0.2.1", "REQ-1"));
        assertTrue(limiter.allow("192.0.2.1", "REQ-1"));
        assertFalse(limiter.allow("192.0.2.1", "REQ-1"));
        assertTrue(limiter.allow("192.0.2.1", "REQ-2"));
        assertTrue(limiter.allow("192.0.2.2", "REQ-1"));
    }
}
