package com.nirikshan.citizen.auth;

import org.springframework.stereotype.Service;

@Service
public class DisabledAadhaarVerificationProvider implements AadhaarVerificationProvider {
    @Override
    public AadhaarStatus getStatus() {
        return new AadhaarStatus(
                false,
                "UIDAI_DISABLED",
                "Aadhaar authentication is disabled until an authorized UIDAI-compliant ASA/KUA provider and credentials are configured."
        );
    }
}
