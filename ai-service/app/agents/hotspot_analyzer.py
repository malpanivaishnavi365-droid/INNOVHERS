from typing import Any, Dict, List


_CATEGORY_HYPOTHESES = {
    "WATER": (
        "A damaged, corroded, or ageing pipeline section or recurring joint failure may be contributing to repeated leakage.",
        "Inspect the local pipeline segment, valve joints, and pressure points for recurring leakage."
    ),
    "DRINKING_WATER": (
        "An ageing distribution pipe, joint seal wear, or pressure fluctuation may be contributing to repeated water supply failures.",
        "Inspect the local supply line, joints, and pump/valve connections."
    ),
    "ROADS_CIVIL": (
        "Subsurface drainage issues, water seepage, or a weak road base/foundation may be causing surface damage to return after repairs.",
        "Inspect road sub-base stability, nearby drainage channels, and water-logging points."
    ),
    "DRAINAGE": (
        "Inadequate drainage capacity, downstream siltation, or recurring blockage may be causing repeated overflow.",
        "Inspect downstream culvert/drain capacity, gradient, and blockage choke points."
    ),
    "SANITATION": (
        "Recurring drainage blockage, sewer line bottleneck, or insufficient collection capacity may be contributing to repeat incidents.",
        "Inspect local sewer/drainage lines and collection points for recurring bottlenecks."
    ),
    "ELECTRICITY": (
        "An underlying distribution transformer, feeder line, or joint insulation issue may be causing repeated outages or faults.",
        "Inspect the local feeder line, transformer load, and pole connections."
    ),
}


def analyze_hotspot_root_cause(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Extension 06: Advisory Root-Cause Hypothesis & Preventive Inspection Generator.

    Safety invariants:
      - Root causes are hypotheses, never confirmed facts.
      - Never fabricates grievance IDs, dates, coordinates, or repair records.
      - Never accuses contractors or officers or assigns fraud probabilities.
      - Never auto-approves repairs or expenditure; officer review is mandatory.
    """
    category = str(payload.get("category") or "INFRASTRUCTURE").strip().upper()
    locality = str(payload.get("locality") or "Unknown locality").strip()
    distinct_incidents = int(payload.get("distinctIncidentCount") or 0)
    total_reports = int(payload.get("totalReportCount") or 0)
    grievance_refs: List[str] = [str(r) for r in (payload.get("grievanceRefs") or []) if r]
    incident_dates: List[str] = [str(d) for d in (payload.get("incidentDates") or []) if d]
    repair_dates: List[str] = [str(d) for d in (payload.get("earlierRepairDates") or []) if d]
    geo_confidence = str(payload.get("geoConfidence") or "LOCALITY_HIERARCHY").strip()

    observed_parts = [
        f"{distinct_incidents} distinct {category} incident(s) ({total_reports} citizen report(s)) observed in {locality}."
    ]
    if grievance_refs:
        observed_parts.append(f"Supporting references: {', '.join(grievance_refs[:12])}.")
    if incident_dates:
        observed_parts.append(f"Incident dates: {', '.join(incident_dates[:12])}.")
    if repair_dates:
        observed_parts.append(f"Earlier repair/verification recorded on: {', '.join(repair_dates[:6])}; issues recurred afterward.")
    else:
        observed_parts.append("No confirmed earlier repair completion timestamp was found in linked records.")

    hypothesis_template, inspection_template = _CATEGORY_HYPOTHESES.get(
        category,
        (
            f"An underlying {category.lower().replace('_', ' ')} asset or maintenance condition may be contributing to recurring incidents.",
            f"Conduct a preventive field inspection of the {category.lower().replace('_', ' ')} infrastructure in {locality}."
        ),
    )

    missing: List[str] = []
    if geo_confidence != "EXACT_COORDINATES":
        missing.append("Exact GPS coordinates are unavailable for some or all complaints; locality-level matching has lower spatial precision.")
    if not repair_dates:
        missing.append("Confirmed repair completion records and before/after field verification evidence are incomplete or unavailable.")
    missing.append("Physical engineering/site inspection is required to confirm whether a structural defect actually exists.")

    if distinct_incidents >= 3 and repair_dates and geo_confidence == "EXACT_COORDINATES":
        strength = "HIGH"
    elif distinct_incidents >= 2:
        strength = "MODERATE"
    else:
        strength = "LOW"

    return {
        "observedEvidence": " ".join(observed_parts),
        "possibleExplanation": f"Hypothesis (not confirmed fact): {hypothesis_template}",
        "evidenceStrength": strength,
        "missingInformation": " ".join(missing),
        "recommendedInspection": f"{inspection_template} (Subject to authorized officer review.)",
        "citedGrievanceRefs": grievance_refs,
        "advisoryOnly": True,
        "autoApproveAllowed": False,
        "humanReviewRequired": True,
    }
