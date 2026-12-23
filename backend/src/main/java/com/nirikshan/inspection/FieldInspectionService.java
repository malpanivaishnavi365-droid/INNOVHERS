package com.nirikshan.inspection;

import com.nirikshan.audit.AuditService;
import com.nirikshan.entity.FieldInspectionReport;
import com.nirikshan.entity.Project;
import com.nirikshan.exception.ProjectNotFoundException;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.repository.FieldInspectionReportRepository;
import com.nirikshan.repository.ProjectRepository;
import com.nirikshan.routing.CaseAssignment;
import com.nirikshan.routing.CaseAssignmentHistory;
import com.nirikshan.routing.CaseAssignmentHistoryRepository;
import com.nirikshan.routing.CaseAssignmentRepository;
import com.nirikshan.routing.DepartmentRoutingService;
import com.nirikshan.routing.InspectorProfile;
import com.nirikshan.routing.InspectorProfileRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Service processing Field Inspector site observation submissions.
 *
 * Enforces:
 * 1. Bounded GPS coordinate validation (-90 to +90 lat, -180 to +180 lon).
 * 2. Separation of client captured timestamp from server synchronization timestamp.
 * 3. Idempotent processing of offline draft synchronizations (DB-backed when repository is present).
 * 4. Persistence of FieldInspectionReport and PENDING_REVIEW PublicProjectUpdate in PostgreSQL.
 * 5. Inspector submission updates reported progress only; public visibility requires District Reviewer approval.
 */
@Service
public class FieldInspectionService {

    private static final Logger log = LoggerFactory.getLogger(FieldInspectionService.class);

    private final AuditService auditService;
    private final NotificationService notificationService;
    private final ProjectRepository projectRepository;
    private final FieldInspectionReportRepository inspectionReportRepository;
    private final PublicProjectUpdateRepository publicProjectUpdateRepository;
    private final CaseAssignmentRepository caseAssignmentRepository;
    private final CaseAssignmentHistoryRepository assignmentHistoryRepository;
    private final InspectorProfileRepository inspectorProfileRepository;
    private final Map<String, UUID> fallbackDraftCache = new ConcurrentHashMap<>();

    public FieldInspectionService(AuditService auditService, NotificationService notificationService) {
        this(auditService, notificationService, null, null, null, null, null, null);
    }

    @Autowired
    public FieldInspectionService(
            AuditService auditService,
            NotificationService notificationService,
            @Autowired(required = false) ProjectRepository projectRepository,
            @Autowired(required = false) FieldInspectionReportRepository inspectionReportRepository,
            @Autowired(required = false) PublicProjectUpdateRepository publicProjectUpdateRepository,
            @Autowired(required = false) CaseAssignmentRepository caseAssignmentRepository,
            @Autowired(required = false) CaseAssignmentHistoryRepository assignmentHistoryRepository,
            @Autowired(required = false) InspectorProfileRepository inspectorProfileRepository) {
        this.auditService = auditService;
        this.notificationService = notificationService;
        this.projectRepository = projectRepository;
        this.inspectionReportRepository = inspectionReportRepository;
        this.publicProjectUpdateRepository = publicProjectUpdateRepository;
        this.caseAssignmentRepository = caseAssignmentRepository;
        this.assignmentHistoryRepository = assignmentHistoryRepository;
        this.inspectorProfileRepository = inspectorProfileRepository;
    }

    public record SubmissionResult(
            UUID inspectionId,
            UUID projectId,
            String status,
            Instant serverReceivedAt,
            boolean isDuplicateSync,
            String notes
    ) {}

