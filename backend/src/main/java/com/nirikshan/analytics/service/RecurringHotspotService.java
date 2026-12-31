package com.nirikshan.analytics.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nirikshan.analytics.entity.IncidentGroup;
import com.nirikshan.analytics.entity.RecurringHotspotAssessment;
import com.nirikshan.analytics.repository.IncidentGroupRepository;
import com.nirikshan.analytics.repository.RecurringHotspotAssessmentRepository;
import com.nirikshan.audit.AuditService;
import com.nirikshan.citizen.entity.CitizenDevelopmentRequest;
import com.nirikshan.citizen.entity.FieldEvidenceAssessment;
import com.nirikshan.citizen.repository.CitizenDevelopmentRequestRepository;
import com.nirikshan.citizen.repository.FieldEvidenceAssessmentRepository;
import com.nirikshan.citizen.service.ImageForensicsExtractor;
import com.nirikshan.notification.NotificationService;
import com.nirikshan.security.ProjectSecurityService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;

/**
 * Extension 06: Incident Grouping, Recurring Hotspot Detection, Advisory Root-Cause Hypotheses,
 * and Preventive Inspection Workflow.
 *
 * Strictly distinct from duplicate complaint detection:
 *  - Multiple reports of the SAME physical incident (close in time & locality with no intervening repair)
 *    are grouped into ONE IncidentGroup.
 *  - Multiple SEPARATE incidents separated in time (or recurring after an earlier repair) in the same
 *    locality & category form a RecurringHotspotAssessment.
 *  - Root causes are advisory hypotheses with explicit uncertainty; officer review is mandatory.
 */
@Service
public class RecurringHotspotService {

    public static final int INCIDENT_MERGE_WINDOW_DAYS = 7;
    public static final int MIN_SEPARATION_DAYS_FOR_RECURRING = 14;
    public static final double PROXIMITY_THRESHOLD_METERS = 500.0;
    private static final Set<String> VALID_REVIEW_DECISIONS = Set.of(
            "ACCEPTED_FOR_INSPECTION", "REJECTED", "ADDITIONAL_EVIDENCE_REQUESTED", "INSPECTION_COMPLETED"
    );

    public record IncidentGroupDto(
            UUID id,
            String incidentKey,
            String category,
            String state,
            String district,
            String blockTaluka,
            String villageLocality,
            Double latitude,
            Double longitude,
            String geoConfidence,
            OffsetDateTime firstReportedAt,
            OffsetDateTime lastReportedAt,
            int reportCount,
            List<String> grievanceRefs,
            boolean repairRecorded,
            OffsetDateTime latestRepairAt,
            String fieldVerificationStatus
    ) {}

    public record HotspotAssessmentDto(
            UUID id,
            String hotspotKey,
            String state,
            String district,
            String blockTaluka,
            String villageLocality,
            String category,
            Double latitude,
            Double longitude,
            String geoConfidence,
            int distinctIncidentCount,
            int totalReportCount,
            List<String> incidentIds,
            List<String> supportingGrievanceRefs,
            List<String> incidentDates,
            List<String> earlierRepairDates,
            List<String> fieldVerificationStatuses,
            String patternSummary,
            String rootCauseHypothesis,
            String supportingEvidenceSummary,
            String missingInfoUncertainty,
            String evidenceStrength,
            String recommendedInspection,
            String recommendationReason,
            String reviewStatus,
            String reviewedByActor,
            String reviewedByRole,
            String reviewerNotes,
            OffsetDateTime reviewedAt
    ) {}

    public record HotspotAnalysisSummary(
            List<IncidentGroupDto> incidentGroups,
            List<HotspotAssessmentDto> recurringHotspots
    ) {}

    private final CitizenDevelopmentRequestRepository requestRepository;
    private final FieldEvidenceAssessmentRepository evidenceRepository;
    private final IncidentGroupRepository incidentGroupRepository;
    private final RecurringHotspotAssessmentRepository hotspotRepository;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final RestTemplate restTemplate = new RestTemplate();

    @Value("${nirikshan.ai-service.base-url:http://localhost:8000}")
    private String aiServiceBaseUrl;

