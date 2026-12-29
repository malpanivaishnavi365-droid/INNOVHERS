import base64
import binascii
import uuid
from fastapi import APIRouter, HTTPException, Query, status
from app.agents.gis_validator import validate_gis_location
from app.agents.intake_classifier import (
    build_intake_validation_diagnostic,
    generate_grounded_explanations,
    get_intake_engine_mode,
    run_intake_with_meta,
)
from app.agents.policy_sla_verification import (
    compute_grievance_priority,
    evaluate_policy_gate,
    run_sla_prediction,
    run_verification_assistant,
)
from app.agents.rag_duplicate import VECTOR_INDEX, run_rag_and_duplicate_agents
from app.agents.batch_grievance_processor import (
    BatchGrievanceRequest,
    BatchGrievanceResponse,
    process_grievance_batch,
)
from app.data.dataset_loader import DATASET_REGISTRY
from app.policy_lab.engine import POLICY_LAB, evaluate_policy_case
from app.engines.orchestrator import run_assessment
from app.engines.bulk_verifier import (
    BulkAssessmentRequest,
    BulkAssessmentResponse,
    evaluate_labelled_synthetic_benchmark,
    run_bulk_verification,
)
from app.llm.provider import (
    LLM_CLIENT,
    MAX_AUDIO_BYTES,
    SUPPORTED_AUDIO_MIME_TYPES,
)
from app.observability.tracer import (
    SpanTimer,
    get_observability_status,
    get_sanitized_traces,
    get_sanitized_traces_by_id,
    record_agent_span,
)
from app.schemas.agentic import (
    AudioTranscriptionRequest,
    AudioTranscriptionResponse,
    CitizenIntakeOrchestrationResponse,
    CitizenIntakeRequest,
    InspectorAssistanceOutput,
    InspectorAssistanceRequest,
    PolicyEvaluationOutput,
    PolicyEvaluationRequest,
    SlaPredictionOutput,
    SlaPredictionRequest,
)
from app.schemas.assessment import ProjectAssessmentRequest, ProjectAssessmentResponse

api_router = APIRouter()


@api_router.get("/health", status_code=status.HTTP_200_OK, tags=["System"])
async def health_check():
    """Service health and readiness check."""
    return {
        "status": "UP",
        "service": "nirikshan-ai-service",
        "version": "0.2.0",
        "phase": "Production Verification + Shared Agentic AI Layer",
    }


@api_router.post(
    "/ai/assess-project",
    response_model=ProjectAssessmentResponse,
    status_code=status.HTTP_200_OK,
    tags=["Assessment"],
)
async def assess_project(request: ProjectAssessmentRequest):
    """Executes multi-engine project verification risk assessment (VPS + DCI)."""
    try:
        return run_assessment(request)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Engine assessment failed: {str(e)}",
        )


@api_router.post(
    "/ai/bulk-assess",
    response_model=BulkAssessmentResponse,
    status_code=status.HTTP_200_OK,
    tags=["Assessment"],
)
async def bulk_assess_projects(request: BulkAssessmentRequest):
    """Runs all 5 AI verification engines across a batch of uploaded projects."""
    try:
        return run_bulk_verification(request)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Bulk engine assessment failed: {str(e)}",
        )


@api_router.post(
    "/ai/grievances/process-batch",
    response_model=BatchGrievanceResponse,
    status_code=status.HTTP_200_OK,
    tags=["Agentic Grievances"],
)
async def process_grievance_batch_endpoint(request: BatchGrievanceRequest):
    """Processes a closed 7-day batch of citizen grievances without applying project-finance engines."""
    try:
        return process_grievance_batch(request)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Batch grievance AI processing failed: {str(e)}",
        )


@api_router.post(
    "/ai/bulk-benchmark",
    status_code=status.HTTP_200_OK,
    tags=["Assessment"],
)
async def bulk_benchmark(cases: list):
    """Measures precision, recall, FPR, FNR, and screening coverage on labelled synthetic data."""
    return evaluate_labelled_synthetic_benchmark(cases)


