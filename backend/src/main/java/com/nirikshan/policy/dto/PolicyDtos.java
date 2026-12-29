package com.nirikshan.policy.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

public final class PolicyDtos {

    private PolicyDtos() {}

    public record PolicyDepartmentRule(
            @NotBlank String departmentId,
            @NotBlank String departmentName,
            String serviceScope,
            String jurisdictionType,
            String jurisdictionMapping,
            String contactEmailDemo,
            String contactChannel,
            String mockWebhookId,
            boolean isRealContact,
            String notes
    ) {}

    public record PolicyCategoryRule(
            @NotBlank String categoryId,
            @NotBlank String categoryName,
            @NotBlank String subcategory,
            @NotBlank String responsibleDepartmentId,
            String responsibleDepartment,
            String defaultAssignee,
            @Min(1) int slaDays,
            boolean sensitive,
            boolean identityHiding,
            @NotBlank String defaultPriority,
            boolean autoResolutionAllowed,
            String policyNote,
            String requiredFields,
            String evidenceMode,
            String escalationHours
    ) {}

    public record PolicyLocalRule(
            @NotBlank String categoryId,
            @NotBlank String taluka,
            @NotBlank String departmentId,
            @Min(1) int slaDays,
            boolean requireReview
    ) {}

    public record PolicyFieldDefinition(
            @NotBlank String fieldId,
            @NotBlank String prompt,
            @NotBlank String type,
            String constraint
    ) {}

    public record PolicySnapshotPayload(
            String requestedVersionId,
            String sourceOrigin,
            String notes,
            @NotEmpty @Valid List<PolicyDepartmentRule> departments,
            @NotEmpty @Valid List<PolicyCategoryRule> categories,
            @Valid List<PolicyLocalRule> localRules,
            @Valid List<PolicyFieldDefinition> fields
    ) {}

    public record PolicyValidationErrorDto(
            String file,
            int rowNumber,
            String recordKey,
            String cause
    ) {}

    public record PolicyValidationResultDto(
            String versionId,
            boolean valid,
            String status,
            int departmentsCount,
            int categoriesCount,
            int localRulesCount,
            int fieldsCount,
            List<PolicyValidationErrorDto> errors
    ) {}

    public record PolicyVersionSummaryDto(
            String versionId,
            int versionNumber,
            String status,
            String sourceOrigin,
            String checksumSha256,
            int departmentsCount,
            int categoriesCount,
            int localRulesCount,
            int fieldsCount,
            String notes,
            String createdBy,
            OffsetDateTime createdAt,
            OffsetDateTime validatedAt,
            String publishedBy,
            OffsetDateTime publishedAt,
            OffsetDateTime supersededAt,
            String rolledBackFromVersion
    ) {}

    public record PolicyVersionDetailDto(
            PolicyVersionSummaryDto summary,
            PolicySnapshotPayload snapshot,
            PolicyValidationResultDto validationReport
    ) {}

    public record PolicyAuditEventDto(
            String id,
            String versionId,
            String action,
            String actorId,
            String actorRole,
            String previousActiveVersion,
            String newActiveVersion,
            Map<String, Object> details,
            OffsetDateTime createdAt
    ) {}

    public record PolicyEvaluateRequestDto(
            @NotBlank String categoryId,
            String taluka,
            LocalDate submittedOn,
            String answersJson
    ) {}

    public record EffectivePolicyDecision(
            String policyVersionId,
            String categoryId,
            String categoryName,
            String subcategory,
            String departmentId,
            String departmentName,
            String dutyOfficer,
            String mockWebhookId,
            int slaDays,
            LocalDate dueDate,
            boolean sensitive,
            boolean identityHiding,
            boolean humanReviewRequired,
            boolean autoResolutionAllowed,
            String evidenceMode,
            String escalationHours,
            List<String> requiredFields,
            List<String> missingOrInvalidFields,
            boolean localRuleMatched
    ) {}

    public record PublicIntakeFieldDto(
            String fieldId,
            String prompt,
            String type,
            String constraint
    ) {}

    public record PublicIntakeCategoryDto(
            String categoryId,
            String categoryName,
            String subcategory,
            String departmentId,
            int slaDays,
            boolean sensitive,
            boolean identityHiding,
            List<String> requiredFields,
            String evidenceMode
    ) {}

    public record PublicActiveIntakeSchemaDto(
            String policyVersionId,
            int versionNumber,
            OffsetDateTime publishedAt,
            List<PublicIntakeCategoryDto> categories,
            List<PublicIntakeFieldDto> fields
    ) {}
}
