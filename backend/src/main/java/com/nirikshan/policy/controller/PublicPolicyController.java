package com.nirikshan.policy.controller;

import com.nirikshan.policy.dto.PolicyDtos.PublicActiveIntakeSchemaDto;
import com.nirikshan.policy.service.LivePolicyService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public read-only active intake schema endpoint so Citizen Intake UI
 * reflects the latest published mandatory questions and categories
 * without exposing internal policy management controls.
 */
@RestController
@RequestMapping("/public/policies")
public class PublicPolicyController {

    private final LivePolicyService policyService;

    public PublicPolicyController(LivePolicyService policyService) {
        this.policyService = policyService;
    }

    @GetMapping("/active-intake-schema")
    public ResponseEntity<PublicActiveIntakeSchemaDto> getActiveIntakeSchema() {
        return ResponseEntity.ok(policyService.getPublicActiveIntakeSchema());
    }
}
