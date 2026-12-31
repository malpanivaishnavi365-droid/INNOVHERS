import base64
import json
import os
import re
import threading
import time
import urllib.request
import uuid
from collections import deque
from datetime import datetime, timezone
from typing import Any, Deque, Dict, List, Optional

_PHONE_RE = re.compile(r"\b(?:\+?\d[\d\s\-]{7,}\d)\b")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_AADHAAR_RE = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")
_PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_BEARER_RE = re.compile(r"\bBearer\s+[A-Za-z0-9._\-]{10,}", re.IGNORECASE)
_SECRET_RE = re.compile(
    r"\b(?:otp\s*(?:is|:)?\s*\d{4,8}|password\s*(?:is|:)\s*\S+|atm\s*pin\s*(?:is|:)?\s*\d{4,6}|cvv\s*(?:is|:)?\s*\d{3,4})\b",
    re.IGNORECASE,
)
_KEY_RE = re.compile(r"(?:AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z\-_]{16,})")

# Bounded in-memory sanitized trace ring buffer for read-only observability
_SANITIZED_TRACES: Deque[Dict[str, Any]] = deque(maxlen=200)
_VALIDATION_OUTCOMES = {
    "VALID", "INVALID_SPAM", "INVALID_TEST", "INVALID_GIBBERISH",
    "INSUFFICIENT_INFORMATION", "NEEDS_HUMAN_REVIEW",
}
_SPAM_PATTERN_IDS = {"URL_OR_DOMAIN", "PROMOTIONAL_PHRASE", "REPEATED_CHARACTER_RUN"}


def sanitize_text(text: Optional[str]) -> Optional[str]:
    if not text:
        return text
    cleaned = _BEARER_RE.sub("Bearer [REDACTED_TOKEN]", text)
    cleaned = _JWT_RE.sub("[REDACTED_TOKEN]", cleaned)
    cleaned = _KEY_RE.sub("[REDACTED_KEY]", cleaned)
    cleaned = _SECRET_RE.sub("[REDACTED_SECRET]", cleaned)
    cleaned = _AADHAAR_RE.sub("[REDACTED_ID]", cleaned)
    cleaned = _PAN_RE.sub("[REDACTED_PAN]", cleaned)
    cleaned = _PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    return cleaned[:240]


