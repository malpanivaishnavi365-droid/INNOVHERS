package com.nirikshan.prototype;

import com.nirikshan.client.AiServiceClient;
import com.nirikshan.client.dto.*;
import com.nirikshan.client.exception.AiServiceClientException;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.*;

/**
 * Isolated Prototype / Demo Verification Service for HackFusion judges.
 *
 * Strictly in-memory synthetic MPLADS sample projects:
 * - Never writes to PostgreSQL production/demo project tables.
 * - Executes the real 5 AI engines via AiServiceClient (no mocked engine outputs).
 * - Preserves all existing VPS weights, DCI thresholds, and priority rules.
 */
@Service
public class PrototypeVerificationService {

    public static final String PROTOTYPE_BADGE = "PROTOTYPE — SYNTHETIC SAMPLE DATA";

    public record RunOverrides(
            Double costMultiplier,
            Double physicalProgressPct,
            Double financialSpentPct,
            Boolean includeDuplicateCandidate,
            Boolean includeReusedPhoto,
            Boolean includeEvidence
    ) {}

    public record PrototypeSampleMeta(
            String sampleId,
            String workCode,
            String title,
            String category,
            String district,
            String state,
            double sanctionedAmountInr,
            double cumulativeExpenditureInr,
            double physicalProgressPct,
            String evidenceCondition,
            String syntheticLabel,
            List<String> evidenceItems
    ) {}

    public record PrototypeRunResult(
            PrototypeSampleMeta sample,
            ProjectAssessmentResponse assessment,
            String evaluatedAt
    ) {}

    public record PrototypeDossierDto(
            PrototypeSampleMeta sample,
            ProjectAssessmentRequest inputPayload,
            ProjectAssessmentResponse assessment,
            String disclaimer
    ) {}

    private final AiServiceClient aiServiceClient;
    private final Map<String, SampleBlueprint> blueprints = new LinkedHashMap<>();

    public PrototypeVerificationService(AiServiceClient aiServiceClient) {
        this.aiServiceClient = aiServiceClient;
        initBlueprints();
    }

    public List<PrototypeSampleMeta> listSamples() {
        return blueprints.values().stream().map(SampleBlueprint::toMeta).toList();
    }

    public PrototypeRunResult runSample(String sampleId, RunOverrides overrides) {
        SampleBlueprint bp = blueprints.get(sampleId);
        if (bp == null) {
            throw new IllegalArgumentException("Unknown prototype sample project: " + sampleId);
        }
        ProjectAssessmentRequest req = bp.buildRequest(overrides);
        ProjectAssessmentResponse resp = aiServiceClient.assessProject(req, UUID.randomUUID());
        return new PrototypeRunResult(bp.toMeta(overrides), resp, java.time.OffsetDateTime.now().toString());
    }

    public List<PrototypeRunResult> runAllSamples() {
        List<PrototypeRunResult> results = new ArrayList<>();
        for (String id : blueprints.keySet()) {
            results.add(runSample(id, null));
        }
        return results;
    }

    public PrototypeDossierDto getSampleDossier(String sampleId, RunOverrides overrides) {
        SampleBlueprint bp = blueprints.get(sampleId);
        if (bp == null) {
            throw new IllegalArgumentException("Unknown prototype sample project: " + sampleId);
        }
        ProjectAssessmentRequest req = bp.buildRequest(overrides);
        ProjectAssessmentResponse resp = null;
        try {
            resp = aiServiceClient.assessProject(req, UUID.randomUUID());
        } catch (AiServiceClientException ignored) {
            // Surface dossier metadata cleanly even if AI service is offline
        }
        return new PrototypeDossierDto(
                bp.toMeta(overrides),
                req,
                resp,
                PROTOTYPE_BADGE + ": All findings come from the live 5-engine AI service. VPS reflects verification priority, not fraud probability."
        );
    }

