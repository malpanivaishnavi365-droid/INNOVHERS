from datetime import date, datetime, timezone
import math
import statistics
import uuid
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

from app.engines.orchestrator import run_assessment
from app.schemas.assessment import (
    AssessmentContext,
    Coordinates,
    CostAnalysisItemInput,
    DuplicateCandidateProjectInput,
    ExifMetadataInput,
    FinancialsInput,
    HistoricalPhotoRecordInput,
    PeerGroupStatisticsInput,
    PhotoEvidenceInput,
    ProjectAssessmentRequest,
    ProjectMasterInput,
    TimelineInput,
)


class BulkProjectRowInput(BaseModel):
    workCode: str
    title: str
    description: Optional[str] = None
    workCategory: str = "OTHER"
    state: str = ""
    district: str = ""
    blockTehsil: Optional[str] = None
    villageTown: Optional[str] = None
    sanctionedAmount: Optional[float] = None
    releasedAmount: Optional[float] = None
    cumulativeExpenditure: Optional[float] = None
    reportedPhysicalProgressPct: Optional[float] = None
    startDate: Optional[str] = None
    expectedCompletionDate: Optional[str] = None
    actualCompletionDate: Optional[str] = None
    status: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    contractorRef: Optional[str] = None
    photoRefs: List[str] = Field(default_factory=list)
    photoPHash: Optional[str] = None
    photoLatitude: Optional[float] = None
    photoLongitude: Optional[float] = None
    photoCapturedAt: Optional[str] = None


class BulkAssessmentRequest(BaseModel):
    datasetName: str = "Uploaded Dataset"
    isSandboxDemo: bool = False
    projects: List[BulkProjectRowInput] = Field(default_factory=list)


class BulkFindingItem(BaseModel):
    workCode: str
    engineName: str
    findingCategory: str
    explanation: str
    supportingInputs: Dict[str, Any] = Field(default_factory=dict)
    evidenceRefs: List[str] = Field(default_factory=list)
    confidence: Optional[float] = None
    missingInformation: Optional[str] = None
    recommendedAction: str
    timestamp: datetime


class BulkProjectResultItem(BaseModel):
    workCode: str
    title: str
    district: str
    state: str
    workCategory: str
    verificationStatus: str
    statuses: List[str] = Field(default_factory=list)
    verificationPriorityScore: Optional[float] = None
    dataCompletenessIndex: Optional[float] = None
    engineStatuses: Dict[str, str] = Field(default_factory=dict)
    findings: List[BulkFindingItem] = Field(default_factory=list)
    missingFields: List[str] = Field(default_factory=list)
    reviewStatus: str = "PENDING_REVIEW"


class BulkAssessmentResponse(BaseModel):
    datasetName: str
    isSandboxDemo: bool
    totalProcessed: int
    noAnomalyCount: int
    potentialAnomalyCount: int
    duplicateSuspectedCount: int
    delayRiskCount: int
    progressMismatchCount: int
    visualMismatchCount: int
    insufficientDataCount: int
    humanReviewCount: int
    disclaimer: str = (
        "AI-generated verification findings are decision-support outputs and require "
        "authorized government review before official action."
    )
    results: List[BulkProjectResultItem] = Field(default_factory=list)