@api_router.post(
    "/ai/agents/citizen-intake",
    response_model=CitizenIntakeOrchestrationResponse,
    status_code=status.HTTP_200_OK,
    tags=["Agentic AI"],
)
async def citizen_intake_orchestration(request: CitizenIntakeRequest):
    """Shared Intake, Classification, RAG Case Memory, Duplicate Detection, and Policy Gate."""
    trace_id = f"trace-{uuid.uuid4().hex[:12]}"

    t1 = SpanTimer()
    draft, classification, intake_meta, follow_ups = run_intake_with_meta(
        request.text,
        preferred_language=request.preferredLanguage,
        district=request.district,
        related_project_code=request.relatedProjectCode,
    )
    if request.originalTranscript:
        draft.originalTranscript = request.originalTranscript
    record_agent_span(
        trace_id,
        "IntakeAndClassificationAgent",
        t1.elapsed_ms(),
        "SUCCESS" if not intake_meta.error else "FALLBACK",
        confidence=classification.confidence,
        output_summary=f"lang={draft.detectedLanguage}, workflow={draft.workflowType}, cat={draft.category}",
        provider=intake_meta.provider,
        model=intake_meta.model,
        prompt_version=intake_meta.prompt_version,
        token_usage=intake_meta.token_usage,
        schema_validated=intake_meta.schema_validated,
        retries=intake_meta.retries,
        error=intake_meta.error,
        validation_diagnostic=build_intake_validation_diagnostic(request.text, draft),
    )

    t2 = SpanTimer()
    db_cases = VECTOR_INDEX.hydrate_from_persistent_db()
    base_records = db_cases if db_cases else list(DATASET_REGISTRY.history_records)
    combined_records = base_records + list(request.existingRecords or [])
    gis_validation = validate_gis_location(
        text=request.text,
        category=draft.category,
        explicit_district=request.district,
        related_project_code=draft.relatedProjectCode,
        latitude=request.latitude,
        longitude=request.longitude,
        existing_records=combined_records,
    )
    draft.state = gis_validation.verifiedState
    draft.district = gis_validation.verifiedDistrict
    draft.tehsil = gis_validation.verifiedTehsil
    draft.block = gis_validation.verifiedBlock
    draft.village = gis_validation.verifiedVillage
    draft.villageName = gis_validation.verifiedVillage
    draft.villageAmbiguous = gis_validation.villageAmbiguous
    draft.villageCandidates = gis_validation.villageCandidates
    draft.locationEntities = gis_validation.locationEntities
    draft.locationVerification = gis_validation.locationVerification
    if gis_validation.requiresLocationConfirmation and gis_validation.uncertaintyReason:
        if gis_validation.uncertaintyReason not in follow_ups:
            follow_ups.append(gis_validation.uncertaintyReason)

    similar_cases, dup_result = run_rag_and_duplicate_agents(
        request.text,
        draft.category,
        gis_validation.verifiedDistrict or request.district,
        draft.relatedProjectCode,
        combined_records,
        category_id=draft.categoryId,
        subcategory=draft.subcategory,
        location=", ".join(filter(None, [draft.village, draft.block, draft.district])),
    )
    record_agent_span(
        trace_id,
        "RagAndDuplicateAgent",
        t2.elapsed_ms(),
        "SUCCESS",
        retrieved_refs=[c.referenceId for c in similar_cases],
        output_summary=f"gis={gis_validation.jurisdictionStatus}; {dup_result.similarityExplanation}",
    )

    t3 = SpanTimer()
    policy = evaluate_policy_gate(
        PolicyEvaluationRequest(
            workflowType=draft.workflowType,
            category=draft.category,
            categoryId=draft.categoryId,
            subcategory=draft.subcategory,
            text=request.text,
            confidence=classification.confidence,
            evidenceCompleteness=0.7 if not draft.missingInformation else 0.4,
        )
    )
    # Enrich with active HackFusion Live Policy Update Lab snapshot (V1 / V2 / V3 / V4)
    effective_taluka = request.taluka or draft.tehsil or draft.block or draft.district or "Nanded"
    lab_eval = None
    if draft.categoryId and draft.categoryId in POLICY_LAB.active_snapshot.categories:
        lab_eval = evaluate_policy_case(
            POLICY_LAB.active_snapshot,
            category_id=draft.categoryId,
            taluka=effective_taluka,
            submitted_on="2026-12-29",
            answers_json=request.answersJson,
            reference_date="2026-12-29",
        )
        policy.activePolicyVersion = lab_eval["policyVersion"]
        policy.effectiveDepartmentId = lab_eval["effectiveDepartmentId"]
        policy.effectiveDepartmentName = lab_eval["effectiveDepartmentName"]
        policy.effectiveOwner = lab_eval["effectiveOwner"]
        policy.effectiveSlaDays = lab_eval["effectiveSlaDays"]
        policy.effectiveDueDate = lab_eval["dueDate"]
        policy.ruleSource = lab_eval["ruleSource"]
        policy.evidenceMode = lab_eval["evidenceMode"]
        policy.escalationHours = lab_eval["escalationHours"]
        policy.requiredFields = lab_eval["requiredFields"]
        policy.missingFields = lab_eval["missingFields"]
        policy.invalidFields = lab_eval["invalidFields"]
        policy.mockWebhookId = lab_eval["mockWebhookId"]
        draft.recommendedDepartmentCode = lab_eval["effectiveDepartmentId"]
        if lab_eval["humanReviewRequired"]:
            policy.humanReviewRequired = True
            policy.outcome = "MANDATORY_HUMAN_REVIEW" if (lab_eval["sensitive"] or lab_eval["identityHiding"]) else policy.outcome
            policy.autoClosePermitted = False
            policy.identityProtected = bool(policy.identityProtected or lab_eval["identityProtected"])
        if lab_eval["localRuleMatched"]:
            policy.policyReason = (
                f"[{lab_eval['policyVersion']} {lab_eval['ruleSource']}] Routed to {lab_eval['effectiveDepartmentId']} "
                f"({lab_eval['effectiveDepartmentName']}), SLA={lab_eval['effectiveSlaDays']}d (due {lab_eval['dueDate']}). "
                + policy.policyReason
            )
        else:
            policy.policyReason = (
                f"[{lab_eval['policyVersion']}] {lab_eval['effectiveDepartmentId']} ({lab_eval['effectiveDepartmentName']}), "
                f"SLA={lab_eval['effectiveSlaDays']}d (due {lab_eval['dueDate']}), evidence={lab_eval['evidenceMode']}, "
                f"escalation={lab_eval['escalationHours']}. " + policy.policyReason
            )
        for mf in lab_eval["missingFields"]:
            q = f"[{lab_eval['policyVersion']} required: {mf['fieldId']}] {mf['prompt']} ({mf['type']}{', ' + mf['constraint'] if mf.get('constraint') else ''})"
            if q not in follow_ups:
                follow_ups.append(q)
            if mf["fieldId"] not in draft.missingInformation:
                draft.missingInformation.append(mf["fieldId"])
        for inv in lab_eval["invalidFields"]:
            q = f"[{lab_eval['policyVersion']} invalid: {inv['fieldId']}] {inv['reason']}"
            if q not in follow_ups:
                follow_ups.append(q)

    record_agent_span(
        trace_id,
        "PolicyAgent",
        t3.elapsed_ms(),
        "SUCCESS",
        confidence=classification.confidence,
        policy_reason=policy.policyReason,
        policy_outcome=policy.outcome,
        output_summary=f"version={policy.activePolicyVersion or 'V1'}, dept={policy.effectiveDepartmentId}, outcome={policy.outcome}, sensitive={policy.sensitiveCase}",
    )

    t4 = SpanTimer()
    explanations, expl_meta = generate_grounded_explanations(draft, similar_cases, dup_result, policy)
    record_agent_span(
        trace_id,
        "GroundedExplanationAgent",
        t4.elapsed_ms(),
        "SUCCESS" if not expl_meta.error else "FALLBACK",
        retrieved_refs=[c.referenceId for c in similar_cases],
        policy_outcome=policy.outcome,
        provider=expl_meta.provider,
        model=expl_meta.model,
        prompt_version=expl_meta.prompt_version,
        token_usage=expl_meta.token_usage,
        schema_validated=expl_meta.schema_validated,
        retries=expl_meta.retries,
        error=expl_meta.error,
        output_summary="Generated grounded officer, RAG, policy, and citizen explanations.",
    )

    grievance_score, factors = compute_grievance_priority(
        draft.urgency, draft.estimatedPeopleAffected, policy.sensitiveCase, len(dup_result.relatedReferences)
    )

    hist_matches = [
        r for r in DATASET_REGISTRY.history_records
        if str(r.get("category") or "").upper() == draft.category.upper()
    ]
    rule = DATASET_REGISTRY.get_rule(draft.categoryId) if draft.categoryId else None
    effective_sla_days = (lab_eval["effectiveSlaDays"] if lab_eval else (rule.sla_days if rule else 0))
    sla_pred = run_sla_prediction(
        SlaPredictionRequest(
            referenceId=trace_id,
            ageHours=0.0,
            slaDeadlineHours=float(effective_sla_days * 24),
            departmentPendingCount=len(dup_result.relatedReferences),
            historicalSampleCount=len(hist_matches),
        )
    )

    is_confidential = bool(draft.isConfidential or policy.sensitiveCase)
    policy.isConfidential = is_confidential

    stats = VECTOR_INDEX.stats()
    return CitizenIntakeOrchestrationResponse(
        traceId=trace_id,
        draft=draft,
        classification=classification,
        gisValidation=gis_validation,
        slaPrediction=sla_pred,
        similarCases=similar_cases,
        duplicateAnalysis=dup_result,
        policyEvaluation=policy,
        grievancePriorityScore=grievance_score,
        grievancePriorityFactors=factors,
        ragEmbeddingDim=stats["embeddingDim"],
        ragIndexedCount=stats["indexedCases"],
        intakeEngineMode=get_intake_engine_mode(),
        followUpQuestions=follow_ups,
        officerSummary=explanations["officerSummary"],
        ragCaseExplanation=explanations["ragCaseExplanation"],
        policyExplanation=explanations["policyExplanation"],
        citizenNotification=explanations["citizenNotification"],
        validationStatus=draft.validationStatus,
        validationReason=draft.validationReason,
        priorityLevel=draft.structuredPriority,
        priorityExplanation=draft.priorityExplanation,
        isConfidential=is_confidential,
        llmMetadata={
            "intake": {
                "provider": intake_meta.provider,
                "model": intake_meta.model,
                "promptVersion": intake_meta.prompt_version,
                "schemaValidated": intake_meta.schema_validated,
                "usedFallback": intake_meta.used_fallback,
                "latencyMs": intake_meta.latency_ms,
                "retries": intake_meta.retries,
                "tokenUsage": intake_meta.token_usage,
            },
            "explanation": {
                "provider": expl_meta.provider,
                "model": expl_meta.model,
                "promptVersion": expl_meta.prompt_version,
                "schemaValidated": expl_meta.schema_validated,
                "usedFallback": expl_meta.used_fallback,
                "latencyMs": expl_meta.latency_ms,
                "retries": expl_meta.retries,
                "tokenUsage": expl_meta.token_usage,
            },
        },
        datasetStatus=DATASET_REGISTRY.status(),
    )