    private void initBlueprints() {
        // 1. High Priority — Road construction (multi-engine risk: cost + duplicate NLP/GIS + delay + spend-progress + reused photo)
        blueprints.put("PROTO-ROAD-001", new SampleBlueprint(
                "PROTO-ROAD-001", "MPLADS-PROTO-NANDED-001",
                "CC Road Construction from Taroda Naka to Primary School",
                "ROADS", "Nanded", "Maharashtra",
                19.1520, 77.3180, 2500000.0, 2200000.0, 22.0,
                "Complete MB, bills, delayed timeline, nearby duplicate candidate, reused completion photo",
                true, 1.85, true, true, true,
                List.of("MB-ROAD-001 (M25 Concrete @ Rs 11,470/cum vs peer Rs 6,200)", "GEO-CLUSTER-35m duplicate candidate", "IMG-REUSED-pHash a1b2c3d4e5f60708")
        ));

        // 2. Moderate/Medium Priority — Drinking water facility (moderate delay + partial divergence + missing GPS EXIF)
        blueprints.put("PROTO-WATER-002", new SampleBlueprint(
                "PROTO-WATER-002", "MPLADS-PROTO-VNS-002",
                "Piped Drinking Water Supply & Overhead Tank in Kashi Ward",
                "DRINKING_WATER", "Varanasi", "Uttar Pradesh",
                25.3176, 82.9739, 1800000.0, 1170000.0, 42.0,
                "MB & bills present, 35-day timeline slip, photo lacks EXIF GPS",
                true, 1.18, false, false, false,
                List.of("MB-WATER-002 (HDPE Pipe @ Rs 731/m vs peer Rs 620)", "Timeline +35d slip", "IMG-NO-EXIF (GPS stripped)")
        ));

        // 3. Low Priority — School infrastructure (aligned cost, unique location, on-time, matched spend/progress, verified photo)
        blueprints.put("PROTO-SCHOOL-003", new SampleBlueprint(
                "PROTO-SCHOOL-003", "MPLADS-PROTO-PUNE-003",
                "Additional Smart Classrooms at Zilla Parishad High School",
                "EDUCATION", "Pune", "Maharashtra",
                18.5204, 73.8567, 1500000.0, 900000.0, 60.0,
                "Aligned MB & bills, on-schedule timeline, verified unique GPS photo",
                true, 1.02, false, false, true,
                List.of("MB-EDU-003 (RCC Slab @ Rs 6,324/cum vs peer Rs 6,200)", "On-schedule milestone", "IMG-VERIFIED-EXIF (18.5204, 73.8567)")
        ));

        // 4. Unassessed / Insufficient Evidence — Health centre
        blueprints.put("PROTO-HEALTH-004", new SampleBlueprint(
                "PROTO-HEALTH-004", "MPLADS-PROTO-GKP-004",
                "Primary Health Centre Diagnostic Wing Expansion",
                "HEALTH", "Gorakhpur", "Uttar Pradesh",
                26.7606, 83.3732, 2200000.0, 0.0, 0.0,
                "Insufficient evidence: no MB items, no timeline dates, no site photos",
                false, 1.0, false, false, false,
                List.of("Sanction order only (missing MB, timeline, and site photos)")
        ));

        // 5. Moderate/High — Community building (NLP+GIS duplicate within 75m + moderate cost variance)
        blueprints.put("PROTO-COMM-005", new SampleBlueprint(
                "PROTO-COMM-005", "MPLADS-PROTO-SBN-005",
                "Gram Panchayat Community Hall & Skill Training Centre",
                "COMMUNITY_BUILDINGS", "Sambhajinagar", "Maharashtra",
                19.8762, 75.3433, 2000000.0, 1400000.0, 48.0,
                "Semantic + spatial duplicate candidate (75m), moderate cost variance",
                true, 1.32, true, false, true,
                List.of("MB-COMM-005 (Brickwork @ Rs 8,184/cum vs peer Rs 6,200)", "NLP+GIS 75m duplicate candidate", "IMG-COMM-EXIF")
        ));

        // 6. High Priority — Rural Culvert & Road (extreme progress-spend divergence + contractor delay history)
        blueprints.put("PROTO-ROAD-006", new SampleBlueprint(
                "PROTO-ROAD-006", "MPLADS-PROTO-LTR-006",
                "All-Weather Rural Link Road & Box Culvert Phase II",
                "ROADS", "Latur", "Maharashtra",
                18.4088, 76.5604, 3000000.0, 2760000.0, 18.0,
                "92% expenditure vs 18% reported physical progress, delayed schedule",
                true, 1.45, false, true, true,
                List.of("BILL-LTR-006 (92% claimed vs 18% physical)", "Contractor 65% historical delay ratio", "IMG-REUSED-pHash")
        ));

        // 7. Low Priority — Solar Borewell & Drinking Water Tank
        blueprints.put("PROTO-WATER-007", new SampleBlueprint(
                "PROTO-WATER-007", "MPLADS-PROTO-AMT-007",
                "Solar-Powered Borewell & Community Water Tank",
                "DRINKING_WATER", "Amravati", "Maharashtra",
                20.9320, 77.7523, 950000.0, 760000.0, 78.0,
                "Clean cost rates, 80% spent vs 78% physical, unique GPS photo",
                true, 0.98, false, false, true,
                List.of("MB-AMT-007 (Rate aligned with SoR)", "80% financial vs 78% physical", "IMG-AMT-VERIFIED")
        ));

        // 8. Unassessed / Insufficient Evidence — Health Sub-Centre
        blueprints.put("PROTO-HEALTH-008", new SampleBlueprint(
                "PROTO-HEALTH-008", "MPLADS-PROTO-NGP-008",
                "Maternal & Child Health Sub-Centre Renovation",
                "HEALTH", "Nagpur", "Maharashtra",
                21.1458, 79.0882, 1250000.0, 150000.0, 10.0,
                "Incomplete evidence: no cost items, no photos, minimal records",
                false, 1.0, false, false, false,
                List.of("Initial mobilization advance only (no MB, no site photos)")
        ));
    }

