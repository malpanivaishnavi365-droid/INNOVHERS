import unittest

from app.agents.hotspot_analyzer import analyze_hotspot_root_cause


class Extension06HotspotAiTest(unittest.TestCase):
    def test_root_cause_is_hypothesis_with_uncertainty_and_no_auto_approval(self):
        res = analyze_hotspot_root_cause({
            "category": "WATER",
            "locality": "Locality B, Nanded",
            "distinctIncidentCount": 3,
            "totalReportCount": 3,
            "grievanceRefs": ["GRV-DEMO-101", "GRV-DEMO-145", "GRV-DEMO-190"],
            "incidentDates": ["2026-01-10", "2026-04-12", "2026-08-15"],
            "earlierRepairDates": ["2026-01-20", "2026-04-25"],
            "geoConfidence": "LOCALITY_HIERARCHY",
        })
        self.assertIn("Hypothesis", res["possibleExplanation"])
        self.assertIn("not confirmed fact", res["possibleExplanation"].lower())
        self.assertIn("observed", res["observedEvidence"].lower())
        self.assertIn("lower spatial precision", res["missingInformation"].lower())
        self.assertEqual(res["citedGrievanceRefs"], ["GRV-DEMO-101", "GRV-DEMO-145", "GRV-DEMO-190"])
        self.assertTrue(res["advisoryOnly"])
        self.assertFalse(res["autoApproveAllowed"])
        self.assertTrue(res["humanReviewRequired"])
        self.assertNotIn("fraud", res["possibleExplanation"].lower())
        self.assertNotIn("contractor", res["possibleExplanation"].lower())


if __name__ == "__main__":
    unittest.main()
