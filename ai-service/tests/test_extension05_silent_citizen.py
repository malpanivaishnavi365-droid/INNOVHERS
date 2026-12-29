import asyncio
import unittest

from app.api.router import citizen_intake_orchestration
from app.schemas.agentic import CitizenIntakeRequest
from app.security.security_guard import validate_tool_invocation


class Extension05SilentCitizenAiTest(unittest.TestCase):
    def test_urgency_classification_and_no_autonomous_closure(self):
        resp = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="Urgent! High-voltage transformer sparking near primary school gate, immediate danger to children.",
                    district="Varanasi",
                )
            )
        )
        self.assertIsNotNone(resp.draft)
        self.assertIn((resp.draft.urgency or "").upper(), {"HIGH", "CRITICAL", "URGENT"})
        # AI intake never auto-closes a complaint (policyEvaluation requires human review)
        self.assertFalse(getattr(resp.policyEvaluation, "autoResolveEligible", False))

    def test_ai_cannot_independently_close_silent_grievance(self):
        allowed, reason = validate_tool_invocation(
            "close_complaint", {"referenceId": "JA-2026-000001", "reason": "citizen silent"}
        )
        self.assertFalse(allowed)
        self.assertIn("allowlist", reason.lower())


if __name__ == "__main__":
    unittest.main()
