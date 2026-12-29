import asyncio
import unittest

from app.agents.intake_classifier import detect_handoff_loop_risk, recommend_supporting_departments
from app.api.router import citizen_intake_orchestration
from app.schemas.agentic import CitizenIntakeRequest


class Extension03CoordinationTest(unittest.TestCase):
    def test_recommends_supporting_departments_for_multi_dept_complaint(self):
        text = "There is a water pipeline leakage and the road has deep potholes with sewage contamination."
        supporting = recommend_supporting_departments(text, "WATER")
        self.assertIn("ROADS_CIVIL", supporting)
        self.assertIn("HEALTH", supporting)
        self.assertNotIn("WATER", supporting)

    def test_advisory_loop_risk_detection(self):
        circular = detect_handoff_loop_risk(["WATER", "ROADS_CIVIL"], "WATER")
        self.assertTrue(circular["loopRiskDetected"])
        self.assertTrue(circular["circularRevisit"])
        self.assertEqual(circular["recommendation"], "ESCALATE_HUMAN_REVIEW")

        safe = detect_handoff_loop_risk(["WATER"], "ROADS_CIVIL")
        self.assertFalse(safe["loopRiskDetected"])
        self.assertEqual(safe["recommendation"], "SAFE_TO_REVIEW")

    def test_intake_orchestration_includes_supporting_department_hints(self):
        resp = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="Water pipeline leakage near Nanded bus stand damaged the main road.",
                    district="Nanded",
                )
            )
        )
        self.assertIn(resp.classification.category, {"DRINKING_WATER", "WATER SUPPLY"})
        self.assertIn("ROADS_CIVIL", resp.classification.recommendedSupportingDepartments)


if __name__ == "__main__":
    unittest.main()
