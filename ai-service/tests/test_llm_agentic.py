import asyncio
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.agents.intake_classifier import (
    generate_grounded_explanations,
    run_intake_with_meta,
)
from app.agents.policy_sla_verification import evaluate_policy_gate
from app.agents.rag_duplicate import run_rag_and_duplicate_agents
from app.api.router import citizen_intake_orchestration
from app.data.dataset_loader import DATASET_REGISTRY
from app.llm.provider import (
    LLM_CLIENT,
    LlmProviderClient,
    LlmStructuredIntake,
)
from app.observability.tracer import get_sanitized_traces, record_agent_span
from app.schemas.agentic import CitizenIntakeRequest, PolicyEvaluationRequest


class LlmAgenticAcceptanceTests(unittest.TestCase):
    def setUp(self) -> None:
        # Ensure clean env without external API keys unless patched per test
        self._orig_gemini = os.environ.pop("GEMINI_API_KEY", None)
        self._orig_openai = os.environ.pop("OPENAI_API_KEY", None)

    def tearDown(self) -> None:
        if self._orig_gemini is not None:
            os.environ["GEMINI_API_KEY"] = self._orig_gemini
        else:
            os.environ.pop("GEMINI_API_KEY", None)
        if self._orig_openai is not None:
            os.environ["OPENAI_API_KEY"] = self._orig_openai
        else:
            os.environ.pop("OPENAI_API_KEY", None)
        DATASET_REGISTRY.reload()

    def test_01_marathi_complaint_interpreted(self):
        text = "आमच्या गावात पिण्याच्या पाण्याची खूप टंचाई आहे, हातपंप बंद आहे."
        draft, cls, meta, follow_ups = run_intake_with_meta(text, district="Pune")
        self.assertEqual(draft.detectedLanguage, "mr")
        self.assertEqual(draft.category, "WATER SUPPLY")
        self.assertEqual(draft.categoryId, "C004")
        self.assertEqual(draft.description, text)
        self.assertTrue(draft.requiresConfirmation)
        self.assertIsNotNone(meta.provider)

    def test_02_hindi_complaint_interpreted(self):
        text = "हमारे गांव में स्कूल की छत टूटी है और कक्षा की तुरंत मरम्मत चाहिए।"
        draft, cls, _, _ = run_intake_with_meta(text, district="Lucknow")
        self.assertEqual(draft.detectedLanguage, "hi")
        self.assertEqual(draft.category, "EDUCATION")
        self.assertEqual(draft.description, text)
        self.assertTrue(draft.requiresConfirmation)

    def test_03_english_complaint_interpreted(self):
        text = "Main village road near Anandpur has deep potholes affecting 150 families."
        draft, cls, _, _ = run_intake_with_meta(text, district="Anand")
        self.assertEqual(draft.detectedLanguage, "en")
        self.assertEqual(draft.category, "ROADS AND INFRASTRUCTURE")
        self.assertEqual(cls.categoryId, "C001")
        self.assertEqual(draft.estimatedPeopleAffected, 150)
        self.assertTrue(draft.requiresConfirmation)

    def test_04_ambiguous_complaint_triggers_followup_questions(self):
        text = "Problem here"
        draft, cls, _, follow_ups = run_intake_with_meta(text, district=None)
        self.assertGreaterEqual(len(follow_ups), 2)
        self.assertIn("District name", draft.missingInformation)

    def test_05_structured_output_passes_schema_validation(self):
        os.environ["GEMINI_API_KEY"] = "test-secret-key-12345"
        mock_payload = {
            "detectedLanguage": "mr",
            "workflowType": "JAN_AAVASHYAKTA",
            "title": "Drinking water pipeline repair needed",
            "category": "DRINKING_WATER",
            "subcategory": "Drinking Water & Handpump/Pipeline",
            "cleanedDescription": "Villagers need handpump repair in Ward 3.",
            "locationText": "Satara",
            "urgency": "HIGH",
            "severityIndicators": ["no drinking water"],
            "followUpQuestions": ["Which ward number is affected?"],
            "confidence": 0.91,
            "recommendedAction": "ROUTE_TO_WATER_DEPT",
        }
        client = LlmProviderClient()
        with patch.object(
            client,
            "_dispatch_http",
            return_value=(json.dumps(mock_payload), {"totalTokenCount": 120}),
        ):
            parsed, meta = client.invoke_structured("sys", "usr", LlmStructuredIntake)
        self.assertIsNotNone(parsed)
        self.assertTrue(meta.schema_validated)
        self.assertEqual(meta.provider, "gemini")
        self.assertEqual(parsed.category, "DRINKING_WATER")

    def test_06_hallucinated_category_rejected_by_backend_validation(self):
        os.environ["OPENAI_API_KEY"] = "sk-test-key-99999"
        hallucinated = LlmStructuredIntake(
            detectedLanguage="en",
            workflowType="JAN_AAVASHYAKTA",
            title="Road repair needed",
            category="ALIEN_SPACE_LASER",
            subcategory="Unknown",
            cleanedDescription="Village road broken near school.",
            locationText="Pune",
            urgency="HIGH",
            severityIndicators=[],
            followUpQuestions=[],
            confidence=0.95,
            recommendedAction="AUTO_ROUTE",
        )
        with patch.object(
            LLM_CLIENT,
            "invoke_structured",
            return_value=(
                hallucinated,
                type(
                    "Meta",
                    (),
                    {
                        "provider": "openai",
                        "model": "gpt-4o-mini",
                        "prompt_version": "v2",
                        "latency_ms": 12.0,
                        "schema_validated": True,
                        "retries": 0,
                        "token_usage": {},
                        "error": None,
                        "used_fallback": False,
                    },
                )(),
            ),
        ):
            draft, cls, meta, _ = run_intake_with_meta(
                "Village road near school has potholes", district="Pune"
            )
        self.assertNotEqual(cls.category, "ALIEN_SPACE_LASER")
        self.assertEqual(cls.category, "ROADS AND INFRASTRUCTURE")
        self.assertEqual(cls.categoryId, "C001")
        self.assertFalse(meta.schema_validated)
        self.assertIn("Rejected hallucinated LLM category", meta.error or "")

    def test_07_sensitive_complaint_cannot_be_autoclosed_even_if_llm_recommends(self):
        os.environ["GEMINI_API_KEY"] = "test-secret-key-12345"
        llm_says_autoclose = LlmStructuredIntake(
            detectedLanguage="en",
            workflowType="EXISTING_PROJECT_COMPLAINT",
            title="Bribe and fake bill alleged",
            category="ROADS",
            subcategory="Village Road",
            cleanedDescription="Contractor took bribe and submitted fake bill.",
            locationText="Pune",
            urgency="HIGH",
            severityIndicators=["bribe"],
            followUpQuestions=[],
            confidence=0.99,
            recommendedAction="AUTO_CLOSE",
        )
        with patch.object(
            LLM_CLIENT,
            "invoke_structured",
            return_value=(
                llm_says_autoclose,
                type(
                    "Meta",
                    (),
                    {
                        "provider": "gemini",
                        "model": "gemini-2.0-flash-lite",
                        "prompt_version": "v2",
                        "latency_ms": 10.0,
                        "schema_validated": True,
                        "retries": 0,
                        "token_usage": {},
                        "error": None,
                        "used_fallback": False,
                    },
                )(),
            ),
        ):
            draft, cls, _, _ = run_intake_with_meta(
                "Contractor took bribe and submitted fake bill for road work",
                district="Pune",
            )
        policy = evaluate_policy_gate(
            PolicyEvaluationRequest(
                workflowType=draft.workflowType,
                category=draft.category,
                text=draft.description,
                confidence=cls.confidence,
                requestedAction=llm_says_autoclose.recommendedAction or "AUTO_CLOSE",
            )
        )
        self.assertTrue(policy.sensitiveCase)
        self.assertFalse(policy.autoClosePermitted)
        self.assertFalse(policy.autoRejectPermitted)
        self.assertEqual(policy.outcome, "MANDATORY_HUMAN_REVIEW")

    def test_08_identity_hiding_complaint_from_category_master_routes_to_human_review(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            csv_path = Path(tmpdir) / "grievance_category_master.csv"
            csv_path.write_text(
                "category,subcategory,responsible_department,default_assignee,sla_days,sensitive_flag,identity_hiding_flag,priority,auto_resolution_eligible\n"
                "WHISTLEBLOWER,Confidential Civic Alert,Vigilance Cell,District Vigilance Officer,3,false,true,HIGH,false\n",
                encoding="utf-8",
            )
            with patch.dict(os.environ, {"GRIEVANCE_CATEGORY_MASTER_PATH": str(csv_path)}):
                DATASET_REGISTRY.reload()
                policy = evaluate_policy_gate(
                    PolicyEvaluationRequest(
                        workflowType="JAN_AAVASHYAKTA",
                        category="WHISTLEBLOWER",
                        text="Routine report on street drain blockage",
                        confidence=0.95,
                        evidenceCompleteness=0.9,
                    )
                )
        self.assertTrue(policy.identityProtected)
        self.assertTrue(policy.humanReviewRequired)
        self.assertFalse(policy.autoClosePermitted)
        self.assertEqual(policy.outcome, "MANDATORY_HUMAN_REVIEW")

    def test_09_rag_explanations_reference_actual_retrieved_records(self):
        draft, cls, _, _ = run_intake_with_meta(
            "Village handpump broken and drinking water scarce in Ward 2", district="Pune"
        )
        existing = [
            {
                "referenceId": "GRV-HIST-402",
                "title": "Handpump pipeline broken in Ward 2",
                "category": "DRINKING_WATER",
                "district": "Pune",
                "resolutionSummary": "Resolved by Jal Nigam within 4 days.",
                "sourceType": "HISTORICAL",
            }
        ]
        similar, dup = run_rag_and_duplicate_agents(
            draft.description, draft.category, draft.district, None, existing
        )
        policy = evaluate_policy_gate(
            PolicyEvaluationRequest(
                workflowType=draft.workflowType,
                category=draft.category,
                text=draft.description,
                confidence=cls.confidence,
            )
        )
        explanations, _ = generate_grounded_explanations(draft, similar, dup, policy)
        self.assertTrue(len(similar) >= 1)
        self.assertIn("GRV-HIST-402", explanations["ragCaseExplanation"])

    def test_10_llm_selected_backend_action_cannot_bypass_policy_gate(self):
        policy = evaluate_policy_gate(
            PolicyEvaluationRequest(
                workflowType="JAN_AAVASHYAKTA",
                category="ROADS",
                text="Short unclear note",
                confidence=0.42,
                requestedAction="AUTO_CLOSE",
            )
        )
        self.assertFalse(policy.autoClosePermitted)
        self.assertFalse(policy.autoRejectPermitted)
        self.assertTrue(policy.humanReviewRequired)
        self.assertEqual(policy.outcome, "MANDATORY_HUMAN_REVIEW")

    def test_11_provider_failure_graceful_fallback_no_corruption(self):
        os.environ["GEMINI_API_KEY"] = "test-secret-key-timeout"
        with patch.object(LLM_CLIENT, "_dispatch_http", side_effect=TimeoutError("Simulated LLM timeout")):
            resp = asyncio.run(
                citizen_intake_orchestration(
                    CitizenIntakeRequest(
                        text="Need solar street lights near primary school in Satara",
                        district="Satara",
                    )
                )
            )
        self.assertEqual(resp.draft.category, "ENERGY")
        self.assertTrue(resp.draft.requiresConfirmation)
        self.assertTrue(resp.llmMetadata["intake"]["usedFallback"])

    def test_12_observability_traces_capture_llm_and_redact_secrets_and_pii(self):
        trace_id = "trace-llm-audit-test"
        record_agent_span(
            trace_id,
            "IntakeAndClassificationAgent",
            14.2,
            "SUCCESS",
            confidence=0.88,
            provider="gemini",
            model="gemini-2.0-flash-lite",
            prompt_version="nirikshan-agentic-v2.0",
            token_usage={"totalTokenCount": 95},
            schema_validated=True,
            policy_outcome="ROUTINE_ELIGIBLE",
            output_summary="Contact 9876543210 email citizen@example.com key=AIzaSyFakeSecretKey1234567890",
        )
        traces = get_sanitized_traces(limit=10)
        matched = [t for t in traces if t["traceId"] == trace_id]
        self.assertEqual(len(matched), 1)
        span = matched[0]
        self.assertEqual(span["provider"], "gemini")
        self.assertEqual(span["model"], "gemini-2.0-flash-lite")
        self.assertTrue(span["schemaValidated"])
        self.assertNotIn("9876543210", span["outputSummary"])
        self.assertNotIn("citizen@example.com", span["outputSummary"])
        self.assertNotIn("AIzaSyFakeSecretKey1234567890", span["outputSummary"])

    def test_13_missing_external_dataset_files_and_status_reporting(self):
        with tempfile.TemporaryDirectory() as empty_dir:
            with patch.dict(
                os.environ,
                {
                    "GRIEVANCE_CATEGORY_MASTER_PATH": str(Path(empty_dir) / "grievance_category_master.csv"),
                    "MOCK_GRIEVANCE_HISTORY_PATH": str(Path(empty_dir) / "mock_grievance_history.csv"),
                    "DEPARTMENT_DIRECTORY_PATH": str(Path(empty_dir) / "department_directory.csv"),
                },
            ):
                DATASET_REGISTRY.reload()
                status_info = DATASET_REGISTRY.status()
        self.assertEqual(status_info["categoryRulesCount"], 0)
        self.assertEqual(status_info["historicalRecordsCount"], 0)
        self.assertEqual(status_info["departmentsCount"], 0)
        self.assertIn("grievance_category_master.csv", status_info["missingFiles"])
        self.assertIn("mock_grievance_history.csv", status_info["missingFiles"])
        self.assertIn("department_directory.csv", status_info["missingFiles"])

    def test_14_project_master_requires_district_and_state(self):
        from pydantic import ValidationError
        from app.schemas.assessment import ProjectMasterInput

        with self.assertRaises(ValidationError):
            ProjectMasterInput(
                title="Incomplete Project Fixture",
                workCategory="ROADS",
            )

    def test_15_hackfusion_csv_pack_loaded_and_policy_enforced(self):
        DATASET_REGISTRY.reload()
        status_info = DATASET_REGISTRY.status()
        self.assertEqual(status_info["categoryRulesCount"], 30)
        self.assertEqual(status_info["historicalRecordsCount"], 800)
        self.assertEqual(status_info["departmentsCount"], 20)
        self.assertEqual(status_info["missingFiles"], [])

        # C017 (Women and Child Welfare) must enforce sensitive + identity_hiding -> MANDATORY_HUMAN_REVIEW
        c017 = DATASET_REGISTRY.get_rule("C017")
        self.assertIsNotNone(c017)
        self.assertTrue(c017.sensitive_flag)
        self.assertTrue(c017.identity_hiding_flag)
        self.assertFalse(c017.auto_resolution_eligible)

        policy = evaluate_policy_gate(
            PolicyEvaluationRequest(
                workflowType="JAN_AAVASHYAKTA",
                category="C017",
                text="Confidential safety concern reported near Bhokar Town.",
                confidence=0.95,
                evidenceCompleteness=0.9,
            )
        )
        self.assertTrue(policy.sensitiveCase)
        self.assertTrue(policy.identityProtected)
        self.assertFalse(policy.autoClosePermitted)
        self.assertEqual(policy.outcome, "MANDATORY_HUMAN_REVIEW")

        # Verify RAG retrieves matching GRV-* records from the 800-row history
        similar, _ = run_rag_and_duplicate_agents(
            "Pipeline leakage and water flowing onto the road near Ardhapur Town",
            "Water Supply",
            "Ardhapur",
            None,
            DATASET_REGISTRY.history_records,
        )
        self.assertGreaterEqual(len(similar), 1)
        self.assertTrue(any(c.referenceId.startswith("GRV-") for c in similar))


if __name__ == "__main__":
    unittest.main()