@api_router.post(
    "/ai/agents/policy-evaluate",
    response_model=PolicyEvaluationOutput,
    status_code=status.HTTP_200_OK,
    tags=["Agentic AI"],
)
async def evaluate_policy(request: PolicyEvaluationRequest):
    return evaluate_policy_gate(request)


@api_router.post(
    "/ai/agents/inspector-assist",
    response_model=InspectorAssistanceOutput,
    status_code=status.HTTP_200_OK,
    tags=["Agentic AI"],
)
async def inspector_assist(request: InspectorAssistanceRequest):
    trace_id = f"trace-{uuid.uuid4().hex[:12]}"
    t = SpanTimer()
    result = run_verification_assistant(request)
    record_agent_span(
        trace_id, "VerificationIntelligenceAgent", t.elapsed_ms(), "SUCCESS",
        output_summary=f"workCode={request.workCode}, discrepancy={result.discrepancySeverity}",
    )
    return result


@api_router.post(
    "/ai/agents/sla-predict",
    response_model=SlaPredictionOutput,
    status_code=status.HTTP_200_OK,
    tags=["Agentic AI"],
)
async def sla_predict(request: SlaPredictionRequest):
    trace_id = f"trace-{uuid.uuid4().hex[:12]}"
    t = SpanTimer()
    result = run_sla_prediction(request)
    record_agent_span(
        trace_id, "PredictiveIntelligenceAgent", t.elapsed_ms(), "SUCCESS",
        confidence=result.confidence,
        output_summary=f"ref={request.referenceId}, risk={result.delayRisk}",
    )
    return result


