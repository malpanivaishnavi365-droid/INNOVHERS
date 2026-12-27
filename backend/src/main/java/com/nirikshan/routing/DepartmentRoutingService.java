package com.nirikshan.routing;

import com.nirikshan.audit.AuditService;
import com.nirikshan.notification.NotificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Department-specific Field Inspector routing service.
 * Enforces strict specialization + district + jurisdiction matching, workload balancing,
 * assignment history preservation, and UNASSIGNED_ESCALATION when no valid inspector exists.
 */
@Service
public class DepartmentRoutingService {

    private static final Logger log = LoggerFactory.getLogger(DepartmentRoutingService.class);

    public static final String STATUS_ASSIGNED = "ASSIGNED";
    public static final String STATUS_PENDING_DISTRICT_REVIEW = "PENDING_DISTRICT_REVIEW";
    public static final String STATUS_UNASSIGNED_ESCALATION = "UNASSIGNED_ESCALATION";
    public static final String STATUS_SUBMITTED = "SUBMITTED";

    /**
     * Explicit compatibility mapping used only for inspector specialization lookup.
     * The registry department and persisted case assignment remain D001.
     */
    private static final Map<String, String> INSPECTOR_SPECIALIZATION_BY_DEPARTMENT = Map.of(
            "D001", "ROADS_CIVIL"
    );

    private static Optional<String> resolveInspectorSpecialization(String departmentCode) {
        String normalized = departmentCode.trim().toUpperCase(Locale.ROOT);
        String mapped = INSPECTOR_SPECIALIZATION_BY_DEPARTMENT.get(normalized);
        if (mapped != null) return Optional.of(mapped);
        if (normalized.matches("D\\d{3}")) return Optional.empty();
        return Optional.of(normalized);
    }

    public record RoutingRequest(
            String targetType,
            UUID targetId,
            String workCodeOrRef,
            String category,
            String district,
            String state,
            String blockTehsil,
            String villageTown,
            String priority,
            String assignedByActor,
            String actorProvenance
    ) {}

    private final DepartmentRepository departmentRepository;
    private final InspectorProfileRepository inspectorProfileRepository;
    private final CaseAssignmentRepository caseAssignmentRepository;
    private final CaseAssignmentHistoryRepository historyRepository;
    private final NotificationService notificationService;
    private final AuditService auditService;
    private volatile Map<String, String> configurableCategoryMap = Map.of();

    public DepartmentRoutingService(
            DepartmentRepository departmentRepository,
            InspectorProfileRepository inspectorProfileRepository,
            CaseAssignmentRepository caseAssignmentRepository,
            CaseAssignmentHistoryRepository historyRepository,
            NotificationService notificationService,
            AuditService auditService) {
        this.departmentRepository = departmentRepository;
        this.inspectorProfileRepository = inspectorProfileRepository;
        this.caseAssignmentRepository = caseAssignmentRepository;
        this.historyRepository = historyRepository;
        this.notificationService = notificationService;
        this.auditService = auditService;
    }

    public void setConfigurableCategoryMap(Map<String, String> overrides) {
        this.configurableCategoryMap = overrides != null ? Map.copyOf(overrides) : Map.of();
    }

    public String resolveDepartmentCodeForCategory(String category) {
        if (category != null && !category.isBlank()) {
            String key = category.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
            String override = configurableCategoryMap.get(key);
            if (override != null && !override.isBlank()) {
                return override.trim().toUpperCase(Locale.ROOT);
            }
        }
        return resolveDepartmentCode(category);
    }

    public static String resolveDepartmentCode(String category) {
        if (category == null || category.isBlank()) {
            return "COMMUNITY_BUILDINGS";
        }
        String norm = category.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
        return switch (norm) {
            case "C001" -> "D001";
            case "WATER", "DRINKING_WATER", "WATER_SUPPLY", "SANITATION_WATER", "HANDPUMP", "TUBEWELL" -> "WATER";
            case "HEALTH", "HEALTH_INFRASTRUCTURE", "HEALTHCARE", "HOSPITAL", "CLINIC" -> "HEALTH";
            case "ROADS", "ROADS_CIVIL", "ROADS_AND_CIVIL_WORKS", "CIVIL_WORKS", "ROADS_BRIDGES", "DRAINAGE" -> "ROADS_CIVIL";
            case "EDUCATION", "EDUCATION_INFRASTRUCTURE", "SCHOOL", "CLASSROOM", "LIBRARY" -> "EDUCATION";
            case "ELECTRICAL", "ELECTRICAL_INFRASTRUCTURE", "ENERGY", "SOLAR", "SOLAR_LIGHTING", "STREET_LIGHT" -> "ELECTRICAL";
            default -> "COMMUNITY_BUILDINGS";
        };
    }

