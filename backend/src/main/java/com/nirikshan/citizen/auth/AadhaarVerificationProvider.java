package com.nirikshan.citizen.auth;

public interface AadhaarVerificationProvider {
    record AadhaarStatus(boolean enabled, String providerName, String message) {}

    AadhaarStatus getStatus();
}
