import asyncio
import base64
import json
import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from app.api.router import citizen_intake_orchestration, transcribe_citizen_audio
from app.data.dataset_loader import DATASET_REGISTRY
from app.llm.provider import LLM_CLIENT, LlmStructuredIntake
from app.observability.tracer import get_sanitized_traces
from app.schemas.agentic import AudioTranscriptionRequest, CitizenIntakeRequest


SAMPLE_AUDIO_B64 = base64.b64encode(b"RIFF\x00\x00\x00\x00WAVEfmt-sample-audio").decode("ascii")


class VoiceToAgenticTests(unittest.TestCase):
    def setUp(self) -> None:
        self._orig_gemini = os.environ.pop("GEMINI_API_KEY", None)
        self._orig_openai = os.environ.pop("OPENAI_API_KEY", None)
        DATASET_REGISTRY.reload()

    def tearDown(self) -> None:
        if self._orig_gemini is not None:
            os.environ["GEMINI_API_KEY"] = self._orig_gemini
        else:
            os.environ.pop("GEMINI_API_KEY", None)
        if self._orig_openai is not None:
            os.environ["OPENAI_API_KEY"] = self._orig_openai
        else:
            os.environ.pop("OPENAI_API_KEY", None)

    def test_01_marathi_transcription_success(self):
        os.environ["GEMINI_API_KEY"] = "test-gemini-key"
        mr_text = "आमच्या गावात पिण्याच्या पाण्याची पाईपलाईन फुटली आहे."
        with patch.object(
            LLM_CLIENT,
            "_dispatch_audio_http",
            return_value=(json.dumps({"transcript": mr_text, "detectedLanguage": "mr"}), {"promptTokens": 40, "completionTokens": 18}),
        ):
            res = asyncio.run(
                transcribe_citizen_audio(
                    AudioTranscriptionRequest(audioBase64=SAMPLE_AUDIO_B64, mimeType="audio/webm;codecs=opus", preferredLanguage="mr")
                )
            )
        self.assertEqual(res.status, "TRANSCRIBED")
        self.assertEqual(res.detectedLanguage, "mr")
        self.assertEqual(res.transcript, mr_text)
        self.assertTrue(res.audioReferenceId.startswith("AUD-"))
        self.assertFalse(res.usedFallback)

    def test_02_hindi_transcription_success(self):
        os.environ["OPENAI_API_KEY"] = "sk-test-openai"
        hi_text = "हमारे गांव की मुख्य सड़क पर बड़े गड्ढे हो गए हैं।"
        with patch.object(
            LLM_CLIENT,
            "_dispatch_audio_http",
            return_value=(json.dumps({"transcript": hi_text, "detectedLanguage": "hi"}), {}),
        ):
            res = asyncio.run(
                transcribe_citizen_audio(
                    AudioTranscriptionRequest(audioBase64=SAMPLE_AUDIO_B64, mimeType="audio/wav", preferredLanguage="hi")
                )
            )
        self.assertEqual(res.status, "TRANSCRIBED")
        self.assertEqual(res.detectedLanguage, "hi")
        self.assertEqual(res.transcript, hi_text)

    def test_03_english_transcription_success(self):
        os.environ["GEMINI_API_KEY"] = "test-gemini-key"
        en_text = "Streetlight near Bhokar Town bus stop is not working for five nights."
        with patch.object(
            LLM_CLIENT,
            "_dispatch_audio_http",
            return_value=(json.dumps({"transcript": en_text, "detectedLanguage": "en"}), {}),
        ):
            res = asyncio.run(
                transcribe_citizen_audio(
                    AudioTranscriptionRequest(audioBase64=SAMPLE_AUDIO_B64, mimeType="audio/mp3", preferredLanguage="en")
                )
            )
        self.assertEqual(res.status, "TRANSCRIBED")
        self.assertEqual(res.detectedLanguage, "en")
        self.assertEqual(res.transcript, en_text)

    def test_04_audio_upload_validation_invalid_base64_and_oversized(self):
        with self.assertRaises(HTTPException) as ctx1:
            asyncio.run(
                transcribe_citizen_audio(AudioTranscriptionRequest(audioBase64="!!!not-valid-base64!!!", mimeType="audio/webm"))
            )
        self.assertEqual(ctx1.exception.status_code, 400)

        oversized = base64.b64encode(b"x" * (10 * 1024 * 1024 + 10)).decode("ascii")
        with self.assertRaises(HTTPException) as ctx2:
            asyncio.run(
                transcribe_citizen_audio(AudioTranscriptionRequest(audioBase64=oversized, mimeType="audio/webm"))
            )
        self.assertEqual(ctx2.exception.status_code, 413)

    def test_05_unsupported_audio_format_rejected(self):
        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(
                transcribe_citizen_audio(AudioTranscriptionRequest(audioBase64=SAMPLE_AUDIO_B64, mimeType="video/mp4"))
            )
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("Unsupported audio format", ctx.exception.detail)

    def test_06_empty_audio_rejected(self):
        from pydantic import ValidationError

        empty_b64 = base64.b64encode(b"").decode("ascii")
        with self.assertRaises(ValidationError):
            AudioTranscriptionRequest(audioBase64=empty_b64, mimeType="audio/webm")

        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(
                transcribe_citizen_audio(
                    AudioTranscriptionRequest(audioBase64="data:audio/webm;base64,", mimeType="audio/webm")
                )
            )
        self.assertEqual(ctx.exception.status_code, 400)
        self.assertIn("empty", ctx.exception.detail.lower())

    def test_07_transcription_provider_timeout_fallback(self):
        os.environ["GEMINI_API_KEY"] = "test-gemini-timeout"
        with patch.object(LLM_CLIENT, "_dispatch_audio_http", side_effect=TimeoutError("STT request timed out")):
            res = asyncio.run(
                transcribe_citizen_audio(AudioTranscriptionRequest(audioBase64=SAMPLE_AUDIO_B64, mimeType="audio/webm"))
            )
        self.assertEqual(res.status, "TRANSCRIPTION_FAILED")
        self.assertIsNone(res.transcript)
        self.assertTrue(res.usedFallback)
        self.assertTrue(res.audioReferenceId.startswith("AUD-"))

    def test_08_provider_unavailable_fallback_when_no_keys(self):
        res = asyncio.run(
            transcribe_citizen_audio(
                AudioTranscriptionRequest(audioBase64=SAMPLE_AUDIO_B64, mimeType="audio/webm", preferredLanguage="mr")
            )
        )
        self.assertEqual(res.status, "PROVIDER_UNAVAILABLE")
        self.assertIsNone(res.transcript)
        self.assertTrue(res.usedFallback)
        self.assertIn("not configured", res.message)

    def test_09_to_10_transcript_reaches_llm_intake_and_preserves_language(self):
        os.environ["GEMINI_API_KEY"] = "test-gemini-key"
        mr_text = "आमच्या गावात पिण्याच्या पाण्याची टंचाई आहे आणि हातपंप बंद आहे."
        with patch.object(
            LLM_CLIENT,
            "_dispatch_audio_http",
            return_value=(json.dumps({"transcript": mr_text, "detectedLanguage": "mr"}), {}),
        ):
            stt = asyncio.run(
                transcribe_citizen_audio(
                    AudioTranscriptionRequest(audioBase64=SAMPLE_AUDIO_B64, mimeType="audio/webm", preferredLanguage="mr")
                )
            )
        os.environ.pop("GEMINI_API_KEY", None)
        intake = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text=stt.transcript, preferredLanguage=stt.detectedLanguage, district="Nanded")
            )
        )
        self.assertEqual(intake.draft.detectedLanguage, "mr")
        self.assertEqual(intake.draft.description, mr_text)
        self.assertTrue(intake.draft.requiresConfirmation)

    def test_11_hallucinated_category_rejected_after_voice_transcription(self):
        os.environ["OPENAI_API_KEY"] = "sk-test"
        hallucinated = LlmStructuredIntake(
            detectedLanguage="en",
            workflowType="JAN_AAVASHYAKTA",
            title="Pipeline leakage in Ardhapur",
            category="ORBITAL_WATER_CANON",
            subcategory="Unknown",
            cleanedDescription="Water pipeline leaking near Ardhapur Town",
            locationText="Nanded",
            urgency="HIGH",
            severityIndicators=[],
            followUpQuestions=[],
            confidence=0.92,
        )
        with patch.object(LLM_CLIENT, "invoke_structured", return_value=(hallucinated, type("M", (), {
            "provider": "openai", "model": "gpt-4o-mini", "prompt_version": "v2", "latency_ms": 5.0,
            "schema_validated": True, "retries": 0, "token_usage": {}, "error": None, "used_fallback": False
        })())):
            intake = asyncio.run(
                citizen_intake_orchestration(
                    CitizenIntakeRequest(text="Water pipeline leaking near Ardhapur Town", preferredLanguage="en", district="Nanded")
                )
            )
        self.assertNotEqual(intake.classification.category, "ORBITAL_WATER_CANON")
        self.assertEqual(intake.classification.category, "DRINKING_WATER")
        self.assertFalse(intake.llmMetadata["intake"]["schemaValidated"])

    def test_12_followup_questions_generated_for_incomplete_voice_complaint(self):
        intake = asyncio.run(
            citizen_intake_orchestration(CitizenIntakeRequest(text="Problem here", preferredLanguage="en"))
        )
        self.assertGreaterEqual(len(intake.followUpQuestions), 2)
        self.assertTrue(intake.draft.requiresConfirmation)

    def test_13_citizen_confirmation_always_required(self):
        intake = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text="Road potholes near Bhokar Town need urgent repair", district="Nanded")
            )
        )
        self.assertTrue(intake.draft.requiresConfirmation)

    def test_14_sensitive_case_policy_enforced_from_voice_transcript(self):
        intake = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="Confidential bribe and harassment complaint near Kandhar Town",
                    preferredLanguage="en",
                    district="Nanded",
                )
            )
        )
        self.assertTrue(intake.policyEvaluation.sensitiveCase)
        self.assertFalse(intake.policyEvaluation.autoClosePermitted)
        self.assertFalse(intake.policyEvaluation.autoRejectPermitted)
        self.assertEqual(intake.policyEvaluation.outcome, "MANDATORY_HUMAN_REVIEW")

    def test_15_full_agentic_orchestration_rag_duplicates_and_traceability(self):
        intake = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="Water is leaking continuously from a pipeline near Ardhapur Town.",
                    preferredLanguage="en",
                    district="Ardhapur",
                )
            )
        )
        self.assertGreaterEqual(len(intake.similarCases), 1)
        self.assertTrue(intake.duplicateAnalysis.retainsIndividualRecords)
        self.assertIsNotNone(intake.officerSummary)
        self.assertIsNotNone(intake.ragCaseExplanation)
        self.assertIsNotNone(intake.policyExplanation)
        traces = get_sanitized_traces(limit=20)
        self.assertTrue(any(t["traceId"] == intake.traceId for t in traces))


if __name__ == "__main__":
    unittest.main()