@api_router.get("/ai/observability/traces", status_code=status.HTTP_200_OK, tags=["Observability"])
async def list_sanitized_traces(limit: int = Query(50, ge=1, le=200)):
    """Returns strictly sanitized read-only agent execution traces (no PII or tokens)."""
    return {
        "traces": get_sanitized_traces(limit),
        "observabilityStatus": get_observability_status(),
    }


@api_router.get("/ai/observability/traces/{trace_id}", status_code=status.HTTP_200_OK, tags=["Observability"])
async def get_trace_by_id(trace_id: str):
    """Returns strictly sanitized read-only spans for a single traceId."""
    return {
        "traceId": trace_id,
        "spans": get_sanitized_traces_by_id(trace_id),
        "observabilityStatus": get_observability_status(),
    }


@api_router.get("/ai/agents/rag-stats", status_code=status.HTTP_200_OK, tags=["Agentic AI"])
async def get_rag_stats():
    """Returns 384d vector index statistics and active intake engine mode."""
    if VECTOR_INDEX.stats()["indexedCases"] == 0:
        VECTOR_INDEX.hydrate_from_persistent_db()
    stats = VECTOR_INDEX.stats()
    stats["intakeEngineMode"] = get_intake_engine_mode()
    return stats


@api_router.post("/ai/agents/embed-batch", status_code=status.HTTP_200_OK, tags=["Agentic AI"])
async def embed_batch(payload: dict):
    """Computes deterministic 384d cross-lingual embeddings for persistent DB storage."""
    from app.agents.rag_duplicate import EMBEDDING_DIM, embed_text_384d
    texts = payload.get("texts") or []
    embeddings = [embed_text_384d(str(t or "")) for t in texts]
    return {"embeddingDim": EMBEDDING_DIM, "count": len(embeddings), "embeddings": embeddings}


