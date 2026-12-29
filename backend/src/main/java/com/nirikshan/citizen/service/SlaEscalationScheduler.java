package com.nirikshan.citizen.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class SlaEscalationScheduler {

    private final ComplaintLifecycleService lifecycleService;
    private final SilentCitizenFollowupService followupService;
    private final EscalationLifecycleService escalationLifecycleService;

    public SlaEscalationScheduler(
            ComplaintLifecycleService lifecycleService,
            SilentCitizenFollowupService followupService,
            EscalationLifecycleService escalationLifecycleService) {
        this.lifecycleService = lifecycleService;
        this.followupService = followupService;
        this.escalationLifecycleService = escalationLifecycleService;
    }

    @Scheduled(fixedDelay = 300_000, initialDelay = 60_000)
    public void monitorDeadlines() {
        lifecycleService.runSlaEscalationCheck();
        followupService.runFollowupMonitor();
        escalationLifecycleService.processMissedDeadlines(java.time.OffsetDateTime.now(), null);
    }
}