    public static Optional<String> resolveSupportedLegacyDepartmentCode(String category) {
        if (category == null || category.isBlank()) return Optional.empty();
        String norm = category.trim().toUpperCase(Locale.ROOT).replace('-', '_').replace(' ', '_');
        return switch (norm) {
            case "C001", "D001" -> Optional.of("D001");
            case "WATER", "DRINKING_WATER", "WATER_SUPPLY", "SANITATION_WATER", "HANDPUMP", "TUBEWELL" -> Optional.of("WATER");
            case "HEALTH", "HEALTH_INFRASTRUCTURE", "HEALTHCARE", "HOSPITAL", "CLINIC" -> Optional.of("HEALTH");
            case "ROADS", "ROADS_CIVIL", "ROADS_AND_CIVIL_WORKS", "CIVIL_WORKS", "ROADS_BRIDGES", "DRAINAGE" -> Optional.of("ROADS_CIVIL");
            case "EDUCATION", "EDUCATION_INFRASTRUCTURE", "SCHOOL", "CLASSROOM", "LIBRARY" -> Optional.of("EDUCATION");
            case "ELECTRICAL", "ELECTRICAL_INFRASTRUCTURE", "ENERGY", "SOLAR", "SOLAR_LIGHTING", "STREET_LIGHT" -> Optional.of("ELECTRICAL");
            case "COMMUNITY_BUILDINGS", "COMMUNITY_INFRASTRUCTURE" -> Optional.of("COMMUNITY_BUILDINGS");
            default -> Optional.empty();
        };
    }

    @Transactional
    public CaseAssignment routeAndAssign(RoutingRequest req) {
        return routeAndAssign(req, resolveDepartmentCodeForCategory(req.category()));
    }

