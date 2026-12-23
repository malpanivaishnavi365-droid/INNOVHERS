package com.nirikshan.notification;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;

import static org.junit.jupiter.api.Assertions.*;

class NotificationAuthorizationTest {

    @Test
    @DisplayName("NotificationController enforces government-only @PreAuthorize excluding GUEST")
    void testControllerPreAuthorizePresent() {
        PreAuthorize pre = NotificationController.class.getAnnotation(PreAuthorize.class);
        assertNotNull(pre);
        assertTrue(pre.value().contains("DISTRICT_REVIEWER"));
        assertTrue(pre.value().contains("FIELD_INSPECTOR"));
        assertFalse(pre.value().contains("GUEST"));
    }

    @Test
    @DisplayName("Cross-district and cross-role markRead attempts are denied")
    void testNotificationOwnershipEnforcement() {
        NotificationService service = new NotificationService();
        Notification n = service.sendNotification(
                "ROLE_DISTRICT_REVIEWER",
                "Varanasi",
                "Uttar Pradesh",
                "Varanasi Alert",
                "Pending inspection",
                "INSPECTION_SUBMITTED",
                "MEDIUM",
                "idem-auth-1"
        );

        assertThrows(AccessDeniedException.class, () ->
                service.markReadForCaller(n.id(), "ROLE_DISTRICT_REVIEWER", "Gorakhpur", "Uttar Pradesh", false)
        );
        assertThrows(AccessDeniedException.class, () ->
                service.markReadForCaller(n.id(), "ROLE_FIELD_INSPECTOR", "Varanasi", "Uttar Pradesh", false)
        );
        assertTrue(service.markReadForCaller(n.id(), "ROLE_DISTRICT_REVIEWER", "Varanasi", "Uttar Pradesh", false));
    }
}