    @Autowired
    public RecurringHotspotService(
            CitizenDevelopmentRequestRepository requestRepository,
            FieldEvidenceAssessmentRepository evidenceRepository,
            IncidentGroupRepository incidentGroupRepository,
            RecurringHotspotAssessmentRepository hotspotRepository,
            AuditService auditService,
            NotificationService notificationService) {
        this.requestRepository = requestRepository;
        this.evidenceRepository = evidenceRepository;
        this.incidentGroupRepository = incidentGroupRepository;
        this.hotspotRepository = hotspotRepository;
        this.auditService = auditService;
        this.notificationService = notificationService;
    }

    @Transactional
    public HotspotAnalysisSummary analyzeAndPersist(ProjectSecurityService.UserGeographicScope scope) {
        List<CitizenDevelopmentRequest> all = requestRepository.findAll().stream()
                .filter(r -> withinScope(r.getState(), r.getDistrict(), scope))
                .sorted(Comparator.comparing(r -> r.getCreatedAt() != null ? r.getCreatedAt() : OffsetDateTime.now()))
                .toList();

        // Map requestId -> latest FieldEvidenceAssessment
        Map<UUID, FieldEvidenceAssessment> latestEvidence = new HashMap<>();
        for (FieldEvidenceAssessment ev : evidenceRepository.findAll()) {
            latestEvidence.merge(ev.getRequestId(), ev, (a, b) ->
                    a.getCreatedAt().isAfter(b.getCreatedAt()) ? a : b);
        }

        List<IncidentCluster> clusters = buildIncidentClusters(all, latestEvidence);
        List<IncidentGroupDto> savedGroups = new ArrayList<>();
        for (IncidentCluster c : clusters) {
            IncidentGroup ig = persistIncidentGroup(c);
            savedGroups.add(toGroupDto(ig));
        }

        // Group IncidentClusters by locality + category to detect recurring patterns
        Map<String, List<IncidentCluster>> byLocalityCat = new LinkedHashMap<>();
        for (IncidentCluster c : clusters) {
            String key = normalizeKey(c.state) + "|" + normalizeKey(c.district) + "|"
                    + normalizeKey(c.villageLocality) + "|" + canonicalCategory(c.category);
            byLocalityCat.computeIfAbsent(key, k -> new ArrayList<>()).add(c);
        }

        List<HotspotAssessmentDto> savedHotspots = new ArrayList<>();
        for (Map.Entry<String, List<IncidentCluster>> entry : byLocalityCat.entrySet()) {
            List<IncidentCluster> localClusters = entry.getValue();
            if (isRecurringPattern(localClusters)) {
                RecurringHotspotAssessment rha = persistHotspot(entry.getKey(), localClusters);
                savedHotspots.add(toHotspotDto(rha));
            }
        }

        return new HotspotAnalysisSummary(savedGroups, savedHotspots);
    }

    @Transactional(readOnly = true)
    public HotspotAnalysisSummary listScoped(ProjectSecurityService.UserGeographicScope scope) {
        List<IncidentGroupDto> groups = incidentGroupRepository.findAllByOrderByLastReportedAtDesc().stream()
                .filter(g -> withinScope(g.getState(), g.getDistrict(), scope))
                .map(this::toGroupDto)
                .toList();
        List<HotspotAssessmentDto> hotspots = hotspotRepository.findAllByOrderByUpdatedAtDesc().stream()
                .filter(h -> withinScope(h.getState(), h.getDistrict(), scope))
                .map(this::toHotspotDto)
                .toList();
        return new HotspotAnalysisSummary(groups, hotspots);
    }