    private static class SampleBlueprint {
        final String sampleId;
        final String workCode;
        final String title;
        final String category;
        final String district;
        final String state;
        final double lat;
        final double lon;
        final double sanctionedAmount;
        final double baseExpenditure;
        final double baseProgressPct;
        final String evidenceCondition;
        final boolean defaultHasEvidence;
        final double defaultCostMultiplier;
        final boolean defaultHasDuplicate;
        final boolean defaultHasReusedPhoto;
        final boolean defaultHasExifGps;
        final List<String> evidenceItems;

        SampleBlueprint(
                String sampleId, String workCode, String title, String category, String district, String state,
                double lat, double lon, double sanctionedAmount, double baseExpenditure, double baseProgressPct,
                String evidenceCondition, boolean defaultHasEvidence, double defaultCostMultiplier,
                boolean defaultHasDuplicate, boolean defaultHasReusedPhoto, boolean defaultHasExifGps,
                List<String> evidenceItems) {
            this.sampleId = sampleId;
            this.workCode = workCode;
            this.title = title;
            this.category = category;
            this.district = district;
            this.state = state;
            this.lat = lat;
            this.lon = lon;
            this.sanctionedAmount = sanctionedAmount;
            this.baseExpenditure = baseExpenditure;
            this.baseProgressPct = baseProgressPct;
            this.evidenceCondition = evidenceCondition;
            this.defaultHasEvidence = defaultHasEvidence;
            this.defaultCostMultiplier = defaultCostMultiplier;
            this.defaultHasDuplicate = defaultHasDuplicate;
            this.defaultHasReusedPhoto = defaultHasReusedPhoto;
            this.defaultHasExifGps = defaultHasExifGps;
            this.evidenceItems = evidenceItems;
        }

        PrototypeSampleMeta toMeta() {
            return toMeta(null);
        }

        PrototypeSampleMeta toMeta(RunOverrides ov) {
            double spent = (ov != null && ov.financialSpentPct() != null)
                    ? sanctionedAmount * (Math.max(0.0, Math.min(100.0, ov.financialSpentPct())) / 100.0)
                    : baseExpenditure;
            double prog = (ov != null && ov.physicalProgressPct() != null)
                    ? Math.max(0.0, Math.min(100.0, ov.physicalProgressPct()))
                    : baseProgressPct;
            return new PrototypeSampleMeta(
                    sampleId, workCode, title, category, district, state,
                    sanctionedAmount, spent, prog, evidenceCondition, PROTOTYPE_BADGE, evidenceItems
            );
        }