    @Transactional
    public CaseAssignment routeAndAssign(RoutingRequest req, String validatedDepartmentCode) {
        if (validatedDepartmentCode == null || validatedDepartmentCode.isBlank()) {
            throw new IllegalArgumentException("A validated department code is required for routing.");
        }
        String deptCode = validatedDepartmentCode.trim().toUpperCase(Locale.ROOT);
        Department dept = departmentRepository.findByCodeIgnoreCase(deptCode)
                .filter(found -> Boolean.TRUE.equals(found.getActive()))
                .orElse(null);

        String district = req.district() != null ? req.district().trim() : "";
        String state = req.state() != null ? req.state().trim() : "";
        String priority = normalizePriority(req.priority());
        String provenance = (req.actorProvenance() != null && !req.actorProvenance().isBlank())
                ? req.actorProvenance().trim()
                : "SYSTEM";
        String actor = (req.assignedByActor() != null && !req.assignedByActor().isBlank())
                ? req.assignedByActor().trim()
                : "system-router";

        CaseAssignment assignment = new CaseAssignment();
        assignment.setTargetType(req.targetType());
        assignment.setTargetId(req.targetId());
        assignment.setWorkCodeOrRef(req.workCodeOrRef());
        assignment.setCategory(req.category() != null ? req.category() : deptCode);
        assignment.setDepartment(dept);
        assignment.setDistrict(district.isBlank() ? "UNSPECIFIED" : district);
        assignment.setState(state.isBlank() ? "UNSPECIFIED" : state);
        assignment.setBlockTehsil(req.blockTehsil());
        assignment.setVillageTown(req.villageTown());
        assignment.setPriority(priority);
        assignment.setAssignedByActor(actor);
        assignment.setActorProvenance(provenance);

        boolean isReviewerFirstDistrict = "REQUEST".equalsIgnoreCase(req.targetType())
                && ("varanasi".equalsIgnoreCase(district) || "gorakhpur".equalsIgnoreCase(district));

        if (isReviewerFirstDistrict) {
            assignment.setStatus(STATUS_PENDING_DISTRICT_REVIEW);
            assignment.setRoutingReason(String.format(
                    "District reviewer-first policy for %s: complaint routed to District Reviewer first to validate department (%s) and assign an authorized inspector.",
                    district, deptCode));
            CaseAssignment saved = caseAssignmentRepository.save(assignment);
            recordHistory(saved, null, STATUS_PENDING_DISTRICT_REVIEW, null, null, saved.getRoutingReason(), actor);

            notificationService.sendNotification(
                    "ROLE_DISTRICT_REVIEWER",
                    district,
                    state.isBlank() ? "Uttar Pradesh" : state,
                    "New Complaint for District Review (" + deptCode + ")",
                    "Grievance " + req.workCodeOrRef() + " in " + district + " requires District Reviewer validation and department/inspector assignment.",
                    "DISTRICT_REVIEW_REQUIRED",
                    priority,
                    "notif-reviewer-first-" + saved.getId()
            );

            auditService.recordEvent(
                    actor,
                    provenance,
                    district,
                    state,
                    "ROUTE_CASE_DISTRICT_REVIEWER_FIRST",
                    req.targetType(),
                    req.targetId().toString(),
                    "route-" + saved.getId(),
                    "SUCCESS",
                    saved.getRoutingReason()
            );
            return saved;
        }

        String inspectorSpecialization = resolveInspectorSpecialization(deptCode).orElse(null);
        List<InspectorProfile> candidates = district.isBlank() || inspectorSpecialization == null
                ? List.of()
                : inspectorProfileRepository
                        .findBySpecializationIgnoreCaseAndDistrictIgnoreCaseAndAvailableTrue(inspectorSpecialization, district)
                        .stream()
                        .filter(p -> state.isBlank() || state.equalsIgnoreCase(p.getState()))
                        .filter(p -> p.getActiveWorkload() < p.getMaxWorkload())
                        .toList();

        if (candidates.isEmpty()) {
            assignment.setStatus(STATUS_UNASSIGNED_ESCALATION);
            assignment.setRoutingReason(String.format(
                    "No available %s inspector with capacity in district '%s' (state '%s'). Placed in UNASSIGNED_ESCALATION queue without cross-department misrouting.",
                    deptCode, district, state));
            CaseAssignment saved = caseAssignmentRepository.save(assignment);
            recordHistory(saved, null, STATUS_UNASSIGNED_ESCALATION, null, null, saved.getRoutingReason(), actor);

            notificationService.sendNotification(
                    "ROLE_DISTRICT_REVIEWER",
                    district.isBlank() ? null : district,
                    state.isBlank() ? null : state,
                    "Unassigned Inspection Escalation (" + deptCode + ")",
                    "No eligible " + deptCode + " inspector available for " + req.workCodeOrRef() + ". Manual escalation required.",
                    "UNASSIGNED_ESCALATION",
                    priority,
                    "notif-unassigned-" + saved.getId()
            );

            auditService.recordEvent(
                    actor,
                    provenance,
                    district,
                    state,
                    "ROUTE_CASE_UNASSIGNED",
                    req.targetType(),
                    req.targetId().toString(),
                    "route-" + saved.getId(),
                    "ESCALATED",
                    saved.getRoutingReason()
            );
            log.warn("Case {} ({}) placed in UNASSIGNED_ESCALATION: {}", req.targetId(), deptCode, saved.getRoutingReason());
            return saved;
        }

        InspectorProfile selected = candidates.stream()
                .max(Comparator
                        .comparingDouble((InspectorProfile p) -> computeAssignmentScore(p, deptCode, req.blockTehsil(), req.villageTown()))
                        .thenComparing(InspectorProfile::getActorRef, Comparator.reverseOrder()))
                .orElseThrow();

        String selectedSpecialization = resolveInspectorSpecialization(deptCode).orElse(deptCode);
        double dScore = selectedSpecialization.equalsIgnoreCase(selected.getSpecialization()) ? 1.0 : 0.0;
        double jScore = normalizedJurisdictionScore(selected, req.blockTehsil(), req.villageTown());
        double wScore = normalizedWorkloadScore(selected);
        double aScore = Boolean.TRUE.equals(selected.getAvailable()) ? 1.0 : 0.0;
        double totalScore = 0.35 * dScore + 0.30 * jScore + 0.20 * wScore + 0.15 * aScore;

        selected.setActiveWorkload(selected.getActiveWorkload() + 1);
        inspectorProfileRepository.save(selected);

        String reason = String.format(
                Locale.ROOT,
                "Matched specialization=%s, district=%s, block=%s, workload=%d/%d, priority=%s, score=%.3f (0.35*D=%.2f + 0.30*J=%.2f + 0.20*W=%.2f + 0.15*A=%.2f)",
                deptCode,
                selected.getDistrict(),
                selected.getBlockTehsil() != null ? selected.getBlockTehsil() : "district-wide",
                selected.getActiveWorkload(),
                selected.getMaxWorkload(),
                priority,
                totalScore,
                dScore,
                jScore,
                wScore,
                aScore);

        assignment.setInspector(selected);
        assignment.setInspectorActorRef(selected.getActorRef());
        assignment.setStatus(STATUS_ASSIGNED);
        assignment.setRoutingReason(reason);
        CaseAssignment saved = caseAssignmentRepository.save(assignment);

        recordHistory(saved, null, STATUS_ASSIGNED, null, selected.getActorRef(), reason, actor);

        notificationService.sendNotification(
                "ROLE_FIELD_INSPECTOR",
                selected.getDistrict(),
                selected.getState(),
                "New " + deptCode + " Inspection Assigned",
                "Assigned " + req.workCodeOrRef() + " in " + selected.getDistrict() + " (" + priority + " priority).",
                "INSPECTION_ASSIGNED",
                priority,
                "notif-assign-" + saved.getId()
        );

        auditService.recordEvent(
                actor,
                provenance,
                selected.getDistrict(),
                selected.getState(),
                "ROUTE_CASE_ASSIGNED",
                req.targetType(),
                req.targetId().toString(),
                "route-" + saved.getId(),
                "SUCCESS",
                "Assigned to " + selected.getActorRef() + ": " + reason
        );

        return saved;
    }

