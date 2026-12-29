import unittest

from app.engines.visual_evidence import compare_before_after_evidence


class Extension04EvidenceTest(unittest.TestCase):
    def _base_before(self):
        return {
            "fileName": "before_pothole.png",
            "sha256": "aaa111",
            "perceptualHash": "0f0f0f0f0f0f0f0f",
            "cropSignature": "1111222233334444|aaaaaaaaaaaaaaaa",
            "latitude": 19.1383,
            "longitude": 77.3210,
            "capturedAt": "2026-12-28T10:00:00Z",
        }

    def test_plausible_repair_returns_matched_with_human_review(self):
        res = compare_before_after_evidence(
            {
                "beforePhotos": [self._base_before()],
                "afterPhoto": {
                    "fileName": "after_repaired.png",
                    "sha256": "bbb222",
                    "perceptualHash": "f0f0f0f0f0f0f0f0",
                    "blurScore": 18.0,
                    "brightnessScore": 140.0,
                    "latitude": 19.1384,
                    "longitude": 77.3211,
                    "capturedAt": "2026-12-29T10:00:00Z",
                },
                "complaintLatitude": 19.1383,
                "complaintLongitude": 77.3210,
                "complaintSubmittedAt": "2026-12-28T09:00:00Z",
            }
        )
        self.assertEqual(res["overallStatus"], "MATCHED")
        self.assertEqual(res["visualComparisonStatus"], "VISUAL_CHANGE_OBSERVED")
        self.assertTrue(res["humanReviewRequired"])

    def test_reused_and_cropped_and_distant_and_missing_metadata(self):
        reused = compare_before_after_evidence(
            {
                "beforePhotos": [self._base_before()],
                "afterPhoto": {
                    "fileName": "reused.png",
                    "sha256": "aaa111",
                    "perceptualHash": "0f0f0f0f0f0f0f0f",
                    "blurScore": 15.0,
                    "brightnessScore": 120.0,
                    "latitude": 19.1383,
                    "longitude": 77.3210,
                    "capturedAt": "2026-12-29T10:00:00Z",
                },
            }
        )
        self.assertEqual(reused["duplicateReuseStatus"], "REUSED_PHOTO_DETECTED")
        self.assertEqual(reused["overallStatus"], "INCONSISTENT")

        cropped = compare_before_after_evidence(
            {
                "beforePhotos": [self._base_before()],
                "afterPhoto": {
                    "fileName": "cropped.png",
                    "sha256": "ccc333",
                    "perceptualHash": "1111222233334445",
                    "blurScore": 15.0,
                    "brightnessScore": 120.0,
                    "latitude": 19.1383,
                    "longitude": 77.3210,
                    "capturedAt": "2026-12-29T10:00:00Z",
                },
            }
        )
        self.assertEqual(cropped["croppedCopyStatus"], "CROPPED_COPY_SUSPECTED")
        self.assertEqual(cropped["overallStatus"], "INCONSISTENT")

        missing = compare_before_after_evidence(
            {
                "beforePhotos": [self._base_before()],
                "afterPhoto": {
                    "fileName": "nometa.png",
                    "sha256": "ddd444",
                    "perceptualHash": "f0f0f0f0f0f0f0f0",
                    "blurScore": 15.0,
                    "brightnessScore": 120.0,
                },
            }
        )
        self.assertEqual(missing["locationConsistencyStatus"], "LOCATION_UNAVAILABLE")
        self.assertEqual(missing["timestampConsistencyStatus"], "TIMESTAMP_MISSING")
        self.assertEqual(missing["overallStatus"], "POSSIBLE_MATCH")

        dark = compare_before_after_evidence(
            {
                "beforePhotos": [self._base_before()],
                "afterPhoto": {
                    "fileName": "dark.png",
                    "sha256": "eee555",
                    "perceptualHash": "f0f0f0f0f0f0f0f0",
                    "blurScore": 2.0,
                    "brightnessScore": 12.0,
                },
            }
        )
        self.assertEqual(dark["imageQualityStatus"], "UNCLEAR_PHOTO_QUALITY")
        self.assertEqual(dark["overallStatus"], "INSUFFICIENT_EVIDENCE")
        self.assertTrue(dark["additionalEvidenceRequested"])


if __name__ == "__main__":
    unittest.main()
