package com.nirikshan.policy;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local-demo")
@TestPropertySource(properties = {
        "nirikshan.security.mock-jwt-enabled=true",
        "nirikshan.hackfusion.auto-ingest-on-startup=false",
        "spring.datasource.url=jdbc:postgresql://localhost:5432/nirikshan_test_db",
        "spring.datasource.username=nirikshan_test_admin",
        "spring.datasource.password=nirikshan_test_secret"
})
class PolicyAdminControllerSecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void unauthenticatedAndNonAdminRolesAreBlockedFromPolicyAdminEndpoints() throws Exception {
        mockMvc.perform(get("/admin/policies/active"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/admin/policies/active")
                        .header("Authorization", "Bearer mock-jwt-reviewer-varanasi"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/admin/policies/active")
                        .header("Authorization", "Bearer mock-jwt-inspector-varanasi"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/admin/policies/versions/V1/publish")
                        .header("Authorization", "Bearer mock-jwt-analyst-up"))
                .andExpect(status().isForbidden());
    }

    @Test
    void nirikshanAdminCanAccessActivePolicyAndPublicIntakeSchemaIsExposedSafely() throws Exception {
        mockMvc.perform(get("/admin/policies/active")
                        .header("Authorization", "Bearer mock-jwt-admin-nationwide"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.status").value("PUBLISHED"));

        mockMvc.perform(get("/admin/policies/versions")
                        .header("Authorization", "Bearer mock-jwt-admin-nationwide"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/public/policies/active-intake-schema")
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.policyVersionId").isNotEmpty());
    }
}
