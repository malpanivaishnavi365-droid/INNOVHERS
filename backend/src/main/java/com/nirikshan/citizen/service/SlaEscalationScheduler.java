package com.nirikshan.citizen.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class SlaEscalationScheduler {

    private final ComplaintLifecycleService lifecycleService;

    public SlaEscalationScheduler(ComplaintLifecycleService lifecycleService) {
        this.lifecycleService = lifecycleService;
    }

    @Scheduled(fixedDelay = 300_000, initialDelay = 60_000)
    public void monitorDeadlines() {
        lifecycleService.runSlaEscalationCheck();
    }
}
