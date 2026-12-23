package com.nirikshan.inspection;

import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.ProjectPublicVerification;
import com.nirikshan.citizen.repository.ProjectPublicVerificationRepository;
import com.nirikshan.entity.FieldInspectionReport;
import com.nirikshan.entity.Project;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.repository.FieldInspectionReportRepository;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.security.ProjectSecurityService;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * District Reviewer verification & approval workflow for Field Inspector submissions.
 * Separates inspector-reported progress from District Reviewer-approved public updates.
 */
@Service
public class ReviewerInspectionService {

    public record PendingInspectionDto(
            UUID updateId,
            UUID projectId,
            String workCode,
            String projectTitle,
            String district,
            String state,
            String reportedByActor,
            String reportedStage,
            Double reportedProgressPct,
            String reportedRemarks,
            Double gpsLatitude,
            Double gpsLongitude,
            String reviewStatus,
            Boolean publishedToPublic,
            OffsetDateTime serverReceivedAt
    ) {}

    public record InspectionDecisionInput(
            String decision, // APPROVE | REJECT | REVERIFY
            String publicSummary,
            String publicEvidenceRefs,
            String reviewerRemarksPrivate
    ) {}

    private final PublicProjectUpdateRepository updateRepository;
    private final FieldInspectionReportRepository inspectionReportRepository;
    private final ProjectRepository projectRepository;
    private final ProjectPublicVerificationRepository publicVerificationRepository;
    private final AuditService auditService;
    private final NotificationService notificationService;

    public ReviewerInspectionService(
            PublicProjectUpdateRepository updateRepository,
            FieldInspectionReportRepository inspectionReportRepository,
            ProjectRepository projectRepository,
            ProjectPublicVerificationRepository publicVerificationRepository,
            AuditService auditService,
            NotificationService notificationService) {
        this.updateRepository = updateRepository;
        this.inspectionReportRepository = inspectionReportRepository;
        this.projectRepository = projectRepository;
        this.publicVerificationRepository = publicVerificationRepository;
        this.auditService = auditService;
        this.notificationService = notificationService;
    }

    @Transactional(readOnly = true)
    public List<PendingInspectionDto> listByStatusForScope(
            ProjectSecurityService.UserGeographicScope scope,
            String reviewStatus) {
        String status = (reviewStatus == null || reviewStatus.isBlank())
                ? "PENDING_REVIEW"
                : reviewStatus.trim().toUpperCase(Locale.ROOT);

        List<PublicProjectUpdate> items = (scope.district() != null && !scope.district().isBlank())
                ? updateRepository.findByProjectDistrictIgnoreCaseAndReviewStatusOrderByServerReceivedAtDesc(
                        scope.district(), status)
                : updateRepository.findByReviewStatusOrderByServerReceivedAtDesc(status);

        if (!scope.isNationwide() && scope.state() != null && !scope.state().isBlank()) {
            items = items.stream()
                    .filter(u -> u.getProject() != null && scope.state().equalsIgnoreCase(u.getProject().getState()))
                    .toList();
        }
        return items.stream().map(this::toDto).toList();
    }