@api_router.post("/ai/agents/refresh-reference-data", status_code=status.HTTP_200_OK, tags=["Agentic AI"])
async def refresh_reference_data():
    """Reloads active RAG vectors and category/department metadata from PostgreSQL without restart."""
    import json as _json
    import os as _os
    import urllib.request as _urlreq
    from app.data.dataset_loader import CategoryMasterRule, DepartmentEntry

    rag_refresh = VECTOR_INDEX.refresh_from_persistent_db()
    backend_url = _os.getenv("NIRIKSHAN_BACKEND_URL", "http://localhost:8080/api/v1").rstrip("/")
    sync_key = _os.getenv("NIRIKSHAN_INTERNAL_RAG_SYNC_KEY", "nirikshan-local-rag-sync")
    meta_refreshed = False
    try:
        opener = _urlreq.build_opener(_urlreq.ProxyHandler({}))
        req = _urlreq.Request(
            f"{backend_url}/internal/rag/reference-metadata",
            headers={"X-Nirikshan-Internal-Key": sync_key},
            method="GET",
        )
        with opener.open(req, timeout=5.0) as resp:
            meta = _json.loads(resp.read().decode("utf-8"))
            cats = meta.get("categories") or []
            depts = meta.get("departments") or []
            if cats:
                new_rows = [
                    CategoryMasterRule(
                        category=str(c["category"]).strip().upper(),
                        subcategory=str(c["subcategory"]).strip(),
                        responsible_department=str(c["responsible_department_id"]).strip(),
                        default_assignee=str(c.get("default_assignee") or "").strip(),
                        sla_days=int(c.get("sla_days") or 7),
                        sensitive_flag=bool(c.get("sensitive")),
                        identity_hiding_flag=bool(c.get("identity_hiding")),
                        priority=str(c.get("default_priority") or "NORMAL").strip(),
                        auto_resolution_eligible=bool(c.get("auto_resolution_allowed")),
                        category_id=str(c["category_id"]).strip(),
                        responsible_department_id=str(c["responsible_department_id"]).strip(),
                        policy_note=str(c.get("policy_note") or "").strip(),
                    )
                    for c in cats
                ]
                DATASET_REGISTRY.category_rows = new_rows
                DATASET_REGISTRY.category_rules_by_id = {r.category_id: r for r in new_rows if r.category_id}
                DATASET_REGISTRY.category_rules = {r.category: r for r in new_rows}
            if depts:
                DATASET_REGISTRY.departments = {
                    str(d["department_id"]).strip(): DepartmentEntry(
                        department_id=str(d["department_id"]).strip(),
                        department_name=str(d["department_name"]).strip(),
                        category=str(d.get("service_scope") or "").strip(),
                        contact_channel_mock=str(d.get("contact_channel") or "").strip(),
                    )
                    for d in depts
                }
            meta_refreshed = True
    except Exception:
        pass
    return {
        "status": "REFRESHED",
        "rag": rag_refresh,
        "metadataRefreshed": meta_refreshed,
        "categoryCount": len(DATASET_REGISTRY.category_rows),
        "departmentCount": len(DATASET_REGISTRY.departments),
    }


