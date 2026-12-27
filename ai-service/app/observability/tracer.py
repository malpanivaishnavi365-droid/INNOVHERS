import os
import re
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from typing import Any, Deque, Dict, List, Optional

_PHONE_RE = re.compile(r"\b(?:\+?\d[\d\s\-]{7,}\d)\b")
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_KEY_RE = re.compile(r"(?:AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{16,})")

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
    cleaned = _PHONE_RE.sub("[REDACTED_PHONE]", text)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    cleaned = _KEY_RE.sub("[REDACTED_KEY]", cleaned)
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
        "langfuseConfigured": bool(os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY")),
    }
    _SANITIZED_TRACES.appendleft(span)
    return span


def get_sanitized_traces(limit: int = 50) -> List[Dict[str, Any]]:
    safe_limit = max(1, min(limit, 200))
    return list(_SANITIZED_TRACES)[:safe_limit]


class SpanTimer:
    def __init__(self) -> None:
        self.start = time.perf_counter()

    def elapsed_ms(self) -> float:
        return (time.perf_counter() - self.start) * 1000.0
