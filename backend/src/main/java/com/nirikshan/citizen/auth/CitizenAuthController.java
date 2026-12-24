package com.nirikshan.citizen.auth;

import com.nirikshan.citizen.entity.CitizenAccount;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.notification.Notification;
import com.nirikshan.notification.NotificationService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/public/citizen/auth")
public class CitizenAuthController {

    private final CitizenAuthService authService;
    private final AadhaarVerificationProvider aadhaarProvider;
    private final CitizenDevelopmentRequestRepository requestRepository;
    private final NotificationService notificationService;

    public CitizenAuthController(
            CitizenAuthService authService,
            AadhaarVerificationProvider aadhaarProvider,
            CitizenDevelopmentRequestRepository requestRepository,
            NotificationService notificationService) {
        this.authService = authService;
        this.aadhaarProvider = aadhaarProvider;
        this.requestRepository = requestRepository;
        this.notificationService = notificationService;
    }

    public record OtpReqBody(String mobileNumber) {}
    public record OtpVerifyBody(String mobileNumber, String otp, String displayName) {}

    @PostMapping("/otp/request")
    public ResponseEntity<?> requestOtp(@RequestBody OtpReqBody body) {
        try {
            return ResponseEntity.ok(authService.requestOtp(body.mobileNumber()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).body(Map.of("message", e.getMessage()));
        }
    }

    @PostMapping("/otp/verify")
    public ResponseEntity<?> verifyOtp(@RequestBody OtpVerifyBody body) {
        try {
            return ResponseEntity.ok(authService.verifyOtp(body.mobileNumber(), body.otp(), body.displayName()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("message", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", e.getMessage()));
        }
    }

    @GetMapping("/aadhaar/status")
    public ResponseEntity<AadhaarVerificationProvider.AadhaarStatus> aadhaarStatus() {
        return ResponseEntity.ok(aadhaarProvider.getStatus());
    }

    @GetMapping("/me")
    public ResponseEntity<?> getProfile(@RequestHeader(value = "X-Citizen-Token", required = false) String token) {
        return authService.verifySessionToken(token)
                .<ResponseEntity<?>>map(acc -> ResponseEntity.ok(Map.of(
                        "citizenId", acc.getId(),
                        "maskedMobile", CitizenAuthService.maskMobile(acc.getMobileNumber()),
                        "displayName", acc.getDisplayName() != null ? acc.getDisplayName() : "Citizen User",
                        "authProvider", acc.getAuthProvider(),
                        "aadhaarVerified", acc.isAadhaarVerified()
                )))
                .orElseGet(() -> ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Citizen authentication required.")));
    }

    @GetMapping("/me/complaints")
    public ResponseEntity<?> myComplaints(@RequestHeader(value = "X-Citizen-Token", required = false) String token) {
        CitizenAccount acc = authService.verifySessionToken(token).orElse(null);
        if (acc == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Citizen authentication required."));
        }
        List<CitizenDevelopmentRequest> list = requestRepository.findByCitizenAccountIdOrderByCreatedAtDesc(acc.getId());
        return ResponseEntity.ok(list);
    }

    @GetMapping("/me/notifications")
    public ResponseEntity<?> myNotifications(@RequestHeader(value = "X-Citizen-Token", required = false) String token) {
        CitizenAccount acc = authService.verifySessionToken(token).orElse(null);
        if (acc == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Citizen authentication required."));
        }
        List<Notification> list = notificationService.getNotificationsForUser("CITIZEN:" + acc.getId(), null, null, false);
        return ResponseEntity.ok(Map.of(
                "unreadCount", list.stream().filter(n -> !n.isRead()).count(),
                "notifications", list
        ));
    }

    @PatchMapping("/me/notifications/{id}/read")
    public ResponseEntity<?> markMyNotificationRead(
            @RequestHeader(value = "X-Citizen-Token", required = false) String token,
            @PathVariable UUID id) {
        CitizenAccount acc = authService.verifySessionToken(token).orElse(null);
        if (acc == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Citizen authentication required."));
        }
        boolean marked = notificationService.markReadForCaller(id, "CITIZEN:" + acc.getId(), null, null, false);
        return ResponseEntity.ok(Map.of("id", id, "markedRead", marked));
    }
}