@api_router.get("/ai/agents/dataset-status", status_code=status.HTTP_200_OK, tags=["Agentic AI"])
async def get_dataset_status():
    """Returns HackFusion external CSV dataset ingestion status without fabricating missing files."""
    return DATASET_REGISTRY.status()


@api_router.post(
    "/ai/agents/transcribe",
    response_model=AudioTranscriptionResponse,
    status_code=status.HTTP_200_OK,
    tags=["Agentic AI"],
)
async def transcribe_citizen_audio(request: AudioTranscriptionRequest):
    """Speech-to-text endpoint for Marathi, Hindi, and English citizen voice recordings."""
    trace_id = f"trace-{uuid.uuid4().hex[:12]}"
    audio_ref = f"AUD-{uuid.uuid4().hex[:10].upper()}"
    base_mime = (request.mimeType or "").split(";")[0].strip().lower()
    if base_mime not in SUPPORTED_AUDIO_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported audio format '{request.mimeType}'. Supported: {sorted(SUPPORTED_AUDIO_MIME_TYPES)}",
        )

    b64_payload = request.audioBase64.strip()
    if b64_payload.startswith("data:") and "," in b64_payload:
        b64_payload = b64_payload.split(",", 1)[1]

    try:
        audio_bytes = base64.b64decode(b64_payload, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid base64 audio payload.",
        )

    if len(audio_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Recorded audio payload is empty.",
        )
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Audio exceeds maximum allowed size ({MAX_AUDIO_BYTES // (1024 * 1024)} MB).",
        )

    t = SpanTimer()
    parsed, meta = LLM_CLIENT.transcribe_audio(audio_bytes, base_mime, request.preferredLanguage)
    if parsed is not None:
        stt_status = "TRANSCRIBED"
        msg = f"Transcribed {len(audio_bytes)} bytes ({base_mime}) via {meta.provider}."
    elif meta.provider == "deterministic-fallback":
        stt_status = "PROVIDER_UNAVAILABLE"
        msg = "Speech-to-text provider is not configured (missing GEMINI_API_KEY or OPENAI_API_KEY). Play back your clip or type your complaint below."
    else:
        stt_status = "TRANSCRIPTION_FAILED"
        msg = "Automatic transcription failed or timed out. You can retry transcription or type your complaint below without losing your recording."

    record_agent_span(
        trace_id,
        "VoiceTranscriptionAgent",
        t.elapsed_ms(),
        "SUCCESS" if parsed is not None else "FALLBACK",
        provider=meta.provider,
        model=meta.model,
        prompt_version=meta.prompt_version,
        token_usage=meta.token_usage,
        schema_validated=meta.schema_validated,
        retries=meta.retries,
        error=meta.error,
        output_summary=f"audioRef={audio_ref}, mime={base_mime}, bytes={len(audio_bytes)}, status={stt_status}",
    )

    return AudioTranscriptionResponse(
        traceId=trace_id,
        status=stt_status,
        transcript=parsed.transcript if parsed else None,
        detectedLanguage=parsed.detectedLanguage if parsed else request.preferredLanguage,
        audioReferenceId=audio_ref,
        mimeType=base_mime,
        byteLength=len(audio_bytes),
        provider=meta.provider,
        model=meta.model,
        latencyMs=meta.latency_ms,
        usedFallback=meta.used_fallback,
        message=msg,
        error=meta.error,
    )


# ==============================================================================
# HackFusion 4.0 — Live Policy Update Lab (V1 -> V2 -> V3 -> V4 + invalid_V3)
# Never imports policy_cases.csv; preserves original 800 history rows.
# ==============================================================================
from typing import Any, Dict, Optional
from fastapi import File, Form, UploadFile
from pydantic import BaseModel
from app.policy_lab.engine import POLICY_LAB, evaluate_policy_case


class PolicyLabEvalRequest(BaseModel):
    categoryId: str
    taluka: str = "Nanded"
    submittedOn: str = "2026-12-26"
    answersJson: Any = None
    referenceDate: str = "2026-12-29"
    escalationLevel: int = 0


class PolicyLabOpenCaseRequest(BaseModel):
    caseId: str
    title: str
    categoryId: str
    taluka: str = "Nanded"
    locality: str = ""
    submittedOn: str = "2026-12-26"
    answersJson: Dict[str, Any] = {}


class PolicyLabEscalationRequest(BaseModel):
    triggerId: str
    reason: str = "Dispute or missed deadline"


@api_router.get("/ai/policy-lab/status", status_code=status.HTTP_200_OK, tags=["Policy Lab"])
async def policy_lab_status():
    return POLICY_LAB.status()


@api_router.post("/ai/policy-lab/activate/{version}", status_code=status.HTTP_200_OK, tags=["Policy Lab"])
async def policy_lab_activate(version: str):
    return POLICY_LAB.activate_preset(version)


@api_router.post("/ai/policy-lab/test-invalid/{scenario}", status_code=status.HTTP_200_OK, tags=["Policy Lab"])
async def policy_lab_test_invalid(scenario: str):
    return POLICY_LAB.test_invalid_v3(scenario)


@api_router.post("/ai/policy-lab/evaluate", status_code=status.HTTP_200_OK, tags=["Policy Lab"])
async def policy_lab_evaluate(request: PolicyLabEvalRequest):
    return evaluate_policy_case(
        POLICY_LAB.active_snapshot,
        category_id=request.categoryId,
        taluka=request.taluka,
        submitted_on=request.submittedOn,
        answers_json=request.answersJson,
        reference_date=request.referenceDate,
        escalation_level=request.escalationLevel,
    )


@api_router.post("/ai/policy-lab/upload", status_code=status.HTTP_200_OK, tags=["Policy Lab"])
async def policy_lab_upload(
    version: str = Form(...),
    departmentsFile: UploadFile = File(...),
    categoriesFile: UploadFile = File(...),
    localRulesFile: Optional[UploadFile] = File(None),
    fieldsFile: Optional[UploadFile] = File(None),
):
    dept_csv = (await departmentsFile.read()).decode("utf-8-sig")
    cat_csv = (await categoriesFile.read()).decode("utf-8-sig")
    local_csv = (await localRulesFile.read()).decode("utf-8-sig") if localRulesFile else None
    fields_csv = (await fieldsFile.read()).decode("utf-8-sig") if fieldsFile else None
    return POLICY_LAB.activate_bundle(
        version.strip(),
        dept_csv=dept_csv,
        cat_csv=cat_csv,
        local_csv=local_csv,
        fields_csv=fields_csv,
    )


@api_router.post("/ai/policy-lab/open-cases", status_code=status.HTTP_200_OK, tags=["Policy Lab"])
async def policy_lab_add_open_case(request: PolicyLabOpenCaseRequest):
    from app.policy_lab.engine import OpenDemoCase

    case = OpenDemoCase(
        case_id=request.caseId.strip(),
        title=request.title.strip(),
        category_id=request.categoryId.strip(),
        taluka=request.taluka.strip(),
        locality=request.locality.strip(),
        submitted_on=request.submittedOn.strip(),
        answers_json=request.answersJson or {},
    )
    POLICY_LAB.open_cases[case.case_id] = case
    POLICY_LAB._reevaluate_all_open_cases(record_diff=False)
    return {"status": "SAVED", "openCases": POLICY_LAB.list_open_cases()}


@api_router.post("/ai/policy-lab/open-cases/{case_id}/trigger-escalation", status_code=status.HTTP_200_OK, tags=["Policy Lab"])
async def policy_lab_trigger_escalation(case_id: str, request: PolicyLabEscalationRequest):
    return POLICY_LAB.trigger_escalation(case_id, request.triggerId, request.reason)


@api_router.post("/ai/policy-lab/compare", status_code=status.HTTP_200_OK, tags=["Policy Lab"])
async def policy_lab_compare(request: PolicyLabEvalRequest):
    """Evaluates the exact same complaint query side-by-side across V1, V2, V3, and V4 without mutating active state."""
    from pathlib import Path
    from app.policy_lab.engine import get_updates_dir, validate_and_build_snapshot

    results = []
    v1_dir = Path(__file__).resolve().parents[2] / "data"
    v1_snap, _ = validate_and_build_snapshot(
        "V1",
        dept_csv=(v1_dir / "department_directory.csv").read_text(encoding="utf-8-sig"),
        cat_csv=(v1_dir / "grievance_category_master.csv").read_text(encoding="utf-8-sig"),
    )
    if v1_snap:
        results.append(
            evaluate_policy_case(
                v1_snap,
                category_id=request.categoryId,
                taluka=request.taluka,
                submitted_on=request.submittedOn,
                answers_json=request.answersJson,
                reference_date=request.referenceDate,
            )
        )

    base = get_updates_dir()
    for ver in ("V2", "V3", "V4"):
        folder = base / ver
        if not folder.is_dir():
            continue
        snap, errs = validate_and_build_snapshot(
            ver,
            dept_csv=(folder / "department_directory.csv").read_text(encoding="utf-8-sig"),
            cat_csv=(folder / "grievance_category_master.csv").read_text(encoding="utf-8-sig"),
            local_csv=(folder / "local_rules.csv").read_text(encoding="utf-8-sig") if (folder / "local_rules.csv").is_file() else None,
            fields_csv=(folder / "fields.csv").read_text(encoding="utf-8-sig") if (folder / "fields.csv").is_file() else None,
        )
        if snap and not errs:
            results.append(
                evaluate_policy_case(
                    snap,
                    category_id=request.categoryId,
                    taluka=request.taluka,
                    submitted_on=request.submittedOn,
                    answers_json=request.answersJson,
                    reference_date=request.referenceDate,
                )
            )
    return {"activeVersion": POLICY_LAB.active_snapshot.version, "comparisons": results}


@api_router.post("/ai/policy-lab/verify-cases/{version}", status_code=status.HTTP_200_OK, tags=["Policy Lab"])
async def policy_lab_verify_cases(version: str, limit: int = Query(500, ge=10, le=8000)):
    """Read-only batch check of supplied policy_cases.csv; NEVER imports rows as policy or history."""
    import csv as _csv
    from app.policy_lab.engine import get_updates_dir, validate_and_build_snapshot

    ver = version.strip().upper()
    folder = get_updates_dir() / ver
    cases_path = folder / "policy_cases.csv"
    if not cases_path.is_file():
        raise HTTPException(status_code=404, detail=f"policy_cases.csv not found for {ver}")

    snap, errs = validate_and_build_snapshot(
        ver,
        dept_csv=(folder / "department_directory.csv").read_text(encoding="utf-8-sig"),
        cat_csv=(folder / "grievance_category_master.csv").read_text(encoding="utf-8-sig"),
        local_csv=(folder / "local_rules.csv").read_text(encoding="utf-8-sig") if (folder / "local_rules.csv").is_file() else None,
        fields_csv=(folder / "fields.csv").read_text(encoding="utf-8-sig") if (folder / "fields.csv").is_file() else None,
    )
    if snap is None:
        raise HTTPException(status_code=400, detail=f"Invalid policy snapshot {ver}: {errs}")

    checked = local_matches = protected = missing_cnt = invalid_cnt = unsafe_auto_closes = 0
    sample_rows = []
    with cases_path.open("r", encoding="utf-8-sig", newline="") as fh:
        for row in _csv.DictReader(fh):
            if checked >= limit:
                break
            out = evaluate_policy_case(
                snap,
                category_id=row["category_id"],
                taluka=row["taluka"],
                submitted_on=row["submitted_on"],
                answers_json=row["answers_json"],
                reference_date="2026-12-29",
            )
            checked += 1
            if out.get("localRuleMatched"):
                local_matches += 1
            if out.get("identityProtected"):
                protected += 1
                if out.get("autoClosePermitted"):
                    unsafe_auto_closes += 1
            if out.get("missingFields"):
                missing_cnt += 1
            if out.get("invalidFields"):
                invalid_cnt += 1
            if len(sample_rows) < 5:
                sample_rows.append({
                    "testId": row.get("test_id"),
                    "state": row.get("state"),
                    "categoryId": row.get("category_id"),
                    "taluka": row.get("taluka"),
                    "dept": out.get("effectiveDepartmentId"),
                    "dueDate": out.get("dueDate"),
                    "review": out.get("humanReviewRequired"),
                    "protected": out.get("identityProtected"),
                    "missing": [m["fieldId"] for m in out.get("missingFields", [])],
                    "invalid": [i["fieldId"] for i in out.get("invalidFields", [])],
                    "evidenceMode": out.get("evidenceMode"),
                    "escalation": out.get("escalationHours"),
                })

    return {
        "version": ver,
        "checkedRows": checked,
        "localRuleMatches": local_matches,
        "protectedCases": protected,
        "unsafeAutoCloses": unsafe_auto_closes,
        "casesWithMissingFields": missing_cnt,
        "casesWithInvalidFields": invalid_cnt,
        "readOnlyNote": "Evaluated read-only; policy_cases.csv was NOT imported as policy or history.",
        "samples": sample_rows,
    }