    @Transactional
    public HotspotAssessmentDto reviewRecommendation(
            UUID hotspotId,
            String decision,
            String notes,
            String actor,
            String actorRole,
            ProjectSecurityService.UserGeographicScope scope) {
        RecurringHotspotAssessment rha = hotspotRepository.findById(hotspotId)
                .orElseThrow(() -> new IllegalArgumentException("Hotspot assessment not found: " + hotspotId));
        if (!withinScope(rha.getState(), rha.getDistrict(), scope)) {
            throw new AccessDeniedException("Cross-district hotspot review is denied.");
        }
        String norm = decision != null ? decision.trim().toUpperCase(Locale.ROOT) : "";
        if (!VALID_REVIEW_DECISIONS.contains(norm)) {
            throw new IllegalArgumentException("Invalid hotspot review decision: " + decision);
        }
        rha.setReviewStatus(norm);
        rha.setReviewedByActor(actor != null ? actor : "officer");
        rha.setReviewedByRole(actorRole != null ? actorRole : "ROLE_DISTRICT_REVIEWER");
        rha.setReviewerNotes(notes != null && !notes.isBlank() ? notes.trim() : norm);
        rha.setReviewedAt(OffsetDateTime.now());
        rha = hotspotRepository.save(rha);

        auditService.recordEvent(
                rha.getReviewedByActor(),
                rha.getReviewedByRole(),
                rha.getDistrict(),
                rha.getState(),
                "HOTSPOT_INSPECTION_REVIEWED",
                "RecurringHotspotAssessment",
                rha.getHotspotKey(),
                "hotspot-review-" + rha.getId() + "-" + norm,
                norm,
                rha.getReviewerNotes()
        );
        return toHotspotDto(rha);
    }

    /**
     * Reproducible synthetic demonstration comparing:
     *   Demo A: 3 reports of ONE water leak in Locality A (10-11 Jan) -> 1 IncidentGroup, 0 hotspots.
     *   Demo B: 3 separate leaks in Locality B (Jan, Apr, Aug) with earlier repairs -> 3 incidents, 1 recurring hotspot.
     * Never writes synthetic data to production tables.
     */
    public Map<String, Object> runSyntheticDemoComparison() {
        List<SyntheticReport> demoAReports = List.of(
                new SyntheticReport("GRV-DEMO-001", "WATER", "Maharashtra", "Nanded", "Locality A", 19.1383, 77.3210,
                        OffsetDateTime.of(2026, 1, 10, 9, 0, 0, 0, ZoneOffset.UTC), false, null, null),
                new SyntheticReport("GRV-DEMO-002", "WATER", "Maharashtra", "Nanded", "Locality A", 19.1384, 77.3211,
                        OffsetDateTime.of(2026, 1, 10, 14, 0, 0, 0, ZoneOffset.UTC), false, null, null),
                new SyntheticReport("GRV-DEMO-003", "WATER", "Maharashtra", "Nanded", "Locality A", 19.1385, 77.3210,
                        OffsetDateTime.of(2026, 1, 11, 11, 0, 0, 0, ZoneOffset.UTC), false, null, null)
        );
        List<IncidentCluster> demoAClusters = buildClustersFromSynthetic(demoAReports);
        boolean demoARecurring = isRecurringPattern(demoAClusters);

        List<SyntheticReport> demoBReports = List.of(
                new SyntheticReport("GRV-DEMO-101", "WATER", "Maharashtra", "Nanded", "Locality B", 19.1520, 77.3350,
                        OffsetDateTime.of(2026, 1, 10, 10, 0, 0, 0, ZoneOffset.UTC), true,
                        OffsetDateTime.of(2026, 1, 20, 16, 0, 0, 0, ZoneOffset.UTC), "MATCHED"),
                new SyntheticReport("GRV-DEMO-145", "WATER", "Maharashtra", "Nanded", "Locality B", 19.1521, 77.3351,
                        OffsetDateTime.of(2026, 4, 12, 10, 0, 0, 0, ZoneOffset.UTC), true,
                        OffsetDateTime.of(2026, 4, 24, 15, 0, 0, 0, ZoneOffset.UTC), "MATCHED"),
                new SyntheticReport("GRV-DEMO-190", "WATER", "Maharashtra", "Nanded", "Locality B", 19.1520, 77.3352,
                        OffsetDateTime.of(2026, 8, 15, 10, 0, 0, 0, ZoneOffset.UTC), false, null, "PENDING")
        );
        List<IncidentCluster> demoBClusters = buildClustersFromSynthetic(demoBReports);
        boolean demoBRecurring = isRecurringPattern(demoBClusters);
        Map<String, Object> rootCause = buildRootCause(
                "WATER", "Locality B, Nanded", demoBClusters.size(), 3,
                List.of("GRV-DEMO-101", "GRV-DEMO-145", "GRV-DEMO-190"),
                List.of("2026-01-10", "2026-04-12", "2026-08-15"),
                List.of("2026-01-20", "2026-04-24"),
                "EXACT_COORDINATES"
        );

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dataOrigin", "SYNTHETIC_DEMO_DATA");
        out.put("persistedToProduction", false);
        out.put("demoA_singleIncidentMultipleReports", Map.of(
                "locality", "Locality A, Nanded",
                "totalReports", demoAReports.size(),
                "distinctIncidentCount", demoAClusters.size(),
                "recurringHotspotDetected", demoARecurring,
                "grievanceRefs", List.of("GRV-DEMO-001", "GRV-DEMO-002", "GRV-DEMO-003"),
                "explanation", "Three reports within 24 hours at the same location represent ONE probable incident, not a recurring infrastructure failure."
        ));
        out.put("demoB_recurringHotspotAfterRepairs", Map.of(
                "locality", "Locality B, Nanded",
                "totalReports", demoBReports.size(),
                "distinctIncidentCount", demoBClusters.size(),
                "recurringHotspotDetected", demoBRecurring,
                "grievanceRefs", List.of("GRV-DEMO-101", "GRV-DEMO-145", "GRV-DEMO-190"),
                "incidentDates", List.of("2026-01-10", "2026-04-12", "2026-08-15"),
                "earlierRepairDates", List.of("2026-01-20", "2026-04-24"),
                "rootCauseAnalysis", rootCause,
                "reviewStatus", "PENDING_REVIEW"
        ));
        return out;
    }

