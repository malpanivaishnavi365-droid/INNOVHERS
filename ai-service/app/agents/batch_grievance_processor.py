from __future__ import annotations

import hashlib
import re
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

from app.agents.intake_classifier import run_intake_with_meta
from app.agents.policy_sla_verification import evaluate_policy_gate
from app.agents.rag_duplicate import run_rag_and_duplicate_agents
from app.schemas.agentic import PolicyEvaluationRequest


class BatchGrievanceRecord(BaseModel):
    referenceId: str
    title: str = ""
    category: Optional[str] = None
    description: str = ""
    reasonForNeed: str = ""
    state: Optional[str] = None
    district: Optional[str] = None
    blockTaluka: Optional[str] = None
    villageLocality: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    priorityLevel: Optional[str] = None
    submittedAt: Optional[str] = None


class BatchGrievanceRequest(BaseModel):
    batchCode: str
    records: List[BatchGrievanceRecord] = Field(default_factory=list)


class BatchGrievanceResultItem(BaseModel):
    referenceId: str
    category: str
    validationStatus: str
    priority: str
    sensitive: bool
    duplicateGroupCode: Optional[str] = None
    relatedReferenceIds: List[str] = Field(default_factory=list)
    recommendedDepartment: str
    summary: str


class BatchGrievanceResponse(BaseModel):
    batchCode: str
    totalProcessed: int
    validCount: int
    invalidCount: int
    duplicateGroupsCount: int
    sensitiveCount: int
    results: List[BatchGrievanceResultItem]


def _normalize_tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9\u0900-\u097f]+", (text or "").lower()) if len(t) > 2}


def _jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def process_grievance_batch(req: BatchGrievanceRequest) -> BatchGrievanceResponse:
    """
    Processes a closed 7-day batch of citizen grievances using existing NIRIKSHAN
    intake, validation, policy gate, and RAG/duplicate detection services.
    Does NOT apply MPLADS project expenditure/photo engines to ordinary grievances.
    """
    results: List[BatchGrievanceResultItem] = []
    intra_batch_index: List[Dict[str, Any]] = []
    valid_count = 0
    invalid_count = 0
    sensitive_count = 0
    dup_groups_seen: set[str] = set()

    for rec in req.records:
        combined_text = " ".join(p for p in [rec.title, rec.description, rec.reasonForNeed] if p).strip()
        draft, classification, _meta, _follow_ups = run_intake_with_meta(
            text=combined_text or rec.title,
            preferred_language=None,
            district=rec.district,
        )

        # Preserve explicit valid category if intake returned OTHER
        registry_category = classification.category
        resolved_cat = {
            "WATER SUPPLY": "DRINKING_WATER",
            "ROADS AND INFRASTRUCTURE": "ROADS",
            "PUBLIC HEALTH SERVICES": "HEALTH",
            "STREET LIGHTING AND ELECTRICITY": "ENERGY",
        }.get(registry_category.upper(), registry_category)
        if resolved_cat == "OTHER" and rec.category and rec.category.upper() not in {"OTHER", ""}:
            resolved_cat = rec.category.upper()

        validation_status = draft.validationStatus
        if validation_status.startswith("INVALID"):
            invalid_count += 1
        else:
            valid_count += 1

        priority = draft.structuredPriority or (rec.priorityLevel or "NORMAL")
        policy_out = evaluate_policy_gate(
            PolicyEvaluationRequest(
                workflowType="JAN_AAVASHYAKTA",
                targetEntityType="REQUEST",
                category=registry_category,
                categoryId=classification.categoryId,
                subcategory=classification.subcategory,
                text=combined_text,
                confidence=classification.confidence,
            )
        )
        if policy_out.sensitiveCase:
            sensitive_count += 1

        # Intra-batch + historical duplicate grouping while preserving every original referenceId
        tokens = _normalize_tokens(f"{rec.title} {rec.description}")
        dup_code: Optional[str] = None
        related_refs: List[str] = []

        for prev in intra_batch_index:
            same_dist = (prev["district"] or "").lower() == (rec.district or "").lower()
            same_cat = prev["category"] == resolved_cat
            sim = _jaccard(tokens, prev["tokens"])
            if same_dist and same_cat and sim >= 0.45:
                dup_code = prev["dupCode"]
                if not dup_code:
                    seed = f"{req.batchCode}:{resolved_cat}:{rec.district}:{prev['referenceId']}"
                    dup_code = "DUP-" + hashlib.sha256(seed.encode("utf-8")).hexdigest()[:8].upper()
                    prev["dupCode"] = dup_code
                related_refs.append(prev["referenceId"])
                break

        if dup_code is None:
            _similar, dup_analysis = run_rag_and_duplicate_agents(
                query_text=combined_text,
                category=resolved_cat,
                district=rec.district,
                related_project_code=None,
                existing_records=[],
            )
            if dup_analysis.hasPotentialDuplicates and dup_analysis.rootIncidentReference:
                seed = f"{resolved_cat}:{rec.district}:{dup_analysis.rootIncidentReference}"
                dup_code = "DUP-" + hashlib.sha256(seed.encode("utf-8")).hexdigest()[:8].upper()
                related_refs.extend(dup_analysis.relatedReferences)

        if dup_code:
            dup_groups_seen.add(dup_code)

        # Preserve only explicit legacy department routes. Category-master synthetic
        # department IDs are resolved by the registry-backed backend flow; unknown
        # results remain visible as unresolved instead of being sent to buildings.
        legacy_departments = {
            "DRINKING_WATER": "WATER",
            "ROADS": "ROADS_CIVIL",
            "EDUCATION": "EDUCATION",
            "HEALTH": "HEALTH",
            "ENERGY": "ELECTRICAL",
            "COMMUNITY_BUILDINGS": "COMMUNITY_BUILDINGS",
        }
        dept = legacy_departments.get(resolved_cat, "UNRESOLVED")
        summary = (
            f"[{priority}] {resolved_cat} ({validation_status}) -> Dept {dept}"
            + (f" | Duplicate group {dup_code}" if dup_code else "")
            + (" | Sensitive/Human Review" if policy_out.sensitiveCase else "")
        )

        intra_batch_index.append({
            "referenceId": rec.referenceId,
            "district": rec.district or "",
            "category": resolved_cat,
            "tokens": tokens,
            "dupCode": dup_code,
        })

        results.append(
            BatchGrievanceResultItem(
                referenceId=rec.referenceId,
                category=resolved_cat,
                validationStatus=validation_status,
                priority=priority,
                sensitive=policy_out.sensitiveCase,
                duplicateGroupCode=dup_code,
                relatedReferenceIds=related_refs,
                recommendedDepartment=dept,
                summary=summary,
            )
        )

    # Backfill duplicateGroupCode on the root item of any intra-batch group
    dup_by_ref = {item["referenceId"]: item["dupCode"] for item in intra_batch_index}
    for r in results:
        if r.duplicateGroupCode is None and dup_by_ref.get(r.referenceId):
            r.duplicateGroupCode = dup_by_ref[r.referenceId]

    return BatchGrievanceResponse(
        batchCode=req.batchCode,
        totalProcessed=len(results),
        validCount=valid_count,
        invalidCount=invalid_count,
        duplicateGroupsCount=len(dup_groups_seen),
        sensitiveCount=sensitive_count,
        results=results,
    )