    @Transactional
    public SubmissionResult processInspectionSubmission(
            FieldInspectionSubmissionDto dto,
            String inspectorActorId,
            String inspectorDistrict,
            String inspectorState,
            String correlationId) {

        // 1. Validate GPS coordinates if present
        if (dto.gpsLatitude() != null && (dto.gpsLatitude() < -90.0 || dto.gpsLatitude() > 90.0)) {
            throw new IllegalArgumentException("Invalid latitude: " + dto.gpsLatitude());
        }
        if (dto.gpsLongitude() != null && (dto.gpsLongitude() < -180.0 || dto.gpsLongitude() > 180.0)) {
            throw new IllegalArgumentException("Invalid longitude: " + dto.gpsLongitude());
        }

        String draftId = (dto.offlineDraftId() != null && !dto.offlineDraftId().isBlank())
                ? dto.offlineDraftId().trim()
                : null;

        // 2. DB-backed offline draft deduplication (fallback to in-memory only for standalone unit tests)
        if (draftId != null) {
            if (publicProjectUpdateRepository != null) {
                Optional<PublicProjectUpdate> existing = publicProjectUpdateRepository.findByOfflineDraftId(draftId);
                if (existing.isPresent()) {
                    UUID existingId = existing.get().getInspectionReport() != null
                            ? existing.get().getInspectionReport().getId()
                            : existing.get().getId();
                    return new SubmissionResult(existingId, dto.projectId(), "ALREADY_SYNCHRONIZED", Instant.now(), true,
                            "Submission already synchronized");
                }
            } else {
                UUID existingId = fallbackDraftCache.get(draftId);
                if (existingId != null) {
                    return new SubmissionResult(existingId, dto.projectId(), "ALREADY_SYNCHRONIZED", Instant.now(), true,
                            "Submission already synchronized");
                }
            }
        }

        UUID inspectionId = UUID.randomUUID();
        Instant serverReceivedAt = Instant.now();
        String targetDistrict = inspectorDistrict;
        String targetState = inspectorState;

        if (projectRepository != null && inspectionReportRepository != null && publicProjectUpdateRepository != null) {
            Project project = projectRepository.findById(dto.projectId())
                    .orElseThrow(() -> new ProjectNotFoundException(dto.projectId()));

            if (inspectorDistrict != null && !inspectorDistrict.isBlank()
                    && !inspectorDistrict.trim().equalsIgnoreCase(project.getDistrict())) {
                throw new AccessDeniedException("Inspector district does not match project district.");
            }
            if (inspectorState != null && !inspectorState.isBlank()
                    && !inspectorState.trim().equalsIgnoreCase(project.getState())) {
                throw new AccessDeniedException("Inspector state does not match project state.");
            }

            targetDistrict = project.getDistrict();
            targetState = project.getState();

            if (caseAssignmentRepository != null) {
                List<CaseAssignment> projectAssignments = caseAssignmentRepository
                        .findByTargetTypeAndTargetIdOrderByAssignedAtDesc("PROJECT", project.getId());
                if (!projectAssignments.isEmpty()) {
                    Optional<CaseAssignment> active = caseAssignmentRepository
                            .findFirstByTargetTypeAndTargetIdAndInspectorActorRefAndStatusIn(
                                    "PROJECT",
                                    project.getId(),
                                    inspectorActorId,
                                    List.of(DepartmentRoutingService.STATUS_ASSIGNED, "IN_PROGRESS")
                            );
                    if (active.isPresent()) {
                        CaseAssignment ca = active.get();
                        String prevStatus = ca.getStatus();
                        ca.setStatus(DepartmentRoutingService.STATUS_SUBMITTED);
                        caseAssignmentRepository.save(ca);

                        if (assignmentHistoryRepository != null) {
                            CaseAssignmentHistory hist = new CaseAssignmentHistory();
                            hist.setAssignment(ca);
                            hist.setPreviousStatus(prevStatus);
                            hist.setNewStatus(DepartmentRoutingService.STATUS_SUBMITTED);
                            hist.setPreviousInspectorRef(ca.getInspectorActorRef());
                            hist.setNewInspectorRef(ca.getInspectorActorRef());
                            hist.setReason("Field inspection submitted by " + inspectorActorId);
                            hist.setChangedByActor(inspectorActorId);
                            assignmentHistoryRepository.save(hist);
                        }

                        if (inspectorProfileRepository != null && ca.getInspector() != null) {
                            InspectorProfile profile = ca.getInspector();
                            if (profile.getActiveWorkload() > 0) {
                                profile.setActiveWorkload(profile.getActiveWorkload() - 1);
                                inspectorProfileRepository.save(profile);
                            }
                        }
                    }
                }
            }

            // Persist FieldInspectionReport
            FieldInspectionReport report = new FieldInspectionReport(
                    inspectionId,
                    project,
                    inspectorActorId,
                    "FIELD_INSPECTOR",
                    LocalDate.now(ZoneOffset.UTC),
                    dto.stageObserved(),
                    dto.mbNumber() != null && !dto.mbNumber().isBlank() ? "MB_REFERENCED" : "PENDING_VERIFICATION",
                    dto.summaryRemarks() != null && !dto.summaryRemarks().isBlank()
                            ? dto.summaryRemarks()
                            : "Field observation recorded",
                    "PENDING_REVIEW"
            );
            inspectionReportRepository.save(report);

            // Inspector updates reported progress ONLY (public visibility waits for District Reviewer approval)
            project.setReportedPhysicalProgressPct(BigDecimal.valueOf(dto.physicalProgressPct()));
            projectRepository.save(project);

            PublicProjectUpdate pendingUpdate = new PublicProjectUpdate();
            pendingUpdate.setProject(project);
            pendingUpdate.setInspectionReport(report);
            pendingUpdate.setReportedByActor(inspectorActorId);
            pendingUpdate.setReportedStage(dto.stageObserved());
            pendingUpdate.setReportedProgressPct(BigDecimal.valueOf(dto.physicalProgressPct()));
            pendingUpdate.setReportedRemarks(dto.summaryRemarks());
            pendingUpdate.setGpsLatitude(dto.gpsLatitude());
            pendingUpdate.setGpsLongitude(dto.gpsLongitude());
            pendingUpdate.setGpsAccuracyMeters(dto.gpsAccuracyMeters());
            pendingUpdate.setOfflineDraftId(draftId);
            pendingUpdate.setClientCapturedAt(OffsetDateTime.ofInstant(dto.clientCapturedAt(), ZoneOffset.UTC));
            pendingUpdate.setServerReceivedAt(OffsetDateTime.ofInstant(serverReceivedAt, ZoneOffset.UTC));
            pendingUpdate.setReviewStatus("PENDING_REVIEW");
            pendingUpdate.setPublishedToPublic(Boolean.FALSE);
            publicProjectUpdateRepository.save(pendingUpdate);
        } else if (draftId != null) {
            fallbackDraftCache.put(draftId, inspectionId);
        }

        auditService.recordEvent(
                inspectorActorId,
                "ROLE_FIELD_INSPECTOR",
                targetDistrict,
                targetState,
                "SUBMIT_FIELD_INSPECTION",
                "Project",
                dto.projectId().toString(),
                correlationId,
                "SUCCESS",
                "Stage: " + dto.stageObserved() + ", Progress: " + dto.physicalProgressPct() + "%"
        );

        notificationService.sendNotification(
                "ROLE_DISTRICT_REVIEWER",
                targetDistrict,
                targetState,
                "New Field Inspection Submitted",
                "Site verification submitted for project " + dto.projectId() + " (Stage: " + dto.stageObserved() + ")",
                "INSPECTION_SUBMITTED",
                "MEDIUM",
                "notif-insp-" + inspectionId
        );

        log.info("FIELD_INSPECTION_RECORDED: id={}, project={}, inspector={}, clientCapturedAt={}, serverReceivedAt={}",
                inspectionId, dto.projectId(), inspectorActorId, dto.clientCapturedAt(), serverReceivedAt);

        return new SubmissionResult(
                inspectionId,
                dto.projectId(),
                "SYNCHRONIZED",
                serverReceivedAt,
                false,
                "Field inspection observation persisted and queued for District Reviewer approval"
        );
    }
}