    // --- Internal clustering & analysis helpers ---

    private static class IncidentCluster {
        String category, state, district, blockTaluka, villageLocality;
        Double lat, lon;
        String geoConfidence = "LOCALITY_HIERARCHY";
        OffsetDateTime firstReportedAt, lastReportedAt;
        List<String> refs = new ArrayList<>();
        boolean repairRecorded = false;
        OffsetDateTime latestRepairAt;
        String fieldVerificationStatus = "UNAVAILABLE";
    }

    private record SyntheticReport(
            String ref, String category, String state, String district, String locality,
            Double lat, Double lon, OffsetDateTime createdAt, boolean repaired, OffsetDateTime repairAt, String verStatus
    ) {}

    private List<IncidentCluster> buildClustersFromSynthetic(List<SyntheticReport> reports) {
        List<IncidentCluster> clusters = new ArrayList<>();
        for (SyntheticReport r : reports) {
            IncidentCluster match = null;
            for (IncidentCluster c : clusters) {
                if (canMergeIntoIncident(c, r.category, r.state, r.district, r.locality, r.lat, r.lon, r.createdAt)) {
                    match = c;
                    break;
                }
            }
            if (match == null) {
                match = new IncidentCluster();
                match.category = r.category;
                match.state = r.state;
                match.district = r.district;
                match.villageLocality = r.locality;
                match.lat = r.lat;
                match.lon = r.lon;
                match.geoConfidence = (r.lat != null && r.lon != null) ? "EXACT_COORDINATES" : "LOCALITY_HIERARCHY";
                match.firstReportedAt = r.createdAt;
                match.lastReportedAt = r.createdAt;
                clusters.add(match);
            } else if (r.createdAt.isAfter(match.lastReportedAt)) {
                match.lastReportedAt = r.createdAt;
            }
            match.refs.add(r.ref);
            if (r.repaired) {
                match.repairRecorded = true;
                match.latestRepairAt = r.repairAt;
            }
            if (r.verStatus != null) match.fieldVerificationStatus = r.verStatus;
        }
        return clusters;
    }