    /**
     * Assignment suitability score: S = 0.35*D + 0.30*J + 0.20*W + 0.15*A
     */
    public double computeAssignmentScore(InspectorProfile p, String deptCode, String block, String village) {
        String specialization = resolveInspectorSpecialization(deptCode).orElse(deptCode);
        double d = specialization.equalsIgnoreCase(p.getSpecialization()) ? 1.0 : 0.0;
        double j = normalizedJurisdictionScore(p, block, village);
        double w = normalizedWorkloadScore(p);
        double a = Boolean.TRUE.equals(p.getAvailable()) ? 1.0 : 0.0;
        return 0.35 * d + 0.30 * j + 0.20 * w + 0.15 * a;
    }

    private double normalizedJurisdictionScore(InspectorProfile p, String block, String village) {
        double score = 0.50; // Base district match
        if (block != null && !block.isBlank() && p.getBlockTehsil() != null
                && p.getBlockTehsil().trim().equalsIgnoreCase(block.trim())) {
            score += 0.25;
        }
        if (village != null && !village.isBlank() && p.getVillageTown() != null
                && p.getVillageTown().trim().equalsIgnoreCase(village.trim())) {
            score += 0.25;
        }
        return Math.min(1.0, score);
    }

    private double normalizedWorkloadScore(InspectorProfile p) {
        int maxW = p.getMaxWorkload() != null && p.getMaxWorkload() > 0 ? p.getMaxWorkload() : 10;
        int activeW = p.getActiveWorkload() != null ? p.getActiveWorkload() : 0;
        return Math.max(0.0, Math.min(1.0, (double) (maxW - activeW) / maxW));
    }

    private String normalizePriority(String priority) {
        if (priority == null || priority.isBlank()) return "MEDIUM";
        String p = priority.trim().toUpperCase(Locale.ROOT);
        return switch (p) {
            case "CRITICAL", "HIGH", "MEDIUM", "LOW" -> p;
            default -> "MEDIUM";
        };
    }

    private void recordHistory(
            CaseAssignment assignment,
            String prevStatus,
            String newStatus,
            String prevInspector,
            String newInspector,
            String reason,
            String changedBy) {
        CaseAssignmentHistory h = new CaseAssignmentHistory();
        h.setAssignment(assignment);
        h.setPreviousStatus(prevStatus);
        h.setNewStatus(newStatus);
        h.setPreviousInspectorRef(prevInspector);
        h.setNewInspectorRef(newInspector);
        h.setReason(reason);
        h.setChangedByActor(changedBy);
        historyRepository.save(h);
    }
}
