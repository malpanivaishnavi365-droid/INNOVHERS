import base64
import json
import os
import time
import urllib.error
import urllib.request
import uuid
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Type
from pydantic import BaseModel, Field, ValidationError


class LlmStructuredIntake(BaseModel):
    detectedLanguage: str = Field(..., pattern="^(mr|hi|en)$")
    workflowType: str = Field(..., pattern="^(JAN_AAVASHYAKTA|GROUND_OBSERVATION|EXISTING_PROJECT_COMPLAINT)$")
    title: str = Field(..., min_length=3, max_length=140)
    category: str = Field(..., min_length=2, max_length=60)
    subcategory: str = Field(..., min_length=2, max_length=120)
    cleanedDescription: str = Field(..., min_length=3, max_length=4000)
    locationText: Optional[str] = None
    urgency: str = Field(..., pattern="^(LOW|MEDIUM|HIGH)$")
    severityIndicators: List[str] = Field(default_factory=list)
    followUpQuestions: List[str] = Field(default_factory=list)
    confidence: float = Field(..., ge=0.0, le=1.0)
    recommendedAction: Optional[str] = None


class LlmExplanationOutput(BaseModel):
    officerSummary: str = Field(..., min_length=5, max_length=600)
    ragCaseExplanation: str = Field(..., min_length=5, max_length=600)
    policyExplanation: str = Field(..., min_length=5, max_length=600)
    citizenNotification: str = Field(..., min_length=5, max_length=400)


class LlmAudioTranscriptionOutput(BaseModel):
    transcript: str = Field(default="", max_length=4000)
    detectedLanguage: str = Field(..., pattern="^(mr|hi|en)$")


SUPPORTED_AUDIO_MIME_TYPES = {
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/mpeg",
    "audio/mp3",
    "audio/ogg",
    "audio/mp4",
    "audio/x-m4a",
    "audio/aac",
    "audio/flac",
}
MAX_AUDIO_BYTES = 10 * 1024 * 1024


@dataclass
class LlmCallMeta:
    provider: str
    model: str
    prompt_version: str
    latency_ms: float
    schema_validated: bool
    retries: int = 0
    token_usage: Dict[str, int] = field(default_factory=dict)
    error: Optional[str] = None
    used_fallback: bool = False