        ProjectAssessmentRequest buildRequest(RunOverrides ov) {
            boolean hasEvidence = (ov != null && ov.includeEvidence() != null) ? ov.includeEvidence() : defaultHasEvidence;
            double costMult = (ov != null && ov.costMultiplier() != null) ? ov.costMultiplier() : defaultCostMultiplier;
            boolean hasDup = (ov != null && ov.includeDuplicateCandidate() != null) ? ov.includeDuplicateCandidate() : defaultHasDuplicate;
            boolean hasReused = (ov != null && ov.includeReusedPhoto() != null) ? ov.includeReusedPhoto() : defaultHasReusedPhoto;

            double expenditure = (ov != null && ov.financialSpentPct() != null)
                    ? sanctionedAmount * (Math.max(0.0, Math.min(100.0, ov.financialSpentPct())) / 100.0)
                    : baseExpenditure;
            double progress = (ov != null && ov.physicalProgressPct() != null)
                    ? Math.max(0.0, Math.min(100.0, ov.physicalProgressPct()))
                    : baseProgressPct;

            UUID synthId = UUID.nameUUIDFromBytes(sampleId.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            AssessmentContext ctx = new AssessmentContext(synthId, workCode, "PROTOTYPE_VERIFICATION", "1.0.0-prototype");
            ProjectMasterInput master = new ProjectMasterInput(
                    title,
                    "PROTOTYPE SYNTHETIC SAMPLE: " + title + " in " + district + ", " + state + ".",
                    category,
                    district,
                    state,
                    new Coordinates(lat, lon, "EXACT_GPS"),
                    new ProximityThresholds(50, 100, 250)
            );

            FinancialsInput financials = hasEvidence
                    ? new FinancialsInput(sanctionedAmount, expenditure, Math.min(expenditure, sanctionedAmount * 0.35), progress)
                    : new FinancialsInput(sanctionedAmount, 0.0, null, null);

            List<CostAnalysisItemInput> costItems = hasEvidence
                    ? List.of(new CostAnalysisItemInput(
                            "ev-proto-" + sampleId,
                            "SOR-2024-" + category,
                            title + " primary civil item",
                            "M25 / Standard",
                            2024,
                            120.0,
                            "cum",
                            6200.0 * costMult,
                            district,
                            new PeerGroupStatisticsInput(
                                    18, 6200.0, 420.0, 6150.0, 5900.0, 6500.0,
                                    "FY2025-26", "Same category & district peer works",
                                    "Synthetic peer benchmark for prototype verification"
                            )
                    ))
                    : List.of();

            List<DuplicateCandidateProjectInput> candidates = (hasEvidence && hasDup)
                    ? List.of(new DuplicateCandidateProjectInput(
                            UUID.nameUUIDFromBytes((sampleId + "-CAND").getBytes()).toString(),
                            workCode + "-PREV",
                            title + " (Prior Sanctioned Phase)",
                            "Earlier sanctioned work covering the exact same stretch and facility in " + district,
                            category,
                            new Coordinates(lat + 0.00025, lon + 0.00025, "EXACT_GPS"),
                            LocalDate.now().getYear() - 1
                    ))
                    : List.of();

            TimelineInput timeline = hasEvidence
                    ? (costMult > 1.25 || (expenditure / Math.max(1.0, sanctionedAmount)) - (progress / 100.0) > 0.30
                        ? new TimelineInput(
                                LocalDate.now().minusMonths(10),
                                LocalDate.now().minusMonths(9),
                                LocalDate.now().minusDays(40),
                                null,
                                LocalDate.now(),
                                List.of(6, 7, 8, 9))
                        : new TimelineInput(
                                LocalDate.now().minusMonths(5),
                                LocalDate.now().minusMonths(4),
                                LocalDate.now().plusMonths(3),
                                null,
                                LocalDate.now(),
                                List.of(6, 7, 8, 9)))
                    : null;

            ReportedContractorRecordInput contractor = hasEvidence
                    ? ((costMult > 1.3 || progress < 30.0)
                        ? new ReportedContractorRecordInput("PROTO-CTR-01", "Synthetic Infra Builders", 4, 0.65, 48.0)
                        : new ReportedContractorRecordInput("PROTO-CTR-02", "Synthetic Civic Works Co.", 1, 0.05, 3.0))
                    : null;

            String pHash = hasReused ? "a1b2c3d4e5f60708" : "f0e1d2c3b4a59687";
            List<PhotoEvidenceInput> photos = hasEvidence
                    ? List.of(new PhotoEvidenceInput(
                            "photo-proto-" + sampleId,
                            "COMPLETION_STAGE",
                            pHash,
                            defaultHasExifGps
                                    ? new ExifMetadataInput(lat, lon, java.time.OffsetDateTime.now().minusDays(2).toString(), "Android-Demo-Cam", 1)
                                    : null
                    ))
                    : List.of();

            List<HistoricalPhotoRecordInput> histPhotos = hasEvidence
                    ? List.of(new HistoricalPhotoRecordInput(
                            "hist-photo-prior-001",
                            UUID.nameUUIDFromBytes("PRIOR-PROJ-001".getBytes()).toString(),
                            "MPLADS-2023-PRIOR-001",
                            "a1b2c3d4e5f60708",
                            "COMPLETION_STAGE",
                            LocalDate.now().minusMonths(6).toString()
                    ))
                    : List.of();

            return new ProjectAssessmentRequest(
                    ctx, master, financials, costItems, candidates, timeline, contractor, photos, histPhotos
            );
        }
    }
}
