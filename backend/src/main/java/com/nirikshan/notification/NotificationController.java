package com.nirikshan.notification;

import com.nirikshan.security.ProjectSecurityService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Controller for querying and managing in-app notifications.
 * Enforces role-based authorization and strict jurisdiction/ownership isolation.
 */
@RestController
@RequestMapping("/notifications")
@PreAuthorize("hasAnyRole('NIRIKSHAN_ADMIN', 'RISK_ANALYST', 'DISTRICT_REVIEWER', 'FIELD_INSPECTOR')")
public class NotificationController {

    private final NotificationService notificationService;
    private final ProjectSecurityService projectSecurityService;

    @Autowired
    public NotificationController(NotificationService notificationService, ProjectSecurityService projectSecurityService) {
        this.notificationService = notificationService;
        this.projectSecurityService = projectSecurityService;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getNotifications(
            Authentication authentication,
            @RequestParam(defaultValue = "false") boolean unreadOnly) {

        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveInspectorScope(authentication);
        if (!scope.isAuthorized() || scope.primaryRole() == null) {
            throw new AccessDeniedException("Caller lacks authorized role or jurisdiction scope for notifications.");
        }

        String role = scope.primaryRole();
        List<Notification> list = notificationService.getNotificationsForUser(
                role, scope.district(), scope.state(), unreadOnly
        );

        int unreadCount = notificationService.getUnreadCount(role, scope.district(), scope.state());

        return ResponseEntity.ok(Map.of(
                "unreadCount", unreadCount,
                "totalRetrieved", list.size(),
                "notifications", list
        ));
    }

    @PatchMapping("/{id}/read")
    public ResponseEntity<Map<String, Object>> markAsRead(
            Authentication authentication,
            @PathVariable UUID id) {
        ProjectSecurityService.UserGeographicScope scope = projectSecurityService.resolveInspectorScope(authentication);
        if (!scope.isAuthorized() || scope.primaryRole() == null) {
            throw new AccessDeniedException("Caller lacks authorized role or jurisdiction scope for notifications.");
        }

        boolean updated = notificationService.markReadForCaller(
                id, scope.primaryRole(), scope.district(), scope.state(), scope.isNationwide()
        );
        return ResponseEntity.ok(Map.of(
                "id", id,
                "markedRead", updated
        ));
    }
}