def _parse_date(val: Optional[str]) -> Optional[date]:
    if not val:
        return None
    s = str(val).strip()[:10]
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _compute_category_peer_stats(projects: List[BulkProjectRowInput]) -> Dict[str, PeerGroupStatisticsInput]:
    by_cat: Dict[str, List[float]] = {}
    for p in projects:
        if p.sanctionedAmount is not None and p.sanctionedAmount > 0:
            by_cat.setdefault(p.workCategory.upper(), []).append(float(p.sanctionedAmount))
    stats: Dict[str, PeerGroupStatisticsInput] = {}
    for cat, vals in by_cat.items():
        if len(vals) >= 3:
            mean = statistics.mean(vals)
            std = statistics.pstdev(vals) if len(vals) > 1 else 0.0
            s_vals = sorted(vals)
            stats[cat] = PeerGroupStatisticsInput(
                sampleCount=len(vals),
                meanRate=round(mean, 2),
                stdDevRate=round(max(std, 1.0), 2),
                medianRate=round(statistics.median(vals), 2),
                p25Rate=round(s_vals[max(0, len(s_vals) // 4)], 2),
                p75Rate=round(s_vals[min(len(s_vals) - 1, (3 * len(s_vals)) // 4)], 2),
                ratePeriod="current-batch",
                selectionCriteria=f"Same workCategory={cat} within uploaded dataset",
                confidenceLimitation="Batch-level peer comparison only; validate against official SoR.",
            )
    return stats


def run_bulk_verification(req: BulkAssessmentRequest) -> BulkAssessmentResponse:
    peer_stats = _compute_category_peer_stats(req.projects)
    seen_codes: Dict[str, int] = {}
    for p in req.projects:
        seen_codes[p.workCode.strip().upper()] = seen_codes.get(p.workCode.strip().upper(), 0) + 1

    results: List[BulkProjectResultItem] = []
    no_anom = pot_anom = dup_cnt = delay_cnt = prog_cnt = vis_cnt = insuf_cnt = rev_cnt = 0

    for idx, p in enumerate(req.projects):
        now = datetime.now(timezone.utc)
        proj_uuid = uuid.uuid5(uuid.NAMESPACE_DNS, f"nirikshan-bulk-{p.workCode}-{idx}")
        coords = (
            Coordinates(latitude=float(p.latitude), longitude=float(p.longitude), locationPrecision="EXACT_GPS")
            if p.latitude is not None and p.longitude is not None
            else None
        )
        missing: List[str] = []
        if p.sanctionedAmount is None:
            missing.append("sanctionedAmount")
        if p.cumulativeExpenditure is None:
            missing.append("cumulativeExpenditure")
        if p.reportedPhysicalProgressPct is None:
            missing.append("reportedPhysicalProgressPct")
        if coords is None:
            missing.append("latitude/longitude")

        # Duplicate candidates: all other rows in batch
        dup_candidates = []
        for j, other in enumerate(req.projects):
            if j == idx:
                continue
            o_coords = (
                Coordinates(latitude=float(other.latitude), longitude=float(other.longitude), locationPrecision="EXACT_GPS")
                if other.latitude is not None and other.longitude is not None
                else None
            )
            dup_candidates.append(
                DuplicateCandidateProjectInput(
                    candidateProjectId=str(uuid.uuid5(uuid.NAMESPACE_DNS, f"nirikshan-bulk-{other.workCode}-{j}")),
                    workCode=other.workCode,
                    title=other.title,
                    description=other.description,
                    workCategory=other.workCategory,
                    coordinates=o_coords,
                )
            )

        cost_items = []
        if p.sanctionedAmount is not None and p.sanctionedAmount > 0:
            cost_items.append(
                CostAnalysisItemInput(
                    evidenceRef=f"batch-cost-{p.workCode}",
                    sorItemCode=p.workCategory.upper(),
                    normalizedDescription=p.title,
                    quantity=1.0,
                    unitOfMeasure="WORK",
                    claimedRate=float(p.sanctionedAmount),
                    region=p.district or "UNSPECIFIED",
                    peerGroupStatistics=peer_stats.get(p.workCategory.upper()),
                )
            )

        s_date = _parse_date(p.startDate)
        e_date = _parse_date(p.expectedCompletionDate)
        timeline = (
            TimelineInput(sanctionDate=s_date, stipulatedCompletionDate=e_date, evaluationDate=date.today())
            if (s_date or e_date)
            else None
        )

        photos: List[PhotoEvidenceInput] = []
        hist_photos: List[HistoricalPhotoRecordInput] = []
        if p.photoRefs or p.photoPHash:
            ref = p.photoRefs[0] if p.photoRefs else f"photo-{p.workCode}"
            exif = None
            if p.photoLatitude is not None or p.photoLongitude is not None or p.photoCapturedAt:
                cap_dt = None
                if p.photoCapturedAt:
                    try:
                        cap_dt = datetime.fromisoformat(p.photoCapturedAt.replace("Z", "+00:00"))
                    except ValueError:
                        cap_dt = None
                exif = ExifMetadataInput(latitude=p.photoLatitude, longitude=p.photoLongitude, captureTimestamp=cap_dt)
            photos.append(
                PhotoEvidenceInput(
                    evidenceRef=ref,
                    claimedStage=(p.status or "IN_PROGRESS").upper(),
                    pHash=p.photoPHash,
                    exif=exif,
                )
            )
            for j, other in enumerate(req.projects):
                if j != idx and other.photoPHash:
                    hist_photos.append(
                        HistoricalPhotoRecordInput(
                            candidateProjectId=str(uuid.uuid5(uuid.NAMESPACE_DNS, f"nirikshan-bulk-{other.workCode}-{j}")),
                            workCode=other.workCode,
                            evidenceRef=other.photoRefs[0] if other.photoRefs else f"photo-{other.workCode}",
                            pHash=other.photoPHash,
                        )
                    )

        assess_req = ProjectAssessmentRequest(
            assessmentContext=AssessmentContext(
                projectId=proj_uuid,
                workCode=p.workCode,
                triggerType="BULK_SANDBOX_DEMO" if req.isSandboxDemo else "BULK_DATASET_VERIFICATION",
            ),
            projectMaster=ProjectMasterInput(
                title=p.title,
                description=p.description,
                workCategory=p.workCategory,
                district=p.district or "UNSPECIFIED",
                state=p.state or "UNSPECIFIED",
                coordinates=coords,
            ),
            financials=FinancialsInput(
                sanctionedAmount=float(p.sanctionedAmount or 0.0),
                cumulativeExpenditure=float(p.cumulativeExpenditure or 0.0),
                latestBillClaimedAmount=float(p.releasedAmount or p.cumulativeExpenditure or 0.0),
                claimedMilestonePct=float(p.reportedPhysicalProgressPct or 0.0),
            ),
            costAnalysisItems=cost_items,
            duplicateCandidateProjects=dup_candidates,
            timeline=timeline,
            photoEvidence=photos,
            historicalPhotoRecords=hist_photos,
        )

        assessed = run_assessment(assess_req)
        er = assessed.engineResults
        statuses: List[str] = []
        findings: List[BulkFindingItem] = []

        engine_statuses = {
            "Cost Anomaly Detection": er.costAnomaly.status,
            "Duplicate Project Detection": er.duplicateRisk.status,
            "Delay Prediction": er.delayRisk.status,
            "Progress-Expenditure Consistency": er.progressSpendDivergence.status,
            "Visual Evidence Consistency": er.visualEvidence.status,
        }

        if er.costAnomaly.score is not None and er.costAnomaly.score >= 45.0:
            statuses.append("POTENTIAL_ANOMALY")
            findings.append(BulkFindingItem(
                workCode=p.workCode, engineName="Cost Anomaly Detection", findingCategory="COST_ANOMALY",
                explanation=er.costAnomaly.explanation,
                supportingInputs={"sanctionedAmount": p.sanctionedAmount, "score": er.costAnomaly.score},
                evidenceRefs=er.costAnomaly.supportingEvidenceRefs,
                confidence=er.costAnomaly.confidence,
                recommendedAction="Review sanctioned cost against official Schedule of Rates (SoR).",
                timestamp=now,
            ))

        exact_dup_id = seen_codes.get(p.workCode.strip().upper(), 0) > 1
        if exact_dup_id or (er.duplicateRisk.score is not None and er.duplicateRisk.score >= 45.0):
            statuses.append("DUPLICATE_SUSPECTED")
            findings.append(BulkFindingItem(
                workCode=p.workCode, engineName="Duplicate Project Detection", findingCategory="DUPLICATE_SUSPECTED",
                explanation=("Exact duplicate Project ID detected in dataset. " if exact_dup_id else "") + er.duplicateRisk.explanation,
                supportingInputs={"workCode": p.workCode, "district": p.district, "score": er.duplicateRisk.score},
                evidenceRefs=er.duplicateRisk.supportingProjectRefs,
                confidence=er.duplicateRisk.confidence,
                recommendedAction="Compare overlapping work records; do not auto-delete without District Reviewer check.",
                timestamp=now,
            ))

        if er.delayRisk.score is not None and er.delayRisk.score >= 45.0:
            statuses.append("DELAY_RISK")
            findings.append(BulkFindingItem(
                workCode=p.workCode, engineName="Delay Prediction", findingCategory="DELAY_RISK",
                explanation=er.delayRisk.explanation,
                supportingInputs={"expectedCompletionDate": p.expectedCompletionDate, "progressPct": p.reportedPhysicalProgressPct},
                confidence=er.delayRisk.confidence,
                recommendedAction="Verify site progress and time-extension approvals.",
                timestamp=now,
            ))

        if er.progressSpendDivergence.score is not None and er.progressSpendDivergence.score >= 45.0:
            statuses.append("PROGRESS_EXPENDITURE_MISMATCH")
            findings.append(BulkFindingItem(
                workCode=p.workCode, engineName="Progress-Expenditure Consistency", findingCategory="PROGRESS_EXPENDITURE_MISMATCH",
                explanation=er.progressSpendDivergence.explanation,
                supportingInputs={"expenditure": p.cumulativeExpenditure, "progressPct": p.reportedPhysicalProgressPct},
                confidence=er.progressSpendDivergence.confidence,
                recommendedAction="Reconcile Measurement Book (MB) entries against reported expenditure.",
                timestamp=now,
            ))

        if er.visualEvidence.score is not None and er.visualEvidence.score >= 45.0:
            statuses.append("VISUAL_EVIDENCE_MISMATCH")
            findings.append(BulkFindingItem(
                workCode=p.workCode, engineName="Visual Evidence Consistency", findingCategory="VISUAL_EVIDENCE_MISMATCH",
                explanation=er.visualEvidence.explanation,
                supportingInputs={"photoRefs": p.photoRefs, "photoCoords": [p.photoLatitude, p.photoLongitude]},
                evidenceRefs=er.visualEvidence.supportingEvidenceRefs,
                confidence=er.visualEvidence.confidence,
                recommendedAction="Request geotagged re-inspection photograph from Field Inspector.",
                timestamp=now,
            ))

        if any(st == "INSUFFICIENT_DATA" for st in engine_statuses.values()) and not statuses:
            statuses.append("INSUFFICIENT_DATA")
        if not statuses:
            statuses.append("VERIFIED_NO_ANOMALY_DETECTED")
        elif any(s in {"POTENTIAL_ANOMALY", "PROGRESS_EXPENDITURE_MISMATCH", "VISUAL_EVIDENCE_MISMATCH"} for s in statuses):
            statuses.append("NEEDS_HUMAN_REVIEW")

        primary_status = statuses[0]
        if primary_status == "VERIFIED_NO_ANOMALY_DETECTED":
            no_anom += 1
        if "POTENTIAL_ANOMALY" in statuses:
            pot_anom += 1
        if "DUPLICATE_SUSPECTED" in statuses:
            dup_cnt += 1
        if "DELAY_RISK" in statuses:
            delay_cnt += 1
        if "PROGRESS_EXPENDITURE_MISMATCH" in statuses:
            prog_cnt += 1
        if "VISUAL_EVIDENCE_MISMATCH" in statuses:
            vis_cnt += 1
        if "INSUFFICIENT_DATA" in statuses:
            insuf_cnt += 1
        if "NEEDS_HUMAN_REVIEW" in statuses or len(findings) > 0:
            rev_cnt += 1

        results.append(
            BulkProjectResultItem(
                workCode=p.workCode,
                title=p.title,
                district=p.district or "UNSPECIFIED",
                state=p.state or "UNSPECIFIED",
                workCategory=p.workCategory,
                verificationStatus=primary_status,
                statuses=statuses,
                verificationPriorityScore=assessed.assessmentSummary.verificationPriorityScore,
                dataCompletenessIndex=assessed.assessmentSummary.dataCompletenessIndex,
                engineStatuses=engine_statuses,
                findings=findings,
                missingFields=missing,
            )
        )

    return BulkAssessmentResponse(
        datasetName=req.datasetName,
        isSandboxDemo=req.isSandboxDemo,
        totalProcessed=len(results),
        noAnomalyCount=no_anom,
        potentialAnomalyCount=pot_anom,
        duplicateSuspectedCount=dup_cnt,
        delayRiskCount=delay_cnt,
        progressMismatchCount=prog_cnt,
        visualMismatchCount=vis_cnt,
        insufficientDataCount=insuf_cnt,
        humanReviewCount=rev_cnt,
        results=results,
    )


def evaluate_labelled_synthetic_benchmark(cases: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Measures real precision, recall, FPR, FNR, and automation screening coverage
    against a labelled synthetic dataset (never hardcoded).
    """
    rows = [BulkProjectRowInput(**c["row"]) for c in cases]
    res = run_bulk_verification(BulkAssessmentRequest(datasetName="SyntheticBenchmark", isSandboxDemo=True, projects=rows))

    tp = fp = tn = fn = auto_screened = manual_review = 0
    for item, case in zip(res.results, cases):
        expected_anomaly = bool(case["expectedAnomaly"])
        predicted_anomaly = item.verificationStatus != "VERIFIED_NO_ANOMALY_DETECTED"
        if predicted_anomaly and expected_anomaly:
            tp += 1
        elif predicted_anomaly and not expected_anomaly:
            fp += 1
        elif not predicted_anomaly and not expected_anomaly:
            tn += 1
        else:
            fn += 1

        if item.verificationStatus == "VERIFIED_NO_ANOMALY_DETECTED":
            auto_screened += 1
        else:
            manual_review += 1

    total = max(1, len(cases))
    precision = round(tp / max(1, tp + fp), 4)
    recall = round(tp / max(1, tp + fn), 4)
    fpr = round(fp / max(1, fp + tn), 4)
    fnr = round(fn / max(1, fn + tp), 4)
    return {
        "totalCases": len(cases),
        "truePositives": tp,
        "falsePositives": fp,
        "trueNegatives": tn,
        "falseNegatives": fn,
        "precision": precision,
        "recall": recall,
        "falsePositiveRate": fpr,
        "falseNegativeRate": fnr,
        "automatedScreeningPct": round((auto_screened / total) * 100.0, 2),
        "manualReviewPct": round((manual_review / total) * 100.0, 2),
        "note": "Measured on labelled synthetic benchmark; distinguishes screening coverage from detection accuracy.",
    }
