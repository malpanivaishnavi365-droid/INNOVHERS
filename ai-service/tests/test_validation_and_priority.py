import asyncio
import unittest
from app.api.router import citizen_intake_orchestration
from app.schemas.agentic import CitizenIntakeRequest


class TestComplaintValidationAndPriority(unittest.TestCase):
    def _run(self, text: str, lang: str = None):
        return asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text=text, preferredLanguage=lang)
            )
        )

    def test_insufficient_greeting_hi(self):
        res = self._run("Hi")
        self.assertEqual(res.validationStatus, "INSUFFICIENT_INFORMATION")
        self.assertTrue(bool(res.validationReason))

    def test_invalid_test_complaint(self):
        res = self._run("Test complaint")
        self.assertEqual(res.validationStatus, "INVALID_TEST")

    def test_invalid_gibberish(self):
        res = self._run("asdfgh random text")
        self.assertEqual(res.validationStatus, "INVALID_GIBBERISH")

    def test_short_valid_water_complaint(self):
        res = self._run("Water problem")
        self.assertEqual(res.validationStatus, "VALID")
        self.assertEqual(res.classification.category, "WATER SUPPLY")
        self.assertEqual(res.classification.categoryId, "C004")
        self.assertEqual(res.classification.subcategory, "Irregular water supply")

    def test_valid_marathi_and_hindi_complaints(self):
        mr = self._run("आमच्या गावात पिण्याचे पाणी नाही", "mr")
        self.assertEqual(mr.validationStatus, "VALID")
        self.assertEqual(mr.classification.categoryId, "C004")

        hi = self._run("हमारे स्कूल के पास सड़क टूटी है", "hi")
        self.assertEqual(hi.validationStatus, "VALID")

    def test_critical_priority_life_safety(self):
        res = self._run("Exposed live wire near school gate causing electrocution danger")
        self.assertEqual(res.priorityLevel, "CRITICAL")
        self.assertIn("CRITICAL", res.priorityExplanation)

    def test_low_priority_suggestion(self):
        res = self._run("Suggestion to build a small park beautification garden in our ward")
        self.assertEqual(res.priorityLevel, "LOW")

    def test_confidential_sensitive_complaint(self):
        res = self._run("Contractor demanded bribe and threatened villagers in Sambhajinagar")
        self.assertTrue(res.isConfidential)
        self.assertTrue(res.policyEvaluation.sensitiveCase)
        self.assertTrue(res.policyEvaluation.humanReviewRequired)


if __name__ == "__main__":
    unittest.main()