    private List<IncidentCluster> buildIncidentClusters(
            List<CitizenDevelopmentRequest> requests,
            Map<UUID, FieldEvidenceAssessment> evidenceMap) {
        List<IncidentCluster> clusters = new ArrayList<>();
        for (CitizenDevelopmentRequest r : requests) {
            OffsetDateTime created = r.getCreatedAt() != null ? r.getCreatedAt() : OffsetDateTime.now();
            Double lat = r.getLatitude() != null ? r.getLatitude().doubleValue() : null;
            Double lon = r.getLongitude() != null ? r.getLongitude().doubleValue() : null;
            String cat = r.getCategory() != null ? r.getCategory().trim().toUpperCase(Locale.ROOT) : "GENERAL";
            String st = r.getState() != null ? r.getState().trim() : "Unknown";
            String dist = r.getDistrict() != null ? r.getDistrict().trim() : "Unknown";
            String loc = r.getVillageLocality() != null ? r.getVillageLocality().trim() : "Unknown";

            IncidentCluster match = null;
            for (IncidentCluster c : clusters) {
                if (canMergeIntoIncident(c, cat, st, dist, loc, lat, lon, created)) {
                    match = c;
                    break;
                }
            }
            if (match == null) {
                match = new IncidentCluster();
                match.category = cat;
                match.state = st;
                match.district = dist;
                match.blockTaluka = r.getBlockTaluka();
                match.villageLocality = loc;
                match.lat = lat;
                match.lon = lon;
                match.geoConfidence = (lat != null && lon != null) ? "EXACT_COORDINATES" : "LOCALITY_HIERARCHY";
                match.firstReportedAt = created;
                match.lastReportedAt = created;
                clusters.add(match);
            } else {
                if (created.isAfter(match.lastReportedAt)) match.lastReportedAt = created;
                if (match.lat == null && lat != null) {
                    match.lat = lat;
                    match.lon = lon;
                    match.geoConfidence = "EXACT_COORDINATES";
                }
            }
            match.refs.add(r.getReferenceId());

            OffsetDateTime repairAt = r.getClosedAt() != null ? r.getClosedAt()
                    : (r.getDistrictApprovedAt() != null ? r.getDistrictApprovedAt() : r.getInspectorVerifiedAt());
            if (repairAt != null || "CLOSED".equalsIgnoreCase(r.getStatus())
                    || "FIELD_VERIFICATION_COMPLETED".equalsIgnoreCase(r.getStatus())) {
                match.repairRecorded = true;
                if (repairAt != null && (match.latestRepairAt == null || repairAt.isAfter(match.latestRepairAt))) {
                    match.latestRepairAt = repairAt;
                }
            }
            FieldEvidenceAssessment ev = evidenceMap.get(r.getId());
            if (ev != null) {
                match.fieldVerificationStatus = ev.getOverallStatus();
            } else if (r.getInspectorVerifiedAt() != null) {
                match.fieldVerificationStatus = "INSPECTOR_VERIFIED";
            }
        }
        return clusters;
    }

    private boolean canMergeIntoIncident(
            IncidentCluster c, String cat, String st, String dist, String loc,
            Double lat, Double lon, OffsetDateTime created) {
        if (!canonicalCategory(c.category).equalsIgnoreCase(canonicalCategory(cat))) return false;
        if (!c.state.equalsIgnoreCase(st) || !c.district.equalsIgnoreCase(dist)) return false;
        // If the earlier cluster already had a recorded repair before this new complaint, do NOT merge!
        if (c.repairRecorded && c.latestRepairAt != null && created.isAfter(c.latestRepairAt)) {
            return false;
        }
        long daysApart = Math.abs(Duration.between(c.lastReportedAt, created).toDays());
        if (daysApart > INCIDENT_MERGE_WINDOW_DAYS) return false;

        if (c.lat != null && c.lon != null && lat != null && lon != null) {
            Double distMeters = ImageForensicsExtractor.haversineMeters(c.lat, c.lon, lat, lon);
            return distMeters != null && distMeters <= PROXIMITY_THRESHOLD_METERS;
        }
        return c.villageLocality.equalsIgnoreCase(loc);
    }

    private static String canonicalCategory(String raw) {
        if (raw == null) return "GENERAL";
        String norm = raw.trim().toUpperCase(Locale.ROOT).replace('-', '_').replaceAll("\\s+", "_");
        return switch (norm) {
            case "DRINKING_WATER", "WATER_SUPPLY", "WATER", "WATER_LEAKAGE" -> "WATER";
            case "ROADS", "ROADS_CIVIL", "ROAD_MAINTENANCE", "ROADS_AND_INFRASTRUCTURE" -> "ROADS_CIVIL";
            case "ENERGY", "ELECTRICAL", "ELECTRICITY", "STREET_LIGHTING_AND_ELECTRICITY" -> "ELECTRICITY";
            case "DRAINAGE", "DRAINAGE_AND_FLOODING" -> "DRAINAGE";
            case "SANITATION", "SANITATION_AND_WASTE" -> "SANITATION";
            default -> norm;
        };
    }

