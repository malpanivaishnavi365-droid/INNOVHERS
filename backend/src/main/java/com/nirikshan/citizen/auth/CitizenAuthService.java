package com.nirikshan.citizen.auth;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenAccount;
import com.nirikshan.citizen.entity.CitizenOtpChallenge;
import com.nirikshan.citizen.repository.CitizenAccountRepository;
import com.nirikshan.citizen.repository.CitizenOtpChallengeRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.regex.Pattern;

@Service
public class CitizenAuthService {

    private static final Pattern MOBILE_RE = Pattern.compile("^[6-9]\\d{9}$");
    private static final int OTP_EXPIRY_MINUTES = 5;
    private static final int MAX_ATTEMPTS = 5;
    private static final int MAX_REQUESTS_PER_15_MIN = 5;
    private static final int MAX_RESENDS = 3;

    private final CitizenAccountRepository accountRepository;
    private final CitizenOtpChallengeRepository otpRepository;
    private final AuditService auditService;
    private final SecureRandom secureRandom = new SecureRandom();
    private final String hmacSecret;
    private final boolean localDemoMode;

    public CitizenAuthService(
            CitizenAccountRepository accountRepository,
            CitizenOtpChallengeRepository otpRepository,
            AuditService auditService,
            @Value("${nirikshan.citizen-auth.secret:nirikshan-local-citizen-hmac-key}") String hmacSecret,
            @Value("${nirikshan.security.mock-jwt-enabled:false}") boolean localDemoMode) {
        this.accountRepository = accountRepository;
        this.otpRepository = otpRepository;
        this.auditService = auditService;
        this.hmacSecret = hmacSecret;
        this.localDemoMode = localDemoMode;
    }

    public record OtpRequestResult(
            boolean sent,
            String maskedMobile,
            int expiresInSeconds,
            int resendsRemaining,
            String providerMode,
            String devOtpPreview,
            String message
    ) {}

    public record CitizenSessionDto(
            UUID citizenId,
            String maskedMobile,
            String displayName,
            String authProvider,
            String sessionToken,
            boolean aadhaarVerified
    ) {}

    @Transactional
    public OtpRequestResult requestOtp(String rawMobile) {
        String mobile = normalizeMobile(rawMobile);
        OffsetDateTime windowStart = OffsetDateTime.now().minusMinutes(15);
        long recentCount = otpRepository.countByMobileNumberAndCreatedAtAfter(mobile, windowStart);
        if (recentCount >= MAX_REQUESTS_PER_15_MIN) {
            throw new IllegalStateException("OTP rate limit exceeded. Please wait 15 minutes before requesting another OTP.");
        }

        Optional<CitizenOtpChallenge> latest = otpRepository.findTopByMobileNumberOrderByCreatedAtDesc(mobile);
        int resendCount = 0;
        if (latest.isPresent() && !latest.get().isVerified() && latest.get().getExpiresAt().isAfter(OffsetDateTime.now())) {
            resendCount = latest.get().getResendCount() + 1;
            if (resendCount > MAX_RESENDS) {
                throw new IllegalStateException("Maximum OTP resend limit reached for this session. Please wait for the current OTP window to expire.");
            }
        }

        String otp = String.format("%06d", secureRandom.nextInt(1_000_000));
        CitizenOtpChallenge challenge = new CitizenOtpChallenge();
        challenge.setMobileNumber(mobile);
        challenge.setOtpHash(sha256(mobile + ":" + otp));
        challenge.setResendCount(resendCount);
        challenge.setExpiresAt(OffsetDateTime.now().plusMinutes(OTP_EXPIRY_MINUTES));
        otpRepository.save(challenge);

        auditService.recordEvent(
                "citizen-" + maskMobile(mobile),
                "CITIZEN_AUTH",
                null,
                null,
                "CITIZEN_OTP_REQUESTED",
                "CitizenOtpChallenge",
                challenge.getId().toString(),
                UUID.randomUUID().toString(),
                "SUCCESS",
                localDemoMode ? "LOCAL_DEV_MOCK_OTP" : "MOBILE_OTP"
        );

        return new OtpRequestResult(
                true,
                maskMobile(mobile),
                OTP_EXPIRY_MINUTES * 60,
                Math.max(0, MAX_RESENDS - resendCount),
                localDemoMode ? "LOCAL_DEV_MOCK_OTP" : "MOBILE_OTP_GATEWAY",
                localDemoMode ? otp : null,
                localDemoMode
                        ? "Local development Mock OTP generated (no SMS gateway configured). Enter the preview OTP below."
                        : "OTP dispatched to your registered mobile number."
        );
    }

