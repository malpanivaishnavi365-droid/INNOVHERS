import unittest

from app.agents.intake_classifier import (
    _deterministic_intake,
    build_intake_validation_diagnostic,
    identify_spam_pattern_id,
)
from app.data.dataset_loader import DATASET_REGISTRY
from app.observability.tracer import record_agent_span


class TestMultilingualC001IntakeRegression(unittest.TestCase):
    cases = (
        (
            "hi",
            "पुणे जिले में synthetic marker ब्रावो के पास सार्वजनिक सड़क पर गड्ढा है।",
        ),
        (
            "en",
            "A pothole has formed on the public road near synthetic marker Bravo in Pune.",
        ),
        (
            "mr",
            "पुणे जिल्ह्यात synthetic marker ब्रावो जवळ सार्वजनिक रस्त्यावर खड्डा पडला आहे.",
        ),
    )

    def test_english_hindi_and_marathi_potholes_resolve_to_c001(self):
        for language, text in self.cases:
            with self.subTest(language=language):
                draft, classification, _ = _deterministic_intake(
                    text, preferred_language=language, district="Pune"
                )
                rule = DATASET_REGISTRY.get_rule(classification.categoryId)

                self.assertEqual(language, draft.detectedLanguage)
                self.assertEqual("VALID", draft.validationStatus)
                self.assertEqual("C001", classification.categoryId)
                self.assertEqual("C001", draft.categoryId)
                self.assertIsNotNone(rule)
                self.assertEqual("D001", rule.responsible_department_id)
                self.assertIsNone(identify_spam_pattern_id(text))

    def test_spam_rules_keep_stable_identifiers_without_changing_outcomes(self):
        cases = (
            ("https://synthetic.invalid", "URL_OR_DOMAIN"),
            ("Please buy now", "PROMOTIONAL_PHRASE"),
            ("Repeated aaaaaa", "REPEATED_CHARACTER_RUN"),
        )
        for text, pattern_id in cases:
            with self.subTest(pattern_id=pattern_id):
                self.assertEqual(pattern_id, identify_spam_pattern_id(text))

    def test_trace_diagnostic_is_privacy_safe_and_contains_requested_fields(self):
        text = self.cases[0][1]
        draft, _, _ = _deterministic_intake(text, preferred_language="hi", district="Pune")
        diagnostic = build_intake_validation_diagnostic(text, draft)
        span = record_agent_span(
            "trace-regression",
            "IntakeAndClassificationAgent",
            1.0,
            "SUCCESS",
            validation_diagnostic=diagnostic,
        )

        self.assertEqual(
            {
                "validationOutcome": "VALID",
                "spamPatternId": None,
                "resolvedLanguage": "hi",
                "resolvedCategoryId": "C001",
                "categoryMasterResolved": True,
            },
            span["validationDiagnostic"],
        )
        self.assertNotIn(text, str(span))


if __name__ == "__main__":
    unittest.main()
