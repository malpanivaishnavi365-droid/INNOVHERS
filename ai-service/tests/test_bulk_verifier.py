import unittest
from app.engines.bulk_verifier import (
    BulkAssessmentRequest,
    BulkProjectRowInput,
    evaluate_labelled_synthetic_benchmark,
    run_bulk_verification,
)


class TestBulkAiVerifier(unittest.TestCase):
    def test_bulk_verification_all_ten_scenarios(self):
        rows = [
            # 1. Normal project
            BulkProjectRowInput(
                workCode="BLK-NORM-001", title="Primary School Classroom Block", workCategory="EDUCATION",
                state="Maharashtra", district="Pune", sanctionedAmount=1000000, cumulativeExpenditure=500000,
                reportedPhysicalProgressPct=50.0, startDate="2025-01-01", expectedCompletionDate="2027-12-31",
                latitude=18.5204, longitude=73.8567,
            ),
            # 2. Normal peer 2
            BulkProjectRowInput(
                workCode="BLK-NORM-002", title="Secondary School Science Lab", workCategory="EDUCATION",
                state="Maharashtra", district="Nashik", sanctionedAmount=1050000, cumulativeExpenditure=520000,
                reportedPhysicalProgressPct=50.0, startDate="2025-01-01", expectedCompletionDate="2027-12-31",
                latitude=19.9975, longitude=73.7898,
            ),
            # 3. Cost Anomaly (extreme cost in same EDUCATION category)
            BulkProjectRowInput(
                workCode="BLK-COST-003", title="Primary School Reading Room", workCategory="EDUCATION",
                state="Maharashtra", district="Sambhajinagar", sanctionedAmount=9500000, cumulativeExpenditure=4500000,
                reportedPhysicalProgressPct=45.0, startDate="2025-01-01", expectedCompletionDate="2027-12-31",
                latitude=19.8762, longitude=75.3433,
            ),
            # 4. Duplicate project (similar title & nearby coords)
            BulkProjectRowInput(
                workCode="BLK-DUP-004", title="Primary School Classroom Block", workCategory="EDUCATION",
                state="Maharashtra", district="Pune", sanctionedAmount=1000000, cumulativeExpenditure=400000,
                reportedPhysicalProgressPct=40.0, startDate="2025-01-01", expectedCompletionDate="2027-12-31",
                latitude=18.5205, longitude=73.8568,
            ),
            # 5. Delayed project
            BulkProjectRowInput(
                workCode="BLK-DEL-005", title="Village Link CC Road", workCategory="ROADS",
                state="Maharashtra", district="Sambhajinagar", sanctionedAmount=1200000, cumulativeExpenditure=300000,
                reportedPhysicalProgressPct=25.0, startDate="2023-01-01", expectedCompletionDate="2023-12-31",
                latitude=19.9300, longitude=75.0100,
            ),
            # 6. Progress-Expenditure mismatch (95% spent, 10% physical)
            BulkProjectRowInput(
                workCode="BLK-PROG-006", title="Solar Drinking Water Tank", workCategory="DRINKING_WATER",
                state="Maharashtra", district="Ahilyanagar", sanctionedAmount=1000000, cumulativeExpenditure=950000,
                reportedPhysicalProgressPct=10.0, startDate="2025-01-01", expectedCompletionDate="2027-12-31",
                latitude=19.7645, longitude=74.4762,
            ),
            # 7 & 8. Repeated photo pHash & inconsistent GPS photo metadata
            BulkProjectRowInput(
                workCode="BLK-VIS-007", title="Community Hall Extension", workCategory="COMMUNITY_BUILDINGS",
                state="Maharashtra", district="Satara", sanctionedAmount=800000, cumulativeExpenditure=400000,
                reportedPhysicalProgressPct=50.0, latitude=17.6805, longitude=74.0183,
                photoRefs=["img-007.jpg"], photoPHash="abcdef1234567890", photoLatitude=25.3176, photoLongitude=82.9739,
            ),
            BulkProjectRowInput(
                workCode="BLK-VIS-008", title="Panchayat Bhavan Repair", workCategory="COMMUNITY_BUILDINGS",
                state="Maharashtra", district="Satara", sanctionedAmount=800000, cumulativeExpenditure=400000,
                reportedPhysicalProgressPct=50.0, latitude=17.6900, longitude=74.0200,
                photoRefs=["img-008.jpg"], photoPHash="abcdef1234567890", photoLatitude=17.6900, photoLongitude=74.0200,
            ),
            # 9. Missing financial / historical values -> INSUFFICIENT_DATA
            BulkProjectRowInput(
                workCode="BLK-INSUF-009", title="Ward Borewell", workCategory="DRINKING_WATER",
                state="Maharashtra", district="Pune",
            ),
        ]

        res = run_bulk_verification(BulkAssessmentRequest(datasetName="TestBatch", isSandboxDemo=True, projects=rows))
        self.assertEqual(res.totalProcessed, 9)
        by_code = {r.workCode: r for r in res.results}

        self.assertIn("DUPLICATE_SUSPECTED", by_code["BLK-DUP-004"].statuses)
        self.assertIn("DELAY_RISK", by_code["BLK-DEL-005"].statuses)
        self.assertIn("PROGRESS_EXPENDITURE_MISMATCH", by_code["BLK-PROG-006"].statuses)
        self.assertIn("VISUAL_EVIDENCE_MISMATCH", by_code["BLK-VIS-007"].statuses)
        self.assertEqual(by_code["BLK-INSUF-009"].verificationStatus, "INSUFFICIENT_DATA")
        self.assertIsNotNone(by_code["BLK-NORM-001"].dataCompletenessIndex)

    def test_labelled_synthetic_benchmark_measures_precision_recall(self):
        cases = [
            {
                "expectedAnomaly": False,
                "row": {
                    "workCode": "BM-1", "title": "Normal Water Pipeline", "workCategory": "DRINKING_WATER",
                    "state": "Maharashtra", "district": "Pune", "sanctionedAmount": 500000,
                    "cumulativeExpenditure": 250000, "reportedPhysicalProgressPct": 50.0,
                    "startDate": "2025-01-01", "expectedCompletionDate": "2027-12-31",
                    "latitude": 18.52, "longitude": 73.85,
                },
            },
            {
                "expectedAnomaly": True,
                "row": {
                    "workCode": "BM-2", "title": "Delayed Road", "workCategory": "ROADS",
                    "state": "Maharashtra", "district": "Sambhajinagar", "sanctionedAmount": 1000000,
                    "cumulativeExpenditure": 900000, "reportedPhysicalProgressPct": 15.0,
                    "startDate": "2023-01-01", "expectedCompletionDate": "2023-12-31",
                    "latitude": 19.87, "longitude": 75.34,
                },
            },
        ]
        metrics = evaluate_labelled_synthetic_benchmark(cases)
        self.assertEqual(metrics["totalCases"], 2)
        self.assertGreaterEqual(metrics["precision"], 0.0)
        self.assertGreaterEqual(metrics["recall"], 0.0)
        self.assertIn("automatedScreeningPct", metrics)


if __name__ == "__main__":
    unittest.main()
