import math
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from app.schemas.assessment import (
    FinancialsInput,
    HistoricalPhotoRecordInput,
    PhotoEvidenceInput,
    ProjectMasterInput,
    TimelineInput,
    VisualEvidenceEngineResult,
    VisualFinding,
)

# ---------------------------------------------------------------------------
# Configuration Constants & Heuristics
# ---------------------------------------------------------------------------

HEX_PATTERN = re.compile(r"^[0-9a-fA-F]+$")

# Provisional stage-to-progress ranges based on typical public works breakdown structures.
# These are administrative heuristics and not official engineering standards.
STAGE_PROGRESS_RANGES: Dict[str, Tuple[float, float]] = {
    "PRE_CONSTRUCTION": (0.0, 15.0),
    "FOUNDATION": (10.0, 50.0),
    "SUPERSTRUCTURE": (40.0, 80.0),
    "FINISHING": (70.0, 95.0),
    "COMPLETED": (90.0, 100.0),
}

STAGE_ORDER: Dict[str, int] = {
    "PRE_CONSTRUCTION": 0,
    "FOUNDATION": 1,
    "SUPERSTRUCTURE": 2,
    "FINISHING": 3,
    "COMPLETED": 4,
}

CATEGORY_SEVERITY_PRIORITY: Dict[str, int] = {
    "REPORTED_STAGE_DEFICIT": 100,
    "POTENTIAL_IMAGE_REUSE_CANDIDATE": 90,
    "GEOTAG_OUT_OF_TOLERANCE": 80,
    "FUTURE_TIMESTAMP_ANOMALY": 70,
    "GEOTAG_PERIPHERY_WARNING": 60,
    "REPORTED_STAGE_LEADS_PROGRESS": 50,
    "STAGE_PROGRESS_ALIGNED": 40,
    "GEOTAG_VERIFIED_ON_SITE": 30,
    "BASELINE_OR_PRE_SANCTION_PHOTO": 20,
    "METADATA_UNAVAILABLE": 10,
    "GEOTAG_UNAVAILABLE": 5,
    "STAGE_INFORMATION_UNAVAILABLE": 1,
    "INSUFFICIENT_PHOTO_EVIDENCE": 0,
}


def _get_val(obj: Any, key: str, default: Any = None) -> Any:
    """Safely extract attribute or dictionary key value."""
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(key, default)
    return getattr(obj, key, default)