    private boolean isRecurringPattern(List<IncidentCluster> clusters) {
        if (clusters.size() < 2) return false;
        List<IncidentCluster> sorted = clusters.stream()
                .sorted(Comparator.comparing(c -> c.firstReportedAt))
                .toList();
        for (int i = 1; i < sorted.size(); i++) {
            IncidentCluster prev = sorted.get(i - 1);
            IncidentCluster curr = sorted.get(i);
            long daysGap = Duration.between(prev.lastReportedAt, curr.firstReportedAt).toDays();
            if (daysGap >= MIN_SEPARATION_DAYS_FOR_RECURRING || prev.repairRecorded) {
                return true;
            }
        }
        return false;
    }

    private IncidentGroup persistIncidentGroup(IncidentCluster c) {
        List<String> sortedRefs = c.refs.stream().sorted().toList();
        String anchorRef = sortedRefs.isEmpty() ? "" : sortedRefs.get(0);
        String key = sha256Short(c.state + "|" + c.district + "|" + c.villageLocality + "|"
                + canonicalCategory(c.category) + "|" + c.firstReportedAt.toLocalDate() + "|" + anchorRef);
        IncidentGroup ig = incidentGroupRepository.findByIncidentKey(key).orElseGet(IncidentGroup::new);
        ig.setIncidentKey(key);
        ig.setCategory(c.category);
        ig.setState(c.state);
        ig.setDistrict(c.district);
        ig.setBlockTaluka(c.blockTaluka);
        ig.setVillageLocality(c.villageLocality);
        ig.setLatitude(c.lat != null ? BigDecimal.valueOf(c.lat) : null);
        ig.setLongitude(c.lon != null ? BigDecimal.valueOf(c.lon) : null);
        ig.setGeoConfidence(c.geoConfidence);
        ig.setFirstReportedAt(c.firstReportedAt);
        ig.setLastReportedAt(c.lastReportedAt);
        ig.setReportCount(sortedRefs.size());
        ig.setGrievanceRefsJson(toJson(sortedRefs));
        ig.setRepairRecorded(c.repairRecorded);
        ig.setLatestRepairAt(c.latestRepairAt);
        ig.setFieldVerificationStatus(c.fieldVerificationStatus);
        return incidentGroupRepository.save(ig);
    }

