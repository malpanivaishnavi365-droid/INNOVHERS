package com.nirikshan.controller;

import com.nirikshan.config.JwtRoleConverter;
import com.nirikshan.config.RestAccessDeniedHandler;
import com.nirikshan.config.RestAuthenticationEntryPoint;
import com.nirikshan.config.SecurityConfig;
import com.nirikshan.exception.GlobalExceptionHandler;
import com.nirikshan.inspection.FieldInspectionService;
import com.nirikshan.inspection.ReviewerInspectionController;
import com.nirikshan.inspection.ReviewerInspectionService;
import com.nirikshan.notification.NotificationController;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.security.ProjectSecurityService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = {
        FieldInspectionController.class,
        NotificationController.class,
        ReviewerInspectionController.class
})
@ActiveProfiles("test")
@Import({
        SecurityConfig.class,
        JwtRoleConverter.class,
        RestAuthenticationEntryPoint.class,
        RestAccessDeniedHandler.class,
        GlobalExceptionHandler.class
})
class Day1SecurityWebMvcTest {

    @Autowired private MockMvc mockMvc;

    @MockBean private FieldInspectionService inspectionService;
    @MockBean private NotificationService notificationService;
    @MockBean private ReviewerInspectionService reviewerInspectionService;
    @MockBean(name = "projectSecurityService") private ProjectSecurityService projectSecurityService;

    @Test
    @DisplayName("Unauthenticated caller receives 401 on notifications and reviewer inspections")
    void testUnauthenticatedBlocked() throws Exception {
        mockMvc.perform(get("/notifications")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/reviewer/inspections/pending")).andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(roles = "GUEST")
    @DisplayName("Citizen GUEST role receives 403 Forbidden on government notifications, inspections, and reviewer queues")
    void testCitizenCannotAccessGovernmentApis() throws Exception {
        mockMvc.perform(get("/notifications")).andExpect(status().isForbidden());
        mockMvc.perform(get("/reviewer/inspections/pending")).andExpect(status().isForbidden());
        String validInspectionBody = """
                {
                  "projectId": "%s",
                  "stageObserved": "FOUNDATION",
                  "physicalProgressPct": 25.0,
                  "clientCapturedAt": "2026-12-19T10:00:00Z"
                }
                """.formatted(UUID.randomUUID());
        mockMvc.perform(post("/inspections/submit")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validInspectionBody))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "usr-inspector-varanasi", roles = "FIELD_INSPECTOR")
    @DisplayName("Field Inspector cannot submit inspection for an unassigned project (403 Forbidden)")
    void testUnassignedInspectorBlocked() throws Exception {
        UUID projectId = UUID.randomUUID();
        when(projectSecurityService.canInspectProject(any(), eq(projectId))).thenReturn(false);

        String body = """
                {
                  "projectId": "%s",
                  "stageObserved": "FOUNDATION",
                  "physicalProgressPct": 25.0,
                  "clientCapturedAt": "2026-12-19T10:00:00Z"
                }
                """.formatted(projectId);

        mockMvc.perform(post("/inspections/submit")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isForbidden());
    }
}