def haversine_distance_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> Optional[float]:
    """Calculate the great-circle distance between two points on Earth in meters."""
    try:
        if not (-90.0 <= lat1 <= 90.0 and -90.0 <= lat2 <= 90.0):
            return None
        if not (-180.0 <= lon1 <= 180.0 and -180.0 <= lon2 <= 180.0):
            return None

        R = 6371000.0  # Earth radius in meters
        phi1 = math.radians(lat1)
        phi2 = math.radians(lat2)
        delta_phi = math.radians(lat2 - lat1)
        delta_lambda = math.radians(lon2 - lon1)

        a = math.sin(delta_phi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
        c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
        return R * c
    except (ValueError, TypeError, OverflowError):
        return None


def is_valid_phash(phash: Optional[str]) -> bool:
    """Validate 16-character hexadecimal perceptual hash string."""
    if not phash or not isinstance(phash, str):
        return False
    clean = phash.strip()
    return len(clean) == 16 and bool(HEX_PATTERN.match(clean))


def hamming_distance(h1: str, h2: str) -> Optional[int]:
    """Compute bitwise Hamming distance between two 16-hex perceptual hashes."""
    if not is_valid_phash(h1) or not is_valid_phash(h2):
        return None
    try:
        val1 = int(h1.strip(), 16)
        val2 = int(h2.strip(), 16)
        return bin(val1 ^ val2).count("1")
    except (ValueError, TypeError):
        return None


def parse_and_normalize_timestamp(ts: Any) -> Optional[datetime]:
    """Parse and normalize an ISO 8601 or datetime object into UTC."""
    if ts is None:
        return None
    if isinstance(ts, datetime):
        if ts.tzinfo is None:
            return ts.replace(tzinfo=timezone.utc)
        return ts.astimezone(timezone.utc)
    if isinstance(ts, date) and not isinstance(ts, datetime):
        return datetime(ts.year, ts.month, ts.day, tzinfo=timezone.utc)
    if isinstance(ts, str):
        try:
            cleaned = ts.strip().replace("Z", "+00:00")
            dt = datetime.fromisoformat(cleaned)
            if dt.tzinfo is None:
                return dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except (ValueError, TypeError):
            return None
    return None


def evaluate_visual_evidence(
    photos: List[PhotoEvidenceInput],
    project_master: Optional[ProjectMasterInput] = None,
    financials: Optional[FinancialsInput] = None,
    timeline: Optional[TimelineInput] = None,
    historical_photos: Optional[List[HistoricalPhotoRecordInput]] = None,
) -> VisualEvidenceEngineResult:
    """Engine 5: Photo Metadata & Reported-Stage Consistency Engine.

    Evaluates:
      - Track A: Metadata consistency (EXIF GPS distance tolerance, temporal plausibility, and duplicate pHash comparison).
      - Track B: Reported-stage vs claimed financial progress alignment.

    Does NOT perform direct computer vision classification from image pixels.
    """
    if not photos:
        return VisualEvidenceEngineResult(
            status="INSUFFICIENT_DATA",
            score=None,
            confidence=None,
            confidenceNote="No site photographs uploaded for this project.",
            limitations="No site photographs uploaded for this project.",
            supportingEvidenceRefs=[],
            supportingProjectRefs=[],
            supportingRecordRefs=[],
            trackAMetadataDiscrepancyScore=None,
            trackBStageDiscrepancyScore=None,
            trackAMetadataConsistencyScore=None,
            trackBStageClassificationScore=None,
            findingCategory="INSUFFICIENT_PHOTO_EVIDENCE",
            explanation="No site photographs were provided with the assessment request.",
            humanVerificationRecommendation="Conduct physical field verification to obtain geotagged baseline photographs.",
            findings=[],
        )

    evidence_refs = [_get_val(p, "evidenceRef") for p in photos if _get_val(p, "evidenceRef")]
    findings: List[VisualFinding] = []
    track_a_scores: List[float] = []
    track_b_scores: List[float] = []
    supporting_project_refs: List[str] = []

    # -------------------------------------------------------------------------
    # Context extraction
    # -------------------------------------------------------------------------
    project_coords = _get_val(project_master, "coordinates") if project_master else None
    proj_lat = _get_val(project_coords, "latitude")
    proj_lon = _get_val(project_coords, "longitude")
    has_project_coords = (
        project_coords is not None
        and proj_lat is not None
        and proj_lon is not None
        and (-90.0 <= float(proj_lat) <= 90.0)
        and (-180.0 <= float(proj_lon) <= 180.0)
    )

    claimed_milestone_pct: Optional[float] = None
    if financials:
        fin_pct = _get_val(financials, "claimedMilestonePct")
        fin_sanc = _get_val(financials, "sanctionedAmount")
        fin_exp = _get_val(financials, "cumulativeExpenditure")
        if fin_pct is not None:
            claimed_milestone_pct = float(fin_pct)
        elif fin_sanc and float(fin_sanc) > 0.0 and fin_exp is not None:
            claimed_milestone_pct = (float(fin_exp) / float(fin_sanc)) * 100.0

    eval_dt = parse_and_normalize_timestamp(_get_val(timeline, "evaluationDate") if timeline else None)
    sanction_dt = parse_and_normalize_timestamp(_get_val(timeline, "sanctionDate") if timeline else None)
    stipulated_dt = parse_and_normalize_timestamp(_get_val(timeline, "stipulatedCompletionDate") if timeline else None)

    # Documented 24-hour tolerance buffer for clock skew / timezone variations
    # Compare against maximum authorized project schedule timeline boundary
    latest_valid_dt = max([d for d in (eval_dt, stipulated_dt) if d is not None], default=None)
    future_cutoff = (latest_valid_dt + timedelta(hours=24)) if latest_valid_dt else None

    # Track evaluation coverage flags
    has_track_a_data = False
    has_track_b_data = False

    # -------------------------------------------------------------------------
    # Track A: Per-photo EXIF, Geotag, and Timestamp Analysis
    # -------------------------------------------------------------------------
    for photo in photos:
        ref = _get_val(photo, "evidenceRef") or "unspecified-photo"
        exif = _get_val(photo, "exif")
        exif_lat = _get_val(exif, "latitude")
        exif_lon = _get_val(exif, "longitude")
        exif_ts = _get_val(exif, "captureTimestamp")

        # 1. EXIF availability check
        if exif is None or (exif_lat is None and exif_lon is None and exif_ts is None):
            findings.append(
                VisualFinding(
                    evidenceRef=ref,
                    category="METADATA_UNAVAILABLE",
                    explanation=f"Photo {ref} metadata (EXIF) is unavailable or was stripped during transmission. Evaluated as neutral for risk.",
                    humanVerificationRecommendation="Conduct visual site inspection to confirm current physical execution.",
                )
            )
            # Neutral: missing EXIF adds 0.0 risk, but does not constitute evaluable metadata on its own
            track_a_scores.append(0.0)
            continue

        has_track_a_data = True

        # 2. Geotag distance check
        if exif_lat is not None and exif_lon is not None:
            if has_project_coords:
                dist = haversine_distance_meters(
                    float(proj_lat),
                    float(proj_lon),
                    float(exif_lat),
                    float(exif_lon),
                )
                if dist is not None:
                    if dist <= 100.0:
                        findings.append(
                            VisualFinding(
                                evidenceRef=ref,
                                category="GEOTAG_VERIFIED_ON_SITE",
                                explanation=f"Photo capture location ({round(dist, 1)} m from project coordinates) is within on-site tolerance (<= 100 m).",
                                spatialDistanceMeters=round(dist, 1),
                                humanVerificationRecommendation="Verify physical work against measurement book folios.",
                            )
                        )
                        track_a_scores.append(0.0)
                    elif dist <= 500.0:
                        findings.append(
                            VisualFinding(
                                evidenceRef=ref,
                                category="GEOTAG_PERIPHERY_WARNING",
                                explanation=f"Photo capture location ({round(dist, 1)} m from project coordinates) falls in periphery buffer (100 m - 500 m).",
                                spatialDistanceMeters=round(dist, 1),
                                humanVerificationRecommendation="Verify whether photo was captured from site perimeter or access road.",
                            )
                        )
                        track_a_scores.append(20.0)
                    else:
                        findings.append(
                            VisualFinding(
                                evidenceRef=ref,
                                category="GEOTAG_OUT_OF_TOLERANCE",
                                explanation=f"Photo capture location ({round(dist, 1)} m from project coordinates) exceeds spatial tolerance (> 500 m).",
                                spatialDistanceMeters=round(dist, 1),
                                humanVerificationRecommendation="Prioritize physical field verification to confirm project site coordinates and execution location.",
                            )
                        )
                        track_a_scores.append(40.0)
                else:
                    findings.append(
                        VisualFinding(
                            evidenceRef=ref,
                            category="GEOTAG_UNAVAILABLE",
                            explanation=f"Photo {ref} has invalid geotag coordinate values. Evaluated neutrally without spatial penalty.",
                            humanVerificationRecommendation="Re-capture geotagged photographs with calibrated GPS equipment.",
                        )
                    )
                    track_a_scores.append(0.0)
            else:
                findings.append(
                    VisualFinding(
                        evidenceRef=ref,
                        category="GEOTAG_UNAVAILABLE",
                        explanation=f"Project master coordinates are unavailable; spatial tolerance comparison was skipped for photo {ref}.",
                        humanVerificationRecommendation="Update project master geographic coordinates.",
                    )
                )
                track_a_scores.append(0.0)
        else:
            findings.append(
                VisualFinding(
                    evidenceRef=ref,
                    category="GEOTAG_UNAVAILABLE",
                    explanation=f"Photo {ref} lacks embedded GPS coordinates. Evaluated neutrally without spatial penalty.",
                    humanVerificationRecommendation="Verify project site coordinates during next scheduled inspection.",
                )
            )
            track_a_scores.append(0.0)

        # 3. Timestamp plausibility check
        photo_ts = parse_and_normalize_timestamp(exif_ts)
        if photo_ts:
            ts_str = photo_ts.isoformat()
            if future_cutoff and photo_ts > future_cutoff:
                findings.append(
                    VisualFinding(
                        evidenceRef=ref,
                        category="FUTURE_TIMESTAMP_ANOMALY",
                        explanation=f"Photo capture timestamp ({ts_str}) post-dates evaluation date ({eval_dt.isoformat() if eval_dt else 'N/A'}) beyond 24h clock skew tolerance.",
                        captureTimestamp=ts_str,
                        humanVerificationRecommendation="Verify camera device clock and capture date during physical inspection.",
                    )
                )
                track_a_scores.append(35.0)
            elif sanction_dt and photo_ts < sanction_dt:
                findings.append(
                    VisualFinding(
                        evidenceRef=ref,
                        category="BASELINE_OR_PRE_SANCTION_PHOTO",
                        explanation=f"Photo capture timestamp ({ts_str}) predates project sanction date ({sanction_dt.isoformat()}). Evaluated as baseline / pre-construction documentation.",
                        captureTimestamp=ts_str,
                        humanVerificationRecommendation="Confirm whether photograph represents baseline site survey prior to sanction.",
                    )
                )
                track_a_scores.append(0.0)  # Neutral baseline
            else:
                track_a_scores.append(0.0)

    # -------------------------------------------------------------------------
    # Track A: Duplicate / Reused Image Detection (Intra-submission & Historical)
    # -------------------------------------------------------------------------
    # Pairwise intra-submission pHash check
    num_photos = len(photos)
    if num_photos >= 2:
        for i in range(num_photos):
            for j in range(i + 1, num_photos):
                p1 = photos[i]
                p2 = photos[j]
                p1_phash = _get_val(p1, "pHash")
                p2_phash = _get_val(p2, "pHash")
                p1_ref = _get_val(p1, "evidenceRef")
                p2_ref = _get_val(p2, "evidenceRef")
                if is_valid_phash(p1_phash) and is_valid_phash(p2_phash):
                    dist = hamming_distance(p1_phash, p2_phash)
                    if dist is not None:
                        has_track_a_data = True
                        if dist == 0:
                            findings.append(
                                VisualFinding(
                                    evidenceRef=p1_ref,
                                    category="POTENTIAL_IMAGE_REUSE_CANDIDATE",
                                    explanation=f"Exact perceptual hash match (Hamming distance 0) between photos {p1_ref} and {p2_ref} in this submission.",
                                    pHashHammingDistance=0,
                                    collisionEvidenceRef=p2_ref,
                                    humanVerificationRecommendation="Verify whether identical photograph was uploaded under multiple evidence references.",
                                )
                            )
                            track_a_scores.append(50.0)
                        elif dist <= 10:
                            findings.append(
                                VisualFinding(
                                    evidenceRef=p1_ref,
                                    category="POTENTIAL_IMAGE_REUSE_CANDIDATE",
                                    explanation=f"Near-identical perceptual hash (Hamming distance {dist} <= 10) between photos {p1_ref} and {p2_ref}.",
                                    pHashHammingDistance=dist,
                                    collisionEvidenceRef=p2_ref,
                                    humanVerificationRecommendation="Inspect whether photos represent slightly cropped, re-compressed, or burst captures of the same view.",
                                )
                            )
                            track_a_scores.append(35.0)

    # Historical cross-project pHash check
    if historical_photos:
        for photo in photos:
            p_phash = _get_val(photo, "pHash")
            p_ref = _get_val(photo, "evidenceRef")
            if is_valid_phash(p_phash):
                for h_photo in historical_photos:
                    h_phash = _get_val(h_photo, "pHash")
                    h_ref = _get_val(h_photo, "evidenceRef")
                    h_cand = _get_val(h_photo, "candidateProjectId")
                    h_wc = _get_val(h_photo, "workCode")
                    if is_valid_phash(h_phash):
                        dist = hamming_distance(p_phash, h_phash)
                        if dist is not None:
                            has_track_a_data = True
                            if dist == 0:
                                findings.append(
                                    VisualFinding(
                                        evidenceRef=p_ref,
                                        category="POTENTIAL_IMAGE_REUSE_CANDIDATE",
                                        explanation=f"Exact perceptual hash match (Hamming distance 0) with historical photo {h_ref} from candidate project {h_cand} ({h_wc}).",
                                        pHashHammingDistance=0,
                                        collisionEvidenceRef=h_ref,
                                        collisionProjectId=h_cand,
                                        humanVerificationRecommendation=f"Prioritize field inspection to verify physical work authenticity against candidate project {h_cand}.",
                                    )
                                )
                                track_a_scores.append(50.0)
                                if h_cand and h_cand not in supporting_project_refs:
                                    supporting_project_refs.append(h_cand)
                            elif dist <= 10:
                                findings.append(
                                    VisualFinding(
                                        evidenceRef=p_ref,
                                        category="POTENTIAL_IMAGE_REUSE_CANDIDATE",
                                        explanation=f"Near-identical perceptual hash (Hamming distance {dist} <= 10) with historical photo {h_ref} from candidate project {h_cand} ({h_wc}).",
                                        pHashHammingDistance=dist,
                                        collisionEvidenceRef=h_ref,
                                        collisionProjectId=h_cand,
                                        humanVerificationRecommendation=f"Inspect candidate project {h_cand} records to verify whether photograph was reused across distinct works.",
                                    )
                                )
                                track_a_scores.append(35.0)
                                if h_cand and h_cand not in supporting_project_refs:
                                    supporting_project_refs.append(h_cand)

    # -------------------------------------------------------------------------
    # Track B: Reported-Stage vs Reported-Progress Consistency Analysis
    # -------------------------------------------------------------------------
    for photo in photos:
        ref = _get_val(photo, "evidenceRef") or "unspecified-photo"
        stage_in = _get_val(photo, "claimedStage")
        stage_raw = (stage_in or "").strip().upper()

        if not stage_raw or stage_raw not in STAGE_ORDER or claimed_milestone_pct is None:
            findings.append(
                VisualFinding(
                    evidenceRef=ref,
                    category="STAGE_INFORMATION_UNAVAILABLE",
                    explanation=f"Reported stage '{stage_in}' or milestone progress percentage unavailable for consistency evaluation.",
                    claimedStage=stage_in,
                    claimedMilestonePct=claimed_milestone_pct,
                    humanVerificationRecommendation="Ensure physical construction stage and milestone percentage are populated in bill submission.",
                )
            )
            track_b_scores.append(0.0)
            continue

        has_track_b_data = True
        min_pct, max_pct = STAGE_PROGRESS_RANGES[stage_raw]
        reported_order = STAGE_ORDER[stage_raw]

        if min_pct <= claimed_milestone_pct <= max_pct:
            findings.append(
                VisualFinding(
                    evidenceRef=ref,
                    category="STAGE_PROGRESS_ALIGNED",
                    explanation=f"Reported stage '{stage_raw}' is consistent with claimed milestone progress ({claimed_milestone_pct:.1f}% within provisional range {min_pct:.0f}%-{max_pct:.0f}%).",
                    claimedStage=stage_raw,
                    claimedMilestonePct=claimed_milestone_pct,
                    humanVerificationRecommendation="Verify physical work against measurement book folios.",
                )
            )
            track_b_scores.append(0.0)
        elif claimed_milestone_pct > max_pct:
            # Expected stage determination based on claimed milestone percentage
            if claimed_milestone_pct >= 90.0:
                expected_order = STAGE_ORDER["COMPLETED"]
            elif claimed_milestone_pct >= 70.0:
                expected_order = STAGE_ORDER["FINISHING"]
            elif claimed_milestone_pct >= 40.0:
                expected_order = STAGE_ORDER["SUPERSTRUCTURE"]
            elif claimed_milestone_pct >= 10.0:
                expected_order = STAGE_ORDER["FOUNDATION"]
            else:
                expected_order = STAGE_ORDER["PRE_CONSTRUCTION"]

            stage_gap = expected_order - reported_order
            if stage_gap <= 1:
                findings.append(
                    VisualFinding(
                        evidenceRef=ref,
                        category="REPORTED_STAGE_DEFICIT",
                        explanation=f"Reported stage '{stage_raw}' shows moderate deficit relative to claimed milestone progress ({claimed_milestone_pct:.1f}%). Expected provisional range for '{stage_raw}' is {min_pct:.0f}%-{max_pct:.0f}%.",
                        claimedStage=stage_raw,
                        claimedMilestonePct=claimed_milestone_pct,
                        humanVerificationRecommendation="Verify whether advanced structural/finishing components have commenced on site.",
                    )
                )
                track_b_scores.append(30.0)
            else:
                findings.append(
                    VisualFinding(
                        evidenceRef=ref,
                        category="REPORTED_STAGE_DEFICIT",
                        explanation=f"Reported stage '{stage_raw}' shows critical deficit relative to claimed milestone progress ({claimed_milestone_pct:.1f}%). Substantial lag between reported physical stage and claimed billing.",
                        claimedStage=stage_raw,
                        claimedMilestonePct=claimed_milestone_pct,
                        humanVerificationRecommendation="Priority field inspection recommended to verify physical execution of superstructure/finishing before approving disbursement.",
                    )
                )
                track_b_scores.append(70.0)
        else:  # claimed_milestone_pct < min_pct
            findings.append(
                VisualFinding(
                    evidenceRef=ref,
                    category="REPORTED_STAGE_LEADS_PROGRESS",
                    explanation=f"Reported stage '{stage_raw}' leads claimed milestone progress ({claimed_milestone_pct:.1f}%). Expected provisional range is {min_pct:.0f}%-{max_pct:.0f}%.",
                    claimedStage=stage_raw,
                    claimedMilestonePct=claimed_milestone_pct,
                    humanVerificationRecommendation="Verify whether unbilled physical execution has occurred on site.",
                )
            )
            track_b_scores.append(15.0)

    # -------------------------------------------------------------------------
    # Scoring & Calibration
    # -------------------------------------------------------------------------
    track_a_score: Optional[float] = max(track_a_scores) if (has_track_a_data and track_a_scores) else None
    track_b_score: Optional[float] = max(track_b_scores) if (has_track_b_data and track_b_scores) else None

    if track_a_score is not None and track_b_score is not None:
        composite_score = min(100.0, round(0.40 * track_a_score + 0.60 * track_b_score, 1))
        status = "EVALUATED"
    elif track_a_score is not None:
        composite_score = min(100.0, round(track_a_score, 1))
        status = "EVALUATED"
    elif track_b_score is not None:
        composite_score = min(100.0, round(track_b_score, 1))
        status = "EVALUATED"
    else:
        composite_score = None
        status = "INSUFFICIENT_DATA"

    # Highest severity finding category
    top_finding: Optional[VisualFinding] = None
    if findings:
        top_finding = max(
            findings,
            key=lambda f: CATEGORY_SEVERITY_PRIORITY.get(f.category, 0),
        )

    finding_category = top_finding.category if top_finding else "INSUFFICIENT_PHOTO_EVIDENCE"
    explanation = top_finding.explanation if top_finding else "Visual evidence analysis completed."
    recommendation = top_finding.humanVerificationRecommendation if top_finding else "Verify physical work against measurement book folios."

    # -------------------------------------------------------------------------
    # Confidence Calibration
    # Reflects input availability & corroboration; never exceeds 0.70 in metadata-only mode.
    # -------------------------------------------------------------------------
    confidence: Optional[float] = None
    confidence_note: Optional[str] = None

    if status == "EVALUATED":
        on_site_gps_count = sum(
            1 for f in findings if f.category == "GEOTAG_VERIFIED_ON_SITE" and f.spatialDistanceMeters is not None
        )
        valid_stage_count = sum(
            1 for p in photos if (p.claimedStage or "").strip().upper() in STAGE_ORDER
        )

        if num_photos >= 2:
            if on_site_gps_count >= 2 and valid_stage_count >= 2:
                confidence = 0.70
                confidence_note = "High metadata corroboration across multiple photos with on-site GPS and consistent reported stages."
            elif valid_stage_count >= 2:
                confidence = 0.45
                confidence_note = "Multiple photos provided with reported stages, but EXIF metadata was unavailable or stripped."
            else:
                confidence = 0.50
                confidence_note = "Multiple photos evaluated with partial metadata corroboration."
        else:  # Single photo
            if on_site_gps_count >= 1 and valid_stage_count >= 1:
                confidence = 0.55
                confidence_note = "Single photo provided with on-site GPS coordinates and reported stage (single perspective limitation)."
            elif valid_stage_count >= 1:
                confidence = 0.40
                confidence_note = "Single photo provided with reported stage, but EXIF metadata was unavailable or stripped."
            elif on_site_gps_count >= 1:
                confidence = 0.35
                confidence_note = "Single photo with on-site GPS coordinates, but reported construction stage was unavailable."
            else:
                confidence = 0.20
                confidence_note = "Single photo with minimal metadata and unavailable reported stage."

    historical_status = (
        f"{len(historical_photos)} historical candidate photo record(s) screened"
        if historical_photos
        else "Historical cross-project comparison unavailable (no authorized candidate records provided)"
    )

    observed_values: Dict[str, Any] = {
        "photosEvaluatedCount": num_photos,
        "trackAMetadataDiscrepancyScore": track_a_score,
        "trackBStageDiscrepancyScore": track_b_score,
        "historicalComparisonStatus": historical_status,
        "claimedMilestonePct": claimed_milestone_pct,
    }

    comparison_basis = (
        "Provisional administrative heuristics based on typical public works breakdown; "
        "not official engineering standards. Does not perform image pixel analysis."
    )

    limitations = (
        f"Engine 5 evaluated {num_photos} photo record(s) via metadata tolerance and reported-stage consistency. "
        "Direct visual object detection and pixel-level stage classification require future computer vision models."
    )

    return VisualEvidenceEngineResult(
        status=status,
        score=composite_score,
        confidence=confidence,
        confidenceNote=confidence_note,
        limitations=limitations,
        supportingEvidenceRefs=evidence_refs,
        supportingProjectRefs=supporting_project_refs,
        supportingRecordRefs=[],
        trackAMetadataDiscrepancyScore=track_a_score,
        trackBStageDiscrepancyScore=track_b_score,
        trackAMetadataConsistencyScore=track_a_score,
        trackBStageClassificationScore=track_b_score,
        findingCategory=finding_category,
        explanation=explanation,
        observedValues=observed_values,
        comparisonBasis=comparison_basis,
        humanVerificationRecommendation=recommendation,
        findings=findings,
    )


def _has_informative_phash(phash: str) -> bool:
    if not is_valid_phash(phash):
        return False
    bits = bin(int(phash.strip().lower(), 16)).count("1")
    return 4 <= bits <= 60


def compare_before_after_evidence(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Extension 04: Before-vs-After Field Verification & Anti-Spoofing Comparison
    built directly inside VisualEvidenceConsistencyEngine.

    Safety invariants:
      - Missing GPS, missing timestamp, or blurry/dark images are NEVER treated as fraud.
      - Never claims AI has conclusively proved a repair happened.
      - Doubtful or inconsistent evidence is always routed to human review.
    """
    before_photos: List[Dict[str, Any]] = payload.get("beforePhotos") or []
    after_photo: Optional[Dict[str, Any]] = payload.get("afterPhoto")
    other_photos: List[Dict[str, Any]] = payload.get("otherComplaintPhotos") or []
    complaint_lat = payload.get("complaintLatitude")
    complaint_lon = payload.get("complaintLongitude")
    complaint_submitted = parse_and_normalize_timestamp(payload.get("complaintSubmittedAt"))

    matched_checks: List[str] = []
    concern_checks: List[str] = []
    missing_metadata: List[str] = []

    if not after_photo:
        missing_metadata.append("AFTER photograph not submitted")
        return {
            "overallStatus": "INSUFFICIENT_EVIDENCE",
            "visualComparisonStatus": "INSUFFICIENT_EVIDENCE",
            "duplicateReuseStatus": "NOT_EVALUATED",
            "croppedCopyStatus": "NOT_EVALUATED",
            "locationConsistencyStatus": "LOCATION_UNAVAILABLE",
            "timestampConsistencyStatus": "TIMESTAMP_MISSING",
            "imageQualityStatus": "INSUFFICIENT_EVIDENCE",
            "visualChangeSummary": "No AFTER photograph was provided for comparison.",
            "matchedChecks": matched_checks,
            "concernChecks": concern_checks,
            "missingMetadata": missing_metadata,
            "explanation": "Additional AFTER photograph evidence is required before comparison can be completed.",
            "additionalEvidenceRequested": True,
            "humanReviewRequired": True,
        }

    after_sha = (after_photo.get("sha256") or "").strip().lower()
    after_phash = (after_photo.get("perceptualHash") or "").strip().lower()
    after_lat = after_photo.get("latitude")
    after_lon = after_photo.get("longitude")
    after_ts = parse_and_normalize_timestamp(after_photo.get("capturedAt"))
    after_blur = after_photo.get("blurScore")
    after_brightness = after_photo.get("brightnessScore")

    # 1. Image Clarity / Quality Check
    image_quality_status = "QUALITY_ACCEPTABLE"
    if after_blur is not None and float(after_blur) < 4.0:
        image_quality_status = "UNCLEAR_PHOTO_QUALITY"
        concern_checks.append(f"AFTER photo appears too blurry for reliable visual inspection (clarity={float(after_blur):.2f}).")
    if after_brightness is not None:
        b = float(after_brightness)
        if b < 35.0:
            image_quality_status = "UNCLEAR_PHOTO_QUALITY"
            concern_checks.append(f"AFTER photo appears too dark for clear verification (brightness={b:.1f}/255).")
        elif b > 235.0:
            image_quality_status = "UNCLEAR_PHOTO_QUALITY"
            concern_checks.append(f"AFTER photo appears overexposed (brightness={b:.1f}/255).")
    if image_quality_status == "QUALITY_ACCEPTABLE":
        matched_checks.append("AFTER photo clarity and lighting are acceptable for inspection.")

    # 2. Reused / Duplicate Photo Detection (against BEFORE & other complaints)
    duplicate_reuse_status = "NO_REUSE_DETECTED"
    cropped_copy_status = "NO_CROPPED_COPY_DETECTED"
    reference_pool = [(p, "BEFORE") for p in before_photos] + [(p, "OTHER_COMPLAINT") for p in other_photos]

    for ref, source_label in reference_pool:
        ref_sha = (ref.get("sha256") or "").strip().lower()
        ref_phash = (ref.get("perceptualHash") or "").strip().lower()
        ref_crop_sig = ref.get("cropSignature") or ""
        ref_name = ref.get("fileName") or source_label

        if after_sha and ref_sha and after_sha == ref_sha:
            duplicate_reuse_status = "REUSED_PHOTO_DETECTED"
            concern_checks.append(f"AFTER photo matches exact checksum of {source_label} photo ({ref_name}).")
            break

        if _has_informative_phash(after_phash) and _has_informative_phash(ref_phash):
            dist = hamming_distance(after_phash, ref_phash)
            if dist is not None and dist <= 4:
                duplicate_reuse_status = "REUSED_PHOTO_DETECTED"
                concern_checks.append(f"AFTER photo is visually identical to {source_label} photo ({ref_name}, pHash distance={dist}).")
                break

        # 3. Cropped / Modified Copy Detection via multi-region cropSignature
        if _has_informative_phash(after_phash) and ref_crop_sig:
            for sub_hash in str(ref_crop_sig).split("|"):
                sub_clean = sub_hash.strip().lower()
                if _has_informative_phash(sub_clean):
                    cdist = hamming_distance(after_phash, sub_clean)
                    if cdist is not None and cdist <= 6:
                        cropped_copy_status = "CROPPED_COPY_SUSPECTED"
                        concern_checks.append(
                            f"AFTER photo closely matches a cropped/sub-region of {source_label} photo ({ref_name}, distance={cdist})."
                        )
                        break
            if cropped_copy_status == "CROPPED_COPY_SUSPECTED":
                break

    if duplicate_reuse_status == "NO_REUSE_DETECTED":
        matched_checks.append("No exact or near-identical photograph reuse detected.")
    if cropped_copy_status == "NO_CROPPED_COPY_DETECTED":
        matched_checks.append("No cropped-copy match detected against prior evidence.")

    # 4. Visual Comparison (BEFORE vs AFTER)
    if not before_photos:
        visual_comparison_status = "INSUFFICIENT_EVIDENCE"
        visual_change_summary = "No original BEFORE photograph was attached; AFTER photograph was evaluated independently."
        missing_metadata.append("Original BEFORE photograph unavailable for side-by-side comparison.")
    elif duplicate_reuse_status != "NO_REUSE_DETECTED":
        visual_comparison_status = "INCONSISTENT"
        visual_change_summary = "AFTER photograph appears to reuse an earlier photograph rather than showing a new post-repair state."
    elif cropped_copy_status != "NO_CROPPED_COPY_DETECTED":
        visual_comparison_status = "INCONSISTENT"
        visual_change_summary = "AFTER photograph appears similar to a cropped region of prior evidence; human review required."
    else:
        first_before = before_photos[0]
        b_phash = (first_before.get("perceptualHash") or "").strip().lower()
        dist = hamming_distance(after_phash, b_phash) if (is_valid_phash(after_phash) and is_valid_phash(b_phash)) else None
        if dist is not None:
            visual_comparison_status = "VISUAL_CHANGE_OBSERVED"
            visual_change_summary = (
                f"Visible structural/scene differences detected between BEFORE and AFTER photographs (pHash distance={dist}/64 bits). "
                "This indicates visual change, not conclusive proof of repair."
            )
            matched_checks.append("Visible differences observed between BEFORE and AFTER photographs.")
        else:
            visual_comparison_status = "POSSIBLE_MATCH"
            visual_change_summary = "BEFORE and AFTER photographs were compared; perceptual hash metadata was partial."

    # 5. Location Consistency
    target_lat = complaint_lat
    target_lon = complaint_lon
    if (target_lat is None or target_lon is None) and before_photos:
        target_lat = before_photos[0].get("latitude")
        target_lon = before_photos[0].get("longitude")

    if after_lat is None or after_lon is None:
        location_status = "LOCATION_UNAVAILABLE"
        missing_metadata.append("GPS coordinates unavailable on AFTER photograph (not treated as fraud).")
    elif target_lat is None or target_lon is None:
        location_status = "LOCATION_UNCERTAIN"
        missing_metadata.append("Reference complaint/BEFORE GPS coordinates unavailable for distance verification.")
    else:
        meters = haversine_distance_meters(float(after_lat), float(after_lon), float(target_lat), float(target_lon))
        if meters is None:
            location_status = "LOCATION_UNCERTAIN"
        elif meters <= 250.0:
            location_status = "LOCATION_CONSISTENT"
            matched_checks.append(f"Reported GPS metadata (not independently verified) is within {meters:.0f}m of complaint/BEFORE location.")
        elif meters <= 1000.0:
            location_status = "LOCATION_UNCERTAIN"
            concern_checks.append(f"AFTER photo GPS is {meters:.0f}m from reference location (moderate offset).")
        else:
            location_status = "LOCATION_POTENTIALLY_INCONSISTENT"
            concern_checks.append(f"AFTER photo GPS is {meters:.0f}m away from complaint/BEFORE location (> 1000m).")

    # 6. Timestamp Consistency
    before_ts = parse_and_normalize_timestamp(before_photos[0].get("capturedAt")) if before_photos else None
    if after_ts is None:
        timestamp_status = "TIMESTAMP_MISSING"
        missing_metadata.append("EXIF/capture timestamp unavailable on AFTER photograph (not treated as fraud).")
    else:
        now_utc = datetime.now(timezone.utc)
        if after_ts > now_utc + timedelta(hours=2):
            timestamp_status = "TIMESTAMP_POTENTIALLY_INCONSISTENT"
            concern_checks.append("AFTER photo timestamp is in the future relative to server UTC time.")
        elif before_ts is not None and after_ts < before_ts:
            timestamp_status = "TIMESTAMP_POTENTIALLY_INCONSISTENT"
            concern_checks.append("AFTER photo timestamp precedes BEFORE photo timestamp.")
        elif complaint_submitted is not None and after_ts < complaint_submitted - timedelta(days=1):
            timestamp_status = "TIMESTAMP_POTENTIALLY_INCONSISTENT"
            concern_checks.append("AFTER photo timestamp predates original complaint submission.")
        else:
            timestamp_status = "TIMESTAMP_CONSISTENT"
            matched_checks.append("AFTER photo timestamp is chronologically consistent.")

    # 7. Overall Assessment (non-accusatory, AI never proves repair or declares fraud)
    additional_requested = image_quality_status == "UNCLEAR_PHOTO_QUALITY" or not before_photos
    if (
        duplicate_reuse_status != "NO_REUSE_DETECTED"
        or cropped_copy_status != "NO_CROPPED_COPY_DETECTED"
        or location_status == "LOCATION_POTENTIALLY_INCONSISTENT"
        or timestamp_status == "TIMESTAMP_POTENTIALLY_INCONSISTENT"
    ):
        overall_status = "INCONSISTENT"
        additional_requested = True
        explanation = (
            "Submitted AFTER evidence raised consistency concerns ("
            + "; ".join(concern_checks)
            + "). Evidence requires authorized human review; automated checks do not establish fraud."
        )
    elif image_quality_status == "UNCLEAR_PHOTO_QUALITY":
        overall_status = "INSUFFICIENT_EVIDENCE"
        explanation = (
            "Submitted AFTER photograph is unclear ("
            + "; ".join(concern_checks)
            + "). Please submit an additional clear photograph for human review."
        )
    elif not before_photos or location_status in {"LOCATION_UNAVAILABLE", "LOCATION_UNCERTAIN"} or timestamp_status == "TIMESTAMP_MISSING":
        overall_status = "POSSIBLE_MATCH" if before_photos else "HUMAN_REVIEW_REQUIRED"
        explanation = (
            "Evidence appears plausible based on available checks, though some metadata is missing/uncertain. "
            "Authorized human reviewer confirmation is required."
        )
    else:
        overall_status = "MATCHED"
        explanation = (
            "Evidence appears consistent across visual change, location, timestamp, and clarity checks. "
            "Human officer confirmation is still required to verify repair completion."
        )

    return {
        "overallStatus": overall_status,
        "visualComparisonStatus": visual_comparison_status,
        "duplicateReuseStatus": duplicate_reuse_status,
        "croppedCopyStatus": cropped_copy_status,
        "locationConsistencyStatus": location_status,
        "timestampConsistencyStatus": timestamp_status,
        "imageQualityStatus": image_quality_status,
        "visualChangeSummary": visual_change_summary,
        "matchedChecks": matched_checks,
        "concernChecks": concern_checks,
        "missingMetadata": missing_metadata,
        "explanation": explanation,
        "additionalEvidenceRequested": additional_requested,
        "humanReviewRequired": True,
    }
