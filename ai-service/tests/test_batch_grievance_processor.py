import unittest
from app.agents.batch_grievance_processor import (
    BatchGrievanceRecord,
    BatchGrievanceRequest,
    process_grievance_batch,
)


class BatchGrievanceProcessorTests(unittest.TestCase):
    def test_batch_processes_water_road_invalid_and_preserves_duplicate_refs(self):
        req = BatchGrievanceRequest(
            batchCode="BATCH-001",
            records=[
                BatchGrievanceRecord(
                    referenceId="JA-2026-W01",
                    title="Drinking water shortage in Lasur",
                    description="Paanyachi kamtarta aahe handpump broken in Lasur village.",
                    district="Sambhajinagar",
                    villageLocality="Lasur",
                ),
                BatchGrievanceRecord(
                    referenceId="JA-2026-W02",
                    title="Drinking water shortage in Lasur",
                    description="Paanyachi kamtarta aahe handpump broken in Lasur village.",
                    district="Sambhajinagar",
                    villageLocality="Lasur",
                ),
                BatchGrievanceRecord(
                    referenceId="JA-2026-R01",
                    title="Damaged village road near school",
                    description="Main asphalt road collapsed and damaged near primary school.",
                    district="Pune",
                    villageLocality="Wagholi",
                ),
                BatchGrievanceRecord(
                    referenceId="JA-2026-INV",
                    title="asdfgh",
                    description="asdfgh qwert zxcvb",
                    district="Pune",
                    villageLocality="Wagholi",
                ),
            ],
        )

        res = process_grievance_batch(req)
        self.assertEqual(res.batchCode, "BATCH-001")
        self.assertEqual(res.totalProcessed, 4)

        by_ref = {r.referenceId: r for r in res.results}
        self.assertEqual(by_ref["JA-2026-W01"].category, "DRINKING_WATER")
        self.assertEqual(by_ref["JA-2026-W01"].recommendedDepartment, "WATER")
        self.assertEqual(by_ref["JA-2026-W02"].category, "DRINKING_WATER")
        # Both original reference IDs are preserved and share the same duplicate group
        self.assertIsNotNone(by_ref["JA-2026-W01"].duplicateGroupCode)
        self.assertEqual(
            by_ref["JA-2026-W01"].duplicateGroupCode,
            by_ref["JA-2026-W02"].duplicateGroupCode,
        )
        self.assertEqual(by_ref["JA-2026-R01"].recommendedDepartment, "ROADS_CIVIL")
        self.assertTrue(by_ref["JA-2026-INV"].validationStatus.startswith("INVALID"))


if __name__ == "__main__":
    unittest.main()
