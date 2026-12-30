import base64
import binascii
import uuid
from fastapi import APIRouter, HTTPException, Query, status
from app.agents.gis_validator import validate_gis_location
from app.agents.intake_classifier import (
    build_intake_validation_diagnostic,
    generate_grounded_explanations,
    get_intake_engine_mode,
    recommend_supporting_departments,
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
from app.security.security_guard import (
    inspect_untrusted_input,
    sanitize_rag_records,
)
from app.agents.voice_assistant import (
    process_voice_conversation_turn,
    synthesize_speech_audio,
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
    TextToSpeechRequest,
    TextToSpeechResponse,
    VoiceConversationTurnRequest,
    VoiceConversationTurnResponse,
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

    t0 = SpanTimer()
    sec_result = inspect_untrusted_input(request.text, source_channel="CITIZEN_TEXT")
    record_agent_span(
        trace_id,
        "SecurityGuardAgent",
        t0.elapsed_ms(),
        sec_result.outcome,
        policy_outcome=sec_result.outcome,
        policy_reason=sec_result.sanitized_explanation,
        output_summary=f"outcome={sec_result.outcome}, risk={sec_result.risk_score}, neutralized={sec_result.neutralized_segments_count}",
    )
    if sec_result.outcome == "BLOCKED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Input could not be processed as a valid civic grievance. Please describe your civic problem clearly without system instructions.",
        )

    effective_text = sec_result.sanitized_text or request.text

    t1 = SpanTimer()
    draft, classification, intake_meta, follow_ups = run_intake_with_meta(
        effective_text,
        preferred_language=request.preferredLanguage,
        district=request.district,
        related_project_code=request.relatedProjectCode,
    )
    if not classification.recommendedSupportingDepartments:
        classification.recommendedSupportingDepartments = recommend_supporting_departments(
            effective_text, classification.category
        )
    if request.originalTranscript:
        transcript_check = inspect_untrusted_input(request.originalTranscript, source_channel="VOICE_STT")
        draft.originalTranscript = transcript_check.sanitized_text or "[TRANSCRIPT_NEUTRALIZED]"
    if sec_result.outcome != "SAFE":
        follow_ups.append("Unauthorized instructions were ignored; only your civic complaint was retained for review.")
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
        validation_diagnostic=build_intake_validation_diagnostic(effective_text, draft),
    )

    t2 = SpanTimer()
    db_cases = VECTOR_INDEX.hydrate_from_persistent_db()
    base_records = db_cases if db_cases else list(DATASET_REGISTRY.history_records)
    raw_combined_records = base_records + list(request.existingRecords or [])
    combined_records, rag_infected_count, rag_attack_cats = sanitize_rag_records(raw_combined_records)
    gis_validation = validate_gis_location(
        text=effective_text,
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
        effective_text,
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
        output_summary=f"gis={gis_validation.jurisdictionStatus}; ragSanitized={rag_infected_count}; {dup_result.similarityExplanation}",
    )

    t3 = SpanTimer()
    policy = evaluate_policy_gate(
        PolicyEvaluationRequest(
            workflowType=draft.workflowType,
            category=draft.category,
            categoryId=draft.categoryId,
            subcategory=draft.subcategory,
            text=effective_text,
            confidence=classification.confidence,
            evidenceCompleteness=0.7 if not draft.missingInformation else 0.4,
        )
    )
    record_agent_span(
        trace_id,
        "PolicyAgent",
        t3.elapsed_ms(),
        "SUCCESS",
        confidence=classification.confidence,
        policy_reason=policy.policyReason,
        policy_outcome=policy.outcome,
        output_summary=f"outcome={policy.outcome}, sensitive={policy.sensitiveCase}",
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
    sla_pred = run_sla_prediction(
        SlaPredictionRequest(
            referenceId=trace_id,
            ageHours=0.0,
            slaDeadlineHours=float(rule.sla_days * 24 if rule else 0),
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
            "security": {
                "outcome": sec_result.outcome,
                "neutralizedSegments": sec_result.neutralized_segments_count,
                "ragSanitizedCount": rag_infected_count,
                "ragAttackCategories": rag_attack_cats,
                "citizenMessage": (
                    "Only your civic complaint details were retained for officer review."
                    if sec_result.outcome != "SAFE"
                    else "Verified safe."
                ),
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


@api_router.post("/ai/agents/compare-evidence", status_code=status.HTTP_200_OK, tags=["Agentic AI"])
async def compare_evidence_endpoint(payload: dict):
    """Extension 04: Before-vs-After Field Verification & Anti-Spoofing Comparison."""
    from app.engines.visual_evidence import compare_before_after_evidence
    return compare_before_after_evidence(payload)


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
    safe_transcript = parsed.transcript if parsed else None
    if parsed is not None and not parsed.transcript.strip():
        safe_transcript = None
        stt_status = "TRANSCRIPTION_FAILED"
        msg = "No speech detected in the recording. Please speak clearly into your microphone and try again, or type your complaint below."
    elif parsed is not None:
        stt_sec = inspect_untrusted_input(parsed.transcript, source_channel="VOICE_STT")
        if stt_sec.outcome == "BLOCKED":
            safe_transcript = ""
            stt_status = "BLOCKED"
            msg = "Audio transcript contained only disallowed instructions and could not be processed as a civic complaint."
        elif stt_sec.outcome != "SAFE":
            safe_transcript = stt_sec.sanitized_text
            stt_status = "TRANSCRIBED"
            msg = f"Transcribed {len(audio_bytes)} bytes ({base_mime}) via {meta.provider}; unauthorized instructions neutralized."
        else:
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
        transcript=safe_transcript,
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


@api_router.post(
    "/ai/agents/tts",
    response_model=TextToSpeechResponse,
    status_code=status.HTTP_200_OK,
    tags=["Agentic AI"],
)
async def synthesize_citizen_tts(request: TextToSpeechRequest):
    """Neural Text-to-Speech endpoint for English, Hindi, and Marathi assistant questions."""
    trace_id = f"trace-{uuid.uuid4().hex[:12]}"
    audio_bytes, mime_type, provider, voice, latency_ms, err = await synthesize_speech_audio(
        request.text, request.language
    )
    if not audio_bytes or err:
        return TextToSpeechResponse(
            traceId=trace_id,
            status="TTS_FAILED",
            audioBase64=None,
            mimeType=None,
            byteLength=0,
            provider=provider,
            voice=voice,
            latencyMs=latency_ms,
            error=err or "TTS failed to produce audio.",
        )
    return TextToSpeechResponse(
        traceId=trace_id,
        status="SYNTHESIZED",
        audioBase64=base64.b64encode(audio_bytes).decode("ascii"),
        mimeType=mime_type,
        byteLength=len(audio_bytes),
        provider=provider,
        voice=voice,
        latencyMs=latency_ms,
        error=None,
    )


@api_router.post(
    "/ai/agents/voice-conversation/turn",
    response_model=VoiceConversationTurnResponse,
    status_code=status.HTTP_200_OK,
    tags=["Agentic AI"],
)
async def voice_conversation_turn(request: VoiceConversationTurnRequest):
    """Two-way conversational AI voice assistant turn with real neural TTS response."""
    return await process_voice_conversation_turn(request)


@api_router.post("/agents/hotspot-root-cause")
async def hotspot_root_cause(payload: dict):
    from app.agents.hotspot_analyzer import analyze_hotspot_root_cause
    return analyze_hotspot_root_cause(payload)