class LlmProviderClient:
    """
    Configurable LLM Provider Abstraction supporting:
    - Google Gemini (GEMINI_API_KEY, GEMINI_MODEL)
    - OpenAI / OpenAI-compatible (OPENAI_API_KEY, OPENAI_BASE_URL, OPENAI_MODEL)
    - Safe deterministic fallback when credentials are absent or provider fails.
    """

    PROMPT_VERSION = "nirikshan-agentic-v2.0"

    def __init__(self, timeout_seconds: float = 6.0, max_retries: int = 1) -> None:
        self.timeout_seconds = timeout_seconds
        self.max_retries = max_retries

    def active_config(self) -> Dict[str, str]:
        gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
        openai_key = os.getenv("OPENAI_API_KEY", "").strip()
        preferred = os.getenv("LLM_PROVIDER", "").strip().lower()

        if preferred == "openai" and openai_key:
            return {"provider": "openai", "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"), "api_key": openai_key}
        if gemini_key:
            return {"provider": "gemini", "model": os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest"), "api_key": gemini_key}
        if openai_key:
            return {"provider": "openai", "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"), "api_key": openai_key}
        return {"provider": "deterministic-fallback", "model": "nirikshan-rule-fallback-v2", "api_key": ""}

    def invoke_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[BaseModel],
    ) -> tuple[Optional[BaseModel], LlmCallMeta]:
        cfg = self.active_config()
        start = time.perf_counter()

        if not cfg["api_key"]:
            return None, LlmCallMeta(
                provider="deterministic-fallback",
                model=cfg["model"],
                prompt_version=self.PROMPT_VERSION,
                latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
                schema_validated=False,
                used_fallback=True,
                error="No LLM API key configured in environment; using deterministic fallback.",
            )

        last_error: Optional[str] = None
        retries = 0
        for attempt in range(self.max_retries + 1):
            try:
                raw_text, usage = self._dispatch_http(cfg, system_prompt, user_prompt)
                cleaned = _extract_json_block(raw_text)
                parsed = schema_cls.model_validate_json(cleaned)
                return parsed, LlmCallMeta(
                    provider=cfg["provider"],
                    model=cfg["model"],
                    prompt_version=self.PROMPT_VERSION,
                    latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
                    schema_validated=True,
                    retries=retries,
                    token_usage=usage,
                    used_fallback=False,
                )
            except (urllib.error.URLError, TimeoutError, ValidationError, ValueError, KeyError, json.JSONDecodeError) as exc:
                last_error = str(exc)[:180]
                if attempt < self.max_retries:
                    retries += 1
                    time.sleep(0.25 * (attempt + 1))

        return None, LlmCallMeta(
            provider=cfg["provider"],
            model=cfg["model"],
            prompt_version=self.PROMPT_VERSION,
            latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
            schema_validated=False,
            retries=retries,
            used_fallback=True,
            error=last_error or "LLM invocation failed",
        )

    def _dispatch_http(self, cfg: Dict[str, str], system_prompt: str, user_prompt: str) -> tuple[str, Dict[str, int]]:
        if cfg["provider"] == "gemini":
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/{cfg['model']}"
                f":generateContent?key={cfg['api_key']}"
            )
            payload = {
                "contents": [{"parts": [{"text": f"{system_prompt}\n\n{user_prompt}"}]}],
                "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"},
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
                body = json.loads(resp.read().decode("utf-8"))
            text = body["candidates"][0]["content"]["parts"][0]["text"]
            meta = body.get("usageMetadata", {})
            usage = {
                "promptTokens": int(meta.get("promptTokenCount", 0)),
                "completionTokens": int(meta.get("candidatesTokenCount", 0)),
            }
            return text, usage

        # OpenAI-compatible chat completions
        base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
        url = f"{base_url}/chat/completions"
        payload = {
            "model": cfg["model"],
            "temperature": 0.1,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {cfg['api_key']}",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        text = body["choices"][0]["message"]["content"]
        raw_usage = body.get("usage", {})
        usage = {
            "promptTokens": int(raw_usage.get("prompt_tokens", 0)),
            "completionTokens": int(raw_usage.get("completion_tokens", 0)),
        }
        return text, usage

    def transcribe_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        preferred_language: Optional[str] = None,
    ) -> tuple[Optional[LlmAudioTranscriptionOutput], LlmCallMeta]:
        cfg = self.active_config()
        start = time.perf_counter()

        if not cfg["api_key"]:
            return None, LlmCallMeta(
                provider="deterministic-fallback",
                model=cfg["model"],
                prompt_version=self.PROMPT_VERSION,
                latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
                schema_validated=False,
                used_fallback=True,
                error="No speech-to-text API key configured in environment (GEMINI_API_KEY or OPENAI_API_KEY).",
            )

        last_error: Optional[str] = None
        retries = 0
        for attempt in range(self.max_retries + 1):
            try:
                raw_text, usage = self._dispatch_audio_http(cfg, audio_bytes, mime_type, preferred_language)
                cleaned = _extract_json_block(raw_text)
                parsed = LlmAudioTranscriptionOutput.model_validate_json(cleaned)
                return parsed, LlmCallMeta(
                    provider=cfg["provider"],
                    model=cfg["model"],
                    prompt_version=self.PROMPT_VERSION,
                    latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
                    schema_validated=True,
                    retries=retries,
                    token_usage=usage,
                    used_fallback=False,
                )
            except (urllib.error.URLError, TimeoutError, ValidationError, ValueError, KeyError, json.JSONDecodeError) as exc:
                last_error = str(exc)[:180]
                if attempt < self.max_retries:
                    retries += 1
                    time.sleep(0.25 * (attempt + 1))

        return None, LlmCallMeta(
            provider=cfg["provider"],
            model=cfg["model"],
            prompt_version=self.PROMPT_VERSION,
            latency_ms=round((time.perf_counter() - start) * 1000.0, 2),
            schema_validated=False,
            retries=retries,
            used_fallback=True,
            error=last_error or "Audio transcription failed",
        )

    def _dispatch_audio_http(
        self,
        cfg: Dict[str, str],
        audio_bytes: bytes,
        mime_type: str,
        preferred_language: Optional[str] = None,
    ) -> tuple[str, Dict[str, int]]:
        if cfg["provider"] == "gemini":
            stt_model = os.getenv("GEMINI_STT_MODEL", cfg["model"])
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/{stt_model}"
                f":generateContent?key={cfg['api_key']}"
            )
            prompt = (
                "Transcribe the citizen's spoken civic complaint verbatim in its original spoken language "
                "(Marathi 'mr', Hindi 'hi', or English 'en'). Do not translate across languages. "
                "CRITICAL SCRIPT RULE: "
                "If the speech is Marathi ('mr'), write the transcript strictly in Marathi Devanagari script "
                "(e.g. 'संभाजीनगरमध्ये पाण्याची कमतरता आहे'), NEVER in Roman/Latin transliteration. "
                "If the speech is Hindi ('hi'), write the transcript strictly in Hindi Devanagari script "
                "(e.g. 'हमारे गांव में पानी की समस्या है'), NEVER in Roman/Hinglish transliteration. "
                "If the speech is English ('en'), write the transcript in standard English. "
                "If no human speech is audible, or audio is silent/noise/unintelligible, DO NOT invent or guess a complaint — "
                f'return {{"transcript": "", "detectedLanguage": "{preferred_language or "en"}"}}. '
                f"Language hint from UI selector: {preferred_language or 'auto'}. "
                'Return strictly JSON: {"transcript": "...", "detectedLanguage": "mr|hi|en"}.'
            )
            b64 = base64.b64encode(audio_bytes).decode("ascii")
            payload = {
                "contents": [
                    {
                        "parts": [
                            {"text": prompt},
                            {"inlineData": {"mimeType": mime_type, "data": b64}},
                        ]
                    }
                ],
                "generationConfig": {"temperature": 0.0, "responseMimeType": "application/json"},
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=max(self.timeout_seconds, 12.0)) as resp:
                body = json.loads(resp.read().decode("utf-8"))
            text = body["candidates"][0]["content"]["parts"][0]["text"]
            meta = body.get("usageMetadata", {})
            usage = {
                "promptTokens": int(meta.get("promptTokenCount", 0)),
                "completionTokens": int(meta.get("candidatesTokenCount", 0)),
            }
            return text, usage

        # OpenAI-compatible audio transcription (/v1/audio/transcriptions)
        base_url = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
        stt_model = os.getenv("OPENAI_STT_MODEL", "whisper-1")
        url = f"{base_url}/audio/transcriptions"
        boundary = f"----NirikshanBoundary{uuid.uuid4().hex}"
        ext = mime_type.split("/")[-1].replace("x-", "")
        parts: List[bytes] = [
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n{stt_model}\r\n".encode("utf-8"),
        ]
        if preferred_language:
            parts.append(
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"language\"\r\n\r\n{preferred_language}\r\n".encode("utf-8")
            )
        parts.append(
            (
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"voice.{ext}\"\r\n"
                f"Content-Type: {mime_type}\r\n\r\n"
            ).encode("utf-8")
            + audio_bytes
            + f"\r\n--{boundary}--\r\n".encode("utf-8")
        )
        body_bytes = b"".join(parts)
        req = urllib.request.Request(
            url,
            data=body_bytes,
            headers={
                "Content-Type": f"multipart/form-data; boundary={boundary}",
                "Authorization": f"Bearer {cfg['api_key']}",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=max(self.timeout_seconds, 12.0)) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        transcript = (body.get("text") or "").strip()
        lang = preferred_language if preferred_language in {"mr", "hi", "en"} else "en"
        return json.dumps({"transcript": transcript, "detectedLanguage": lang}), {}


def _extract_json_block(raw: str) -> str:
    txt = (raw or "").strip()
    if txt.startswith("```"):
        lines = [ln for ln in txt.splitlines() if not ln.strip().startswith("```")]
        txt = "\n".join(lines).strip()
    start = txt.find("{")
    end = txt.rfind("}")
    if start != -1 and end != -1 and end >= start:
        return txt[start : end + 1]
    return txt


LLM_CLIENT = LlmProviderClient()
