import asyncio
import unittest
from unittest.mock import patch

from app.agents.gis_validator import validate_gis_location
from app.api.router import citizen_intake_orchestration
from app.schemas.agentic import CitizenIntakeRequest


class AdministrativeGisLocationTests(unittest.TestCase):
    def test_village_only_derives_full_hierarchy_as_verified(self):
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="Mere gaon Pimpalwadi mein paani ki problem hai.",
                    preferredLanguage="hi",
                )
            )
        )
        self.assertEqual(res.draft.villageName, "Pimpalwadi")
        self.assertEqual(res.draft.block, "Rahata")
        self.assertEqual(res.draft.tehsil, "Rahata")
        self.assertEqual(res.draft.district, "Ahilyanagar")
        self.assertEqual(res.draft.state, "Maharashtra")
        self.assertEqual(res.gisValidation.jurisdictionStatus, "VERIFIED_HIERARCHY")
        self.assertEqual(res.gisValidation.locationVerification.village, "VERIFIED")
        self.assertEqual(res.gisValidation.locationVerification.block, "VERIFIED")
        self.assertEqual(res.gisValidation.locationVerification.tehsil, "VERIFIED")
        self.assertEqual(res.gisValidation.locationVerification.district, "VERIFIED")
        self.assertEqual(res.gisValidation.locationVerification.state, "VERIFIED")
        self.assertEqual(
            res.draft.originalTranscript,
            "Mere gaon Pimpalwadi mein paani ki problem hai.",
        )

    def test_district_only_populates_district_and_state_only(self):
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="जिल्हा पुणे येथे रस्ता खराब आहे.",
                    preferredLanguage="mr",
                )
            )
        )
        self.assertEqual(res.draft.district, "Pune")
        self.assertEqual(res.draft.state, "Maharashtra")
        self.assertIsNone(res.draft.villageName)
        self.assertIsNone(res.draft.block)
        self.assertIsNone(res.draft.tehsil)
        self.assertEqual(res.gisValidation.locationVerification.district, "VERIFIED")
        self.assertEqual(res.gisValidation.locationVerification.state, "VERIFIED")
        self.assertEqual(res.gisValidation.locationVerification.village, "NOT_FOUND")
        self.assertTrue(res.gisValidation.requiresLocationConfirmation)

    def test_village_plus_district_consistent_verifies_all(self):
        gis = validate_gis_location(
            text="Water problem in Shirdi village, Ahilyanagar district.",
            category="DRINKING_WATER",
        )
        self.assertEqual(gis.jurisdictionStatus, "VERIFIED_HIERARCHY")
        self.assertEqual(gis.verifiedVillage, "Shirdi")
        self.assertEqual(gis.verifiedBlock, "Rahata")
        self.assertEqual(gis.verifiedTehsil, "Rahata")
        self.assertEqual(gis.verifiedDistrict, "Ahilyanagar")
        self.assertEqual(gis.verifiedState, "Maharashtra")
        self.assertFalse(gis.requiresLocationConfirmation)

    def test_conflicting_village_and_district_never_silently_replaces_district(self):
        gis = validate_gis_location(
            text="Water problem in Pimpalwadi village, Pune district.",
            category="DRINKING_WATER",
        )
        # Citizen-mentioned district 'Pune' must NOT be silently replaced with Ahilyanagar
        self.assertEqual(gis.verifiedDistrict, "Pune")
        self.assertEqual(gis.verifiedVillage, "Pimpalwadi")
        self.assertEqual(gis.locationVerification.district, "NEEDS_CONFIRMATION")
        self.assertEqual(gis.locationVerification.village, "NEEDS_CONFIRMATION")
        self.assertTrue(gis.requiresLocationConfirmation)
        self.assertIn("Ahilyanagar", gis.matchingDistricts)
        self.assertIn("conflict", (gis.uncertaintyReason or "").lower())

    def test_duplicate_village_across_multiple_districts_asks_confirmation(self):
        gis = validate_gis_location(
            text="Water supply issue in Rampur village.",
            category="DRINKING_WATER",
        )
        self.assertEqual(gis.verifiedVillage, "Rampur")
        self.assertIsNone(gis.verifiedDistrict)
        self.assertEqual(gis.verifiedState, "Uttar Pradesh")
        self.assertEqual(sorted(gis.matchingDistricts), ["Gorakhpur", "Varanasi"])
        self.assertEqual(gis.locationVerification.village, "NEEDS_CONFIRMATION")
        self.assertEqual(gis.locationVerification.district, "NEEDS_CONFIRMATION")
        self.assertTrue(gis.requiresLocationConfirmation)

    def test_missing_master_data_marks_pending_verification_without_fabrication(self):
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="Road repair needed in Unknownwadi village, zila Unknownpur, tehsil Unknowntal.",
                    preferredLanguage="en",
                )
            )
        )
        self.assertEqual(res.draft.villageName, "Unknownwadi")
        self.assertEqual(res.draft.district, "Unknownpur")
        self.assertEqual(res.draft.tehsil, "Unknowntal")
        self.assertIsNone(res.draft.state)
        self.assertEqual(
            res.gisValidation.locationVerification.village, "PENDING_VERIFICATION"
        )
        self.assertEqual(
            res.gisValidation.locationVerification.district, "PENDING_VERIFICATION"
        )
        self.assertEqual(
            res.gisValidation.locationVerification.tehsil, "PENDING_VERIFICATION"
        )
        self.assertEqual(res.gisValidation.locationVerification.state, "NOT_FOUND")
        self.assertTrue(res.gisValidation.requiresLocationConfirmation)

    def test_imported_master_locations_resolve_full_hierarchy(self):
        imported = [
            {
                "state": "Maharashtra",
                "district": "Nanded",
                "tehsil": "Ardhapur",
                "block": "Ardhapur",
                "village": "Anjankhed",
                "aliases": "अंजनखेड",
                "provenance": "IMPORTED_MASTER",
            }
        ]
        with patch(
            "app.agents.gis_validator.fetch_imported_admin_locations",
            return_value=imported,
        ):
            res = asyncio.run(
                citizen_intake_orchestration(
                    CitizenIntakeRequest(
                        text="Mere gaon Anjankhed mein paani ki problem hai.",
                        preferredLanguage="hi",
                    )
                )
            )
        self.assertEqual(res.draft.villageName, "Anjankhed")
        self.assertEqual(res.draft.block, "Ardhapur")
        self.assertEqual(res.draft.tehsil, "Ardhapur")
        self.assertEqual(res.draft.district, "Nanded")
        self.assertEqual(res.draft.state, "Maharashtra")
        self.assertEqual(res.gisValidation.jurisdictionStatus, "VERIFIED_HIERARCHY")
        self.assertEqual(res.gisValidation.locationVerification.village, "VERIFIED")
        self.assertEqual(res.gisValidation.locationVerification.district, "VERIFIED")


if __name__ == "__main__":
    unittest.main()