    @Transactional
    public PendingInspectionDto decideInspection(
            UUID updateId,
            ProjectSecurityService.UserGeographicScope scope,
            String reviewerActor,
            InspectionDecisionInput input) {

        PublicProjectUpdate update = updateRepository.findById(updateId)
                .orElseThrow(() -> new IllegalArgumentException("Inspection update not found: " + updateId));

        if (reviewerActor != null && reviewerActor.equalsIgnoreCase(update.getReportedByActor())) {
            throw new AccessDeniedException(
                    "Self-approval forbidden: submitter cannot approve or decide their own inspection report.");
        }

        Project project = update.getProject();
        if (!scope.isNationwide()) {
            if (scope.state() != null && !scope.state().equalsIgnoreCase(project.getState())) {
                throw new AccessDeniedException("Cross-state inspection review is forbidden.");
            }
            if (scope.district() != null && !scope.district().equalsIgnoreCase(project.getDistrict())) {
                throw new AccessDeniedException("Cross-district inspection review is forbidden.");
            }
        }

        String decision = input.decision() != null ? input.decision().trim().toUpperCase(Locale.ROOT) : "";
        String targetReviewStatus = switch (decision) {
            case "APPROVE", "APPROVED" -> "APPROVED";
            case "REJECT", "REJECTED" -> "REJECTED";
            case "REVERIFY", "REVERIFY_REQUESTED" -> "REVERIFY_REQUESTED";
            default -> throw new IllegalArgumentException("Unsupported decision: " + input.decision());
        };

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        update.setReviewStatus(targetReviewStatus);
        update.setReviewedByActor(reviewerActor);
        update.setReviewedAt(now);
        update.setReviewerRemarksPrivate(input.reviewerRemarksPrivate());

        FieldInspectionReport report = update.getInspectionReport();
        if ("APPROVED".equals(targetReviewStatus)) {
            String safeSummary = (input.publicSummary() != null && !input.publicSummary().isBlank())
                    ? input.publicSummary().trim()
                    : String.format("Verified %s stage at %.0f%% progress on %s.",
                            update.getReportedStage(),
                            update.getReportedProgressPct().doubleValue(),
                            LocalDate.now(ZoneOffset.UTC));
            update.setPublicSummary(safeSummary);
            update.setPublicEvidenceRefs(input.publicEvidenceRefs());
            update.setPublishedToPublic(Boolean.TRUE);

            if (report != null) {
                report.setDisposition("APPROVED");
                inspectionReportRepository.save(report);
            }

            project.setReportedPhysicalProgressPct(update.getReportedProgressPct());
            if (update.getReportedProgressPct().doubleValue() >= 100.0) {
                project.setStatus("COMPLETED");
                if (project.getActualCompletionDate() == null) {
                    project.setActualCompletionDate(LocalDate.now(ZoneOffset.UTC));
                }
            } else {
                project.setStatus("IN_PROGRESS");
            }
            projectRepository.save(project);

            ProjectPublicVerification pubVer = publicVerificationRepository.findByProjectId(project.getId())
                    .orElseGet(ProjectPublicVerification::new);
            pubVer.setProjectId(project.getId());
            pubVer.setVerificationLabel("FIELD_VERIFIED");
            pubVer.setSourceSystem("District Reviewer Approved Inspection");
            pubVer.setLastUpdatedAt(now);
            pubVer.setVerificationDate(LocalDate.now(ZoneOffset.UTC));
            pubVer.setAuthorizedInspectionId(report != null ? report.getId() : update.getId());
            pubVer.setPublicSummary(safeSummary);
            publicVerificationRepository.save(pubVer);
        } else {
            update.setPublishedToPublic(Boolean.FALSE);
            if (report != null) {
                report.setDisposition(targetReviewStatus);
                inspectionReportRepository.save(report);
            }
        }

        PublicProjectUpdate saved = updateRepository.save(update);

        auditService.recordEvent(
                reviewerActor,
                scope.primaryRole() != null ? scope.primaryRole() : "ROLE_DISTRICT_REVIEWER",
                project.getDistrict(),
                project.getState(),
                "REVIEW_FIELD_INSPECTION_" + targetReviewStatus,
                "Project",
                project.getId().toString(),
                "rev-insp-" + updateId,
                "SUCCESS",
                "Decision=" + targetReviewStatus + ", publishedToPublic=" + saved.getPublishedToPublic()
        );

        notificationService.sendNotification(
                "ROLE_FIELD_INSPECTOR",
                project.getDistrict(),
                project.getState(),
                "Inspection Review: " + targetReviewStatus,
                "District Reviewer marked inspection for " + project.getWorkCode() + " as " + targetReviewStatus + ".",
                "INSPECTION_REVIEWED",
                "APPROVED".equals(targetReviewStatus) ? "LOW" : "HIGH",
                "notif-rev-insp-" + saved.getId() + "-" + targetReviewStatus
        );

        return toDto(saved);
    }

    private PendingInspectionDto toDto(PublicProjectUpdate u) {
        Project p = u.getProject();
        return new PendingInspectionDto(
                u.getId(),
                p != null ? p.getId() : null,
                p != null ? p.getWorkCode() : null,
                p != null ? p.getTitle() : null,
                p != null ? p.getDistrict() : null,
                p != null ? p.getState() : null,
                u.getReportedByActor(),
                u.getReportedStage(),
                u.getReportedProgressPct() != null ? u.getReportedProgressPct().doubleValue() : null,
                u.getReportedRemarks(),
                u.getGpsLatitude(),
                u.getGpsLongitude(),
                u.getReviewStatus(),
                u.getPublishedToPublic(),
                u.getServerReceivedAt()
        );
    }
}