    @Transactional
    public CitizenSessionDto verifyOtp(String rawMobile, String otp, String displayName) {
        String mobile = normalizeMobile(rawMobile);
        if (otp == null || !otp.trim().matches("^\\d{6}$")) {
            throw new IllegalArgumentException("Please enter a valid 6-digit OTP.");
        }

        CitizenOtpChallenge challenge = otpRepository.findTopByMobileNumberOrderByCreatedAtDesc(mobile)
                .orElseThrow(() -> new IllegalArgumentException("No active OTP request found. Please request a new OTP."));

        if (challenge.isVerified()) {
            throw new IllegalStateException("This OTP has already been used. Request a new OTP.");
        }
        if (challenge.getExpiresAt().isBefore(OffsetDateTime.now())) {
            throw new IllegalStateException("OTP has expired. Please request a new OTP.");
        }
        if (challenge.getAttemptCount() >= MAX_ATTEMPTS) {
            throw new IllegalStateException("Maximum verification attempts exceeded. Request a new OTP.");
        }

        String expectedHash = sha256(mobile + ":" + otp.trim());
        if (!MessageDigest.isEqual(expectedHash.getBytes(StandardCharsets.UTF_8), challenge.getOtpHash().getBytes(StandardCharsets.UTF_8))) {
            challenge.setAttemptCount(challenge.getAttemptCount() + 1);
            otpRepository.save(challenge);
            throw new IllegalArgumentException("Invalid OTP. Attempts remaining: " + Math.max(0, MAX_ATTEMPTS - challenge.getAttemptCount()));
        }

        challenge.setVerified(true);
        otpRepository.save(challenge);

        CitizenAccount account = accountRepository.findByMobileNumber(mobile).orElseGet(() -> {
            CitizenAccount acc = new CitizenAccount();
            acc.setMobileNumber(mobile);
            acc.setAuthProvider("MOBILE_OTP");
            return acc;
        });
        if (displayName != null && !displayName.isBlank()) {
            account.setDisplayName(displayName.trim());
        }
        account.setLastLoginAt(OffsetDateTime.now());
        CitizenAccount saved = accountRepository.save(account);

        String token = signToken(saved.getId(), saved.getMobileNumber());
        auditService.recordEvent(
                "citizen-" + saved.getId(),
                "CITIZEN_AUTH",
                null,
                null,
                "CITIZEN_OTP_VERIFIED",
                "CitizenAccount",
                saved.getId().toString(),
                UUID.randomUUID().toString(),
                "SUCCESS",
                "MOBILE_OTP_LOGIN"
        );

        return new CitizenSessionDto(
                saved.getId(),
                maskMobile(saved.getMobileNumber()),
                saved.getDisplayName(),
                saved.getAuthProvider(),
                token,
                saved.isAadhaarVerified()
        );
    }

    public Optional<CitizenAccount> verifySessionToken(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        try {
            String[] parts = token.trim().split("\\.");
            if (parts.length != 3) return Optional.empty();
            String payloadB64 = parts[0];
            String expStr = parts[1];
            String sig = parts[2];
            long exp = Long.parseLong(expStr);
            if (Instant.now().getEpochSecond() > exp) {
                return Optional.empty();
            }
            String expectedSig = hmacSha256(payloadB64 + "." + expStr);
            if (!MessageDigest.isEqual(expectedSig.getBytes(StandardCharsets.UTF_8), sig.getBytes(StandardCharsets.UTF_8))) {
                return Optional.empty();
            }
            UUID citizenId = UUID.fromString(new String(Base64.getUrlDecoder().decode(payloadB64), StandardCharsets.UTF_8));
            return accountRepository.findById(citizenId);
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private String signToken(UUID citizenId, String mobile) {
        String payloadB64 = Base64.getUrlEncoder().withoutPadding()
                .encodeToString(citizenId.toString().getBytes(StandardCharsets.UTF_8));
        long exp = Instant.now().plusSeconds(86400).getEpochSecond();
        String sig = hmacSha256(payloadB64 + "." + exp);
        return payloadB64 + "." + exp + "." + sig;
    }

    private String hmacSha256(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(hmacSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] raw = mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        } catch (Exception e) {
            throw new IllegalStateException("HMAC signing failure", e);
        }
    }

    private static String sha256(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 failure", e);
        }
    }

    public static String normalizeMobile(String raw) {
        if (raw == null) throw new IllegalArgumentException("Mobile number is required.");
        String digits = raw.replaceAll("\\D", "");
        if (digits.startsWith("91") && digits.length() == 12) {
            digits = digits.substring(2);
        }
        if (!MOBILE_RE.matcher(digits).matches()) {
            throw new IllegalArgumentException("Enter a valid 10-digit Indian mobile number.");
        }
        return digits;
    }

    public static String maskMobile(String mobile) {
        if (mobile == null || mobile.length() < 4) return "******";
        return "******" + mobile.substring(mobile.length() - 4);
    }
}
