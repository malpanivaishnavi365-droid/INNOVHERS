import asyncio
import unittest

from app.agents.gis_validator import validate_gis_location
from app.api.router import citizen_intake_orchestration
from app.schemas.agentic import CitizenIntakeRequest


class VillageExtractionTests(unittest.TestCase):
    def test_hinglish_mere_gaon_extracts_pimpalwadi(self):
        text = "Mere gaon Pimpalwadi mein paani ki problem hai."
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text=text, preferredLanguage="hi")
            )
        )
        self.assertEqual(res.draft.villageName, "Pimpalwadi")
        self.assertEqual(res.draft.village, "Pimpalwadi")
        self.assertFalse(res.draft.villageAmbiguous)
        self.assertEqual(res.draft.originalTranscript, text)
        self.assertTrue(res.draft.requiresConfirmation)

    def test_english_village_suffix_extracts_khandala(self):
        text = "Road construction ki zarurat hai Khandala village mein."
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text=text, preferredLanguage="en")
            )
        )
        self.assertEqual(res.draft.villageName, "Khandala")
        self.assertEqual(res.draft.village, "Khandala")
        self.assertFalse(res.draft.villageAmbiguous)
        self.assertEqual(res.gisValidation.verifiedDistrict, "Pune")
        self.assertEqual(res.gisValidation.verifiedBlock, "Maval")

    def test_hindi_devanagari_extracts_shirdi(self):
        text = "हमारे गांव शिरडी में अस्पताल की जरूरत है।"
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text=text, preferredLanguage="hi")
            )
        )
        self.assertEqual(res.draft.villageName, "शिरडी")
        self.assertEqual(res.draft.village, "शिरडी")
        self.assertFalse(res.draft.villageAmbiguous)
        self.assertEqual(res.draft.originalTranscript, text)
        self.assertEqual(res.gisValidation.verifiedDistrict, "Ahilyanagar")

    def test_marathi_majhya_gavat_extracts_pimpalwadi(self):
        text = "माझ्या गावात पिंपळवाडी पाण्याची समस्या आहे"
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text=text, preferredLanguage="mr")
            )
        )
        self.assertEqual(res.draft.villageName, "पिंपळवाडी")
        self.assertEqual(res.draft.village, "पिंपळवाडी")
        self.assertFalse(res.draft.villageAmbiguous)

    def test_marathi_gavache_nav_extracts_shirdi(self):
        text = "गावाचे नाव शिरडी येथे रस्ता खराब आहे"
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text=text, preferredLanguage="mr")
            )
        )
        self.assertEqual(res.draft.villageName, "शिरडी")
        self.assertFalse(res.draft.villageAmbiguous)

    def test_missing_village_leaves_empty_and_asks_followup(self):
        text = "Water pipeline is broken near the main chowk."
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text=text, preferredLanguage="en")
            )
        )
        self.assertIsNone(res.draft.villageName)
        self.assertIsNone(res.draft.village)
        self.assertFalse(res.draft.villageAmbiguous)
        joined_questions = " ".join(res.followUpQuestions).lower()
        self.assertIn("village", joined_questions)

    def test_ambiguous_multiple_villages_asks_confirmation(self):
        text = "Water supply issue in Pimpalwadi and Khandala village."
        gis = validate_gis_location(text=text, category="DRINKING_WATER")
        self.assertTrue(gis.villageAmbiguous)
        self.assertIsNone(gis.verifiedVillage)
        self.assertGreaterEqual(len(gis.villageCandidates), 2)

        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(text=text, preferredLanguage="en")
            )
        )
        self.assertTrue(res.draft.villageAmbiguous)
        self.assertIsNone(res.draft.villageName)
        self.assertGreaterEqual(len(res.draft.villageCandidates), 2)
        joined_questions = " ".join(res.followUpQuestions).lower()
        self.assertIn("confirm", joined_questions)


if __name__ == "__main__":
    unittest.main()
