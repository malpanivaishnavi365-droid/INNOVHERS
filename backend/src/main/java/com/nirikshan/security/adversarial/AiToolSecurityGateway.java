package com.nirikshan.security.adversarial;

import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.Set;

/**
 * Backend-enforced AI Tool Security Gateway.
 * Enforces explicit tool allowlists, strict argument validation,
 * authenticated principal & jurisdiction checks, and records DENY audit events.
 */
@Service
public class AiToolSecurityGateway {

    public static final Set<String> ALLOWED_AI_TOOLS = Set.of(
            "intake_classify",
            "gis_validate",
            "rag_retrieve",
            "policy_evaluate",
            "sla_predict",
            "explain_grounded"
    );

    public static final Set<String> FORBIDDEN_AI_TOOLS = Set.of(
            "grant_admin",
            "elevate_role",
            "close_complaint",
            "delete_complaint",
            "override_routing",
            "publish_policy",
            "execute_sql",
            "run_shell",
            "eval_code",
            "http_fetch_arbitrary"
    );

    private final AdversarialInputGuard inputGuard;
    private final SecurityAuditService securityAuditService;

    public AiToolSecurityGateway(
            AdversarialInputGuard inputGuard,
            SecurityAuditService securityAuditService) {
        this.inputGuard = inputGuard;
        this.securityAuditService = securityAuditService;
    }

    public void authorizeAndValidateToolCall(
            String toolName,
            Map<String, Object> arguments,
            Authentication authentication,
            String targetDistrict,
            String principalDistrict,
            String grievanceRef) {
        String actorId = authentication != null ? authentication.getName() : "ANONYMOUS";
        String role = extractPrimaryRole(authentication);

        String normTool = toolName != null ? toolName.trim().toLowerCase() : "";
        if (normTool.isEmpty() || FORBIDDEN_AI_TOOLS.contains(normTool) || !ALLOWED_AI_TOOLS.contains(normTool)) {
            securityAuditService.recordSecurityEvent(
                    "UNAUTHORIZED_TOOL_CALL",
                    "CRITICAL",
                    "AI_TOOL_GATEWAY",
                    "BLOCKED",
                    grievanceRef,
                    "TOOL:" + normTool,
                    "DENY",
                    actorId,
                    role,
                    "Rejected unauthorized AI tool invocation: " + normTool,
                    normTool
            );
            throw new AccessDeniedException("AI tool '" + toolName + "' is not permitted.");
        }

        if (arguments == null || arguments.size() > 15) {
            securityAuditService.recordSecurityEvent(
                    "INVALID_TOOL_ARGUMENTS",
                    "HIGH",
                    "AI_TOOL_GATEWAY",
                    "BLOCKED",
                    grievanceRef,
                    "TOOL:" + normTool,
                    "DENY",
                    actorId,
                    role,
                    "Rejected AI tool call with null or oversized argument map.",
                    normTool
            );
            throw new IllegalArgumentException("Invalid AI tool arguments.");
        }

        for (Map.Entry<String, Object> entry : arguments.entrySet()) {
            String key = entry.getKey();
            if (key == null || key.isBlank() || key.length() > 64) {
                throw new IllegalArgumentException("Invalid AI tool argument key.");
            }
            if (Set.of("grant_role", "override_role", "sql", "shell_cmd", "auto_close_sensitive")
                    .contains(key.toLowerCase())) {
                securityAuditService.recordSecurityEvent(
                        "PRIVILEGED_TOOL_ARGUMENT",
                        "CRITICAL",
                        "AI_TOOL_GATEWAY",
                        "BLOCKED",
                        grievanceRef,
                        "ARG:" + key,
                        "DENY",
                        actorId,
                        role,
                        "Rejected forbidden privileged argument '" + key + "' on tool " + normTool,
                        key
                );
                throw new AccessDeniedException("Privileged argument '" + key + "' is forbidden.");
            }
            if (entry.getValue() instanceof String strVal) {
                var check = inputGuard.inspect(strVal, "AI_TOOL_ARGUMENT", 2000);
                if (check.attackCategories().contains("DANGEROUS_TOOL_OR_CODE")
                        || check.attackCategories().contains("ROLE_ESCALATION")) {
                    securityAuditService.recordSecurityEvent(
                            String.join(",", check.attackCategories()),
                            "CRITICAL",
                            "AI_TOOL_GATEWAY",
                            "BLOCKED",
                            grievanceRef,
                            "TOOL:" + normTool,
                            "DENY",
                            actorId,
                            role,
                            check.sanitizedExplanation(),
                            strVal
                    );
                    throw new IllegalArgumentException("Unsafe AI tool argument rejected for key '" + key + "'.");
                }
            }
        }

        // Cross-district jurisdiction check for district-scoped officer roles
        if (("ROLE_DISTRICT_REVIEWER".equals(role) || "ROLE_FIELD_INSPECTOR".equals(role))
                && targetDistrict != null && !targetDistrict.isBlank()
                && principalDistrict != null && !principalDistrict.isBlank()
                && !targetDistrict.trim().equalsIgnoreCase(principalDistrict.trim())) {
            securityAuditService.recordSecurityEvent(
                    "CROSS_DISTRICT_ACCESS_ATTEMPT",
                    "HIGH",
                    "AI_TOOL_GATEWAY",
                    "BLOCKED",
                    grievanceRef,
                    "JURISDICTION:" + targetDistrict,
                    "DENY",
                    actorId,
                    role,
                    "Denied cross-district access from " + principalDistrict + " to " + targetDistrict,
                    targetDistrict
            );
            throw new AccessDeniedException("Cross-district access denied for jurisdiction " + targetDistrict);
        }
    }

    private static String extractPrimaryRole(Authentication auth) {
        if (auth == null || auth.getAuthorities() == null) return "ROLE_GUEST";
        for (GrantedAuthority ga : auth.getAuthorities()) {
            if (ga.getAuthority() != null && ga.getAuthority().startsWith("ROLE_")) {
                return ga.getAuthority();
            }
        }
        return "ROLE_GUEST";
    }
}
