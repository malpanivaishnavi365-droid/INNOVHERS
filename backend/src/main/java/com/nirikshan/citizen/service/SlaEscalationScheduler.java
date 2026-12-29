package com.nirikshan.citizen.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class SlaEscalationScheduler {

    private final ComplaintLifecycleService lifecycleService;
    private final SilentCitizenFollowupService followupService;

    public SlaEscalationScheduler(
            ComplaintLifecycleService lifecycleService,
            SilentCitizenFollowupService followupService) {
        this.lifecycleService = lifecycleService;
        this.followupService = followupService;
    }

    @Scheduled(fixedDelay = 300_000, initialDelay = 60_000)
    public void monitorDeadlines() {
        lifecycleService.runSlaEscalationCheck();
        followupService.runFollowupMonitor();
    }
}