def _sanitize_validation_diagnostic(diagnostic: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not isinstance(diagnostic, dict):
        return None
    outcome = diagnostic.get("validationOutcome")
    language = diagnostic.get("resolvedLanguage")
    category_id = diagnostic.get("resolvedCategoryId")
    pattern_id = diagnostic.get("spamPatternId")
    safe_category_id = category_id if isinstance(category_id, str) and re.fullmatch(r"C\d{3}", category_id) else None
    return {
        "validationOutcome": outcome if outcome in _VALIDATION_OUTCOMES else "UNKNOWN",
        "spamPatternId": pattern_id if pattern_id in _SPAM_PATTERN_IDS else None,
        "resolvedLanguage": language if language in {"en", "hi", "mr"} else "unknown",
        "resolvedCategoryId": safe_category_id,
        "categoryMasterResolved": diagnostic.get("categoryMasterResolved") is True and safe_category_id is not None,
    }


def record_agent_span(
    trace_id: str,
    agent_name: str,
    duration_ms: float,
    status: str,
    confidence: Optional[float] = None,
    policy_reason: Optional[str] = None,
    retrieved_refs: Optional[List[str]] = None,
    output_summary: Optional[str] = None,
    provider: Optional[str] = None,
    model: Optional[str] = None,
    prompt_version: Optional[str] = None,
    token_usage: Optional[Dict[str, int]] = None,
    schema_validated: Optional[bool] = None,
    tool_calls: Optional[List[str]] = None,
    policy_outcome: Optional[str] = None,
    retries: int = 0,
    error: Optional[str] = None,
    validation_diagnostic: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    langfuse_configured = bool(os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY"))
    langsmith_configured = bool(os.getenv("LANGSMITH_API_KEY") or os.getenv("LANGCHAIN_API_KEY"))

    span = {
        "spanId": str(uuid.uuid4()),
        "traceId": trace_id,
        "agentName": agent_name,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "durationMs": round(duration_ms, 2),
        "status": status,
        "provider": provider or "deterministic",
        "model": model or "nirikshan-agent-v2",
        "promptVersion": prompt_version,
        "tokenUsage": token_usage or {},
        "schemaValidated": schema_validated,
        "confidence": round(confidence, 3) if confidence is not None else None,
        "policyOutcome": policy_outcome,
        "policyReason": sanitize_text(policy_reason),
        "retrievedRefs": retrieved_refs or [],
        "toolCalls": tool_calls or [],
        "retries": retries,
        "error": sanitize_text(error),
        "outputSummary": sanitize_text(output_summary),
        "validationDiagnostic": _sanitize_validation_diagnostic(validation_diagnostic),
        "langfuseConfigured": langfuse_configured,
        "langsmithConfigured": langsmith_configured,
        "publicTraceUrl": None,
    }
    _SANITIZED_TRACES.appendleft(span)
    if langfuse_configured or langsmith_configured:
        threading.Thread(target=_emit_external_span, args=(dict(span),), daemon=True).start()
    return span


_LAST_EXTERNAL_DELIVERY: Dict[str, Any] = {
    "langfuseConnected": False,
    "langsmithConnected": False,
    "lastError": None,
}


def _emit_external_span(span: Dict[str, Any]) -> None:
    lf_pub = os.getenv("LANGFUSE_PUBLIC_KEY", "").strip()
    lf_sec = os.getenv("LANGFUSE_SECRET_KEY", "").strip()
    if lf_pub and lf_sec:
        host = os.getenv("LANGFUSE_HOST", "https://cloud.langfuse.com").rstrip("/")
        auth = base64.b64encode(f"{lf_pub}:{lf_sec}".encode("utf-8")).decode("ascii")
        body = json.dumps({
            "batch": [{
                "id": span["spanId"],
                "type": "span-create",
                "timestamp": span["timestamp"],
                "body": {
                    "id": span["spanId"],
                    "traceId": span["traceId"],
                    "name": span["agentName"],
                    "metadata": {
                        "status": span["status"],
                        "provider": span["provider"],
                        "model": span["model"],
                        "policyOutcome": span["policyOutcome"],
                    },
                    "output": span["outputSummary"],
                },
            }]
        }).encode("utf-8")
        try:
            req = urllib.request.Request(
                f"{host}/api/public/ingestion",
                data=body,
                headers={"Authorization": f"Basic {auth}", "Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3.0) as resp:
                if 200 <= resp.status < 300:
                    _LAST_EXTERNAL_DELIVERY["langfuseConnected"] = True
                    _LAST_EXTERNAL_DELIVERY["lastError"] = None
        except Exception as exc:
            _LAST_EXTERNAL_DELIVERY["langfuseConnected"] = False
            _LAST_EXTERNAL_DELIVERY["lastError"] = sanitize_text(str(exc))

    ls_key = (os.getenv("LANGSMITH_API_KEY") or os.getenv("LANGCHAIN_API_KEY") or "").strip()
    if ls_key:
        endpoint = os.getenv("LANGSMITH_ENDPOINT", "https://api.smith.langchain.com").rstrip("/")
        body = json.dumps({
            "id": span["spanId"],
            "trace_id": span["traceId"],
            "name": span["agentName"],
            "run_type": "chain",
            "start_time": span["timestamp"],
            "outputs": {"summary": span["outputSummary"], "status": span["status"]},
        }).encode("utf-8")
        try:
            req = urllib.request.Request(
                f"{endpoint}/runs",
                data=body,
                headers={"x-api-key": ls_key, "Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3.0) as resp:
                if 200 <= resp.status < 300:
                    _LAST_EXTERNAL_DELIVERY["langsmithConnected"] = True
                    _LAST_EXTERNAL_DELIVERY["lastError"] = None
        except Exception as exc:
            _LAST_EXTERNAL_DELIVERY["langsmithConnected"] = False
            _LAST_EXTERNAL_DELIVERY["lastError"] = sanitize_text(str(exc))


def get_observability_status() -> Dict[str, Any]:
    lf_cfg = bool(os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY"))
    ls_cfg = bool(os.getenv("LANGSMITH_API_KEY") or os.getenv("LANGCHAIN_API_KEY"))
    connected = bool(
        (lf_cfg and _LAST_EXTERNAL_DELIVERY.get("langfuseConnected"))
        or (ls_cfg and _LAST_EXTERNAL_DELIVERY.get("langsmithConnected"))
    )
    return {
        "localSanitizedTracingActive": True,
        "langfuseConfigured": lf_cfg,
        "langsmithConfigured": ls_cfg,
        "liveExternalObservabilityConnected": connected,
        "publicTraceUrl": None if not connected else os.getenv("LANGFUSE_PUBLIC_TRACE_BASE_URL"),
        "statusMessage": (
            "External observability connected."
            if connected
            else "Local sanitized tracing active; external Langfuse/LangSmith credentials are not configured."
        ),
    }


def get_sanitized_traces(limit: int = 50) -> List[Dict[str, Any]]:
    safe_limit = max(1, min(limit, 200))
    return list(_SANITIZED_TRACES)[:safe_limit]


def get_sanitized_traces_by_id(trace_id: str) -> List[Dict[str, Any]]:
    return [t for t in _SANITIZED_TRACES if t.get("traceId") == trace_id]


class SpanTimer:
    def __init__(self) -> None:
        self.start = time.perf_counter()

    def elapsed_ms(self) -> float:
        return (time.perf_counter() - self.start) * 1000.0