    private RecurringHotspotAssessment persistHotspot(String localityCatKey, List<IncidentCluster> clusters) {
        String hotspotKey = "HS-" + sha256Short(localityCatKey);
        IncidentCluster first = clusters.get(0);
        List<String> incidentIds = new ArrayList<>();
        List<String> allRefs = new ArrayList<>();
        List<String> dates = new ArrayList<>();
        List<String> repairDates = new ArrayList<>();
        List<String> verStatuses = new ArrayList<>();
        Double lat = null, lon = null;
        String geoConf = "LOCALITY_HIERARCHY";

        for (IncidentCluster c : clusters) {
            List<String> sortedRefs = c.refs.stream().sorted().toList();
            incidentIds.add(sha256Short(c.state + "|" + c.district + "|" + c.villageLocality + "|" + c.category + "|" + String.join(",", sortedRefs)));
            allRefs.addAll(sortedRefs);
            dates.add(c.firstReportedAt.toLocalDate().toString());
            if (c.latestRepairAt != null) repairDates.add(c.latestRepairAt.toLocalDate().toString());
            verStatuses.add(c.fieldVerificationStatus != null ? c.fieldVerificationStatus : "UNAVAILABLE");
            if (lat == null && c.lat != null) {
                lat = c.lat;
                lon = c.lon;
                geoConf = c.geoConfidence;
            }
        }

        Map<String, Object> root = buildRootCause(
                first.category,
                first.villageLocality + ", " + first.district,
                clusters.size(),
                allRefs.size(),
                allRefs,
                dates,
                repairDates,
                geoConf
        );

        RecurringHotspotAssessment rha = hotspotRepository.findByHotspotKey(hotspotKey)
                .orElseGet(RecurringHotspotAssessment::new);
        boolean isNew = rha.getId() == null;
        rha.setHotspotKey(hotspotKey);
        rha.setState(first.state);
        rha.setDistrict(first.district);
        rha.setBlockTaluka(first.blockTaluka);
        rha.setVillageLocality(first.villageLocality);
        rha.setCategory(first.category);
        rha.setLatitude(lat != null ? BigDecimal.valueOf(lat) : null);
        rha.setLongitude(lon != null ? BigDecimal.valueOf(lon) : null);
        rha.setGeoConfidence(geoConf);
        rha.setDistinctIncidentCount(clusters.size());
        rha.setTotalReportCount(allRefs.size());
        rha.setIncidentIdsJson(toJson(incidentIds));
        rha.setSupportingGrievanceRefsJson(toJson(allRefs));
        rha.setIncidentDatesJson(toJson(dates));
        rha.setEarlierRepairDatesJson(toJson(repairDates));
        rha.setFieldVerificationStatusesJson(toJson(verStatuses));
        rha.setPatternSummary(clusters.size() + " distinct " + first.category + " incidents (" + allRefs.size() + " citizen reports) in " + first.villageLocality + ".");
        rha.setRootCauseHypothesis(String.valueOf(root.get("possibleExplanation")));
        rha.setSupportingEvidenceSummary(String.valueOf(root.get("observedEvidence")));
        rha.setMissingInfoUncertainty(String.valueOf(root.get("missingInformation")));
        rha.setEvidenceStrength(String.valueOf(root.get("evidenceStrength")));
        rha.setRecommendedInspection(String.valueOf(root.get("recommendedInspection")));
        rha.setRecommendationReason("Recurring incidents separated over time" + (!repairDates.isEmpty() ? " with earlier repairs recorded" : "") + ".");
        if (isNew || rha.getReviewStatus() == null || rha.getReviewStatus().isBlank()) {
            rha.setReviewStatus("PENDING_REVIEW");
        }
        rha = hotspotRepository.save(rha);

        if (isNew) {
            notificationService.sendNotification(
                    "ROLE_RISK_ANALYST",
                    rha.getDistrict(),
                    rha.getState(),
                    "Recurring Hotspot Detected: " + rha.getVillageLocality() + " (" + rha.getCategory() + ")",
                    rha.getPatternSummary(),
                    "RECURRING_HOTSPOT_DETECTED",
                    "HIGH",
                    "hotspot-detect-" + hotspotKey
            );
        }
        return rha;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> buildRootCause(
            String category, String locality, int distinctIncidents, int totalReports,
            List<String> refs, List<String> dates, List<String> repairDates, String geoConfidence) {
        try {
            Map<String, Object> payload = Map.of(
                    "category", category,
                    "locality", locality,
                    "distinctIncidentCount", distinctIncidents,
                    "totalReportCount", totalReports,
                    "grievanceRefs", refs,
                    "incidentDates", dates,
                    "earlierRepairDates", repairDates,
                    "geoConfidence", geoConfidence
            );
            Map<String, Object> resp = restTemplate.postForObject(
                    aiServiceBaseUrl + "/api/v1/ai/agents/hotspot-root-cause", payload, Map.class);
            if (resp != null && resp.containsKey("possibleExplanation")) {
                return resp;
            }
        } catch (Exception ignored) {
            // Deterministic fallback below
        }

        String hypothesis = switch (category) {
            case "WATER", "DRINKING_WATER" -> "Hypothesis (not confirmed fact): A damaged or ageing pipeline section or joint failure may be contributing to repeated leakage.";
            case "ROADS_CIVIL" -> "Hypothesis (not confirmed fact): Subsurface drainage seepage or a weak road foundation may be causing surface damage to return after repairs.";
            case "DRAINAGE", "SANITATION" -> "Hypothesis (not confirmed fact): Inadequate drainage capacity or recurring downstream blockage may be causing repeated overflow.";
            case "ELECTRICITY" -> "Hypothesis (not confirmed fact): An underlying distribution feeder or transformer load issue may be contributing to recurring faults.";
            default -> "Hypothesis (not confirmed fact): An underlying infrastructure or maintenance condition may be contributing to recurring incidents.";
        };
        String inspection = "Inspect the local " + category.toLowerCase(Locale.ROOT).replace('_', ' ')
                + " infrastructure in " + locality + " (Subject to authorized officer review).";
        String observed = distinctIncidents + " distinct " + category + " incident(s) (" + totalReports
                + " report(s)) observed in " + locality + ". Refs: " + String.join(", ", refs)
                + (!repairDates.isEmpty() ? ". Earlier repairs recorded on: " + String.join(", ", repairDates) + "." : ". No confirmed repair completion date recorded.");
        String uncertainty = (!"EXACT_COORDINATES".equals(geoConfidence)
                ? "Exact GPS coordinates unavailable for some/all complaints; locality-level match has lower spatial precision. "
                : "")
                + "Physical site inspection is required to confirm whether a structural defect exists.";
        String strength = (distinctIncidents >= 3 && !repairDates.isEmpty() && "EXACT_COORDINATES".equals(geoConfidence))
                ? "HIGH" : (distinctIncidents >= 2 ? "MODERATE" : "LOW");

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("observedEvidence", observed);
        out.put("possibleExplanation", hypothesis);
        out.put("evidenceStrength", strength);
        out.put("missingInformation", uncertainty);
        out.put("recommendedInspection", inspection);
        out.put("advisoryOnly", true);
        out.put("autoApproveAllowed", false);
        return out;
    }

    private static boolean withinScope(String state, String district, ProjectSecurityService.UserGeographicScope scope) {
        if (scope == null || scope.isNationwide()) return true;
        if (scope.district() != null && !scope.district().equalsIgnoreCase(district)) return false;
        if (scope.state() != null && !scope.state().equalsIgnoreCase(state)) return false;
        return true;
    }

    private static String normalizeKey(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }

    private static String sha256Short(String val) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(val.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(h).substring(0, 16).toUpperCase(Locale.ROOT);
        } catch (Exception e) {
            return Integer.toHexString(val.hashCode()).toUpperCase(Locale.ROOT);
        }
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "[]";
        }
    }

    private List<String> fromJsonList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, objectMapper.getTypeFactory().constructCollectionType(List.class, String.class));
        } catch (Exception e) {
            return List.of();
        }
    }

    private IncidentGroupDto toGroupDto(IncidentGroup g) {
        return new IncidentGroupDto(
                g.getId(), g.getIncidentKey(), g.getCategory(), g.getState(), g.getDistrict(),
                g.getBlockTaluka(), g.getVillageLocality(),
                g.getLatitude() != null ? g.getLatitude().doubleValue() : null,
                g.getLongitude() != null ? g.getLongitude().doubleValue() : null,
                g.getGeoConfidence(), g.getFirstReportedAt(), g.getLastReportedAt(),
                g.getReportCount(), fromJsonList(g.getGrievanceRefsJson()),
                g.isRepairRecorded(), g.getLatestRepairAt(), g.getFieldVerificationStatus()
        );
    }

    private HotspotAssessmentDto toHotspotDto(RecurringHotspotAssessment h) {
        return new HotspotAssessmentDto(
                h.getId(), h.getHotspotKey(), h.getState(), h.getDistrict(), h.getBlockTaluka(),
                h.getVillageLocality(), h.getCategory(),
                h.getLatitude() != null ? h.getLatitude().doubleValue() : null,
                h.getLongitude() != null ? h.getLongitude().doubleValue() : null,
                h.getGeoConfidence(), h.getDistinctIncidentCount(), h.getTotalReportCount(),
                fromJsonList(h.getIncidentIdsJson()), fromJsonList(h.getSupportingGrievanceRefsJson()),
                fromJsonList(h.getIncidentDatesJson()), fromJsonList(h.getEarlierRepairDatesJson()),
                fromJsonList(h.getFieldVerificationStatusesJson()),
                h.getPatternSummary(), h.getRootCauseHypothesis(), h.getSupportingEvidenceSummary(),
                h.getMissingInfoUncertainty(), h.getEvidenceStrength(),
                h.getRecommendedInspection(), h.getRecommendationReason(),
                h.getReviewStatus(), h.getReviewedByActor(), h.getReviewedByRole(),
                h.getReviewerNotes(), h.getReviewedAt()
        );
    }
}
