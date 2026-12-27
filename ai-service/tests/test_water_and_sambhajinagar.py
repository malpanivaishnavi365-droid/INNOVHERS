import asyncio
import unittest

from app.api.router import citizen_intake_orchestration
from app.schemas.agentic import CitizenIntakeRequest


class WaterAndSambhajinagarTests(unittest.TestCase):
    def test_marathi_roman_sambhaji_nagar_water_shortage(self):
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="Sambhaji Nagar madhe paanyachi kamtarta aahe.",
                    preferredLanguage="mr",
                )
            )
        )
        self.assertEqual(res.classification.category, "WATER SUPPLY")
        self.assertEqual(res.classification.categoryId, "C004")
        self.assertEqual(res.draft.category, "WATER SUPPLY")
        self.assertEqual(res.draft.categoryId, "C004")
        self.assertEqual(res.draft.district, "Sambhajinagar")
        self.assertEqual(res.draft.state, "Maharashtra")
        self.assertIsNone(res.draft.villageName)
        self.assertIsNone(res.draft.block)
        self.assertIsNone(res.draft.tehsil)
        self.assertNotEqual(res.draft.villageName, "Lasur")
        self.assertEqual(res.gisValidation.locationVerification.district, "VERIFIED")
        self.assertEqual(res.gisValidation.locationVerification.state, "VERIFIED")

    def test_marathi_devanagari_water_complaints(self):
        for txt in [
            "संभाजीनगर येथे पाणीटंचाई आहे.",
            "पिण्याच्या पाण्याची समस्या आहे.",
            "पाण्याची कमतरता आहे.",
        ]:
            res = asyncio.run(
                citizen_intake_orchestration(
                    CitizenIntakeRequest(text=txt, preferredLanguage="mr")
                )
            )
            self.assertEqual(res.classification.category, "WATER SUPPLY", msg=txt)
            self.assertEqual(res.classification.categoryId, "C004", msg=txt)

    def test_hindi_water_complaints(self):
        for txt in [
            "हमारे क्षेत्र में पानी की कमी है।",
            "गांव में पानी की समस्या है।",
            "पेयजल की समस्या बहुत गंभीर है।",
        ]:
            res = asyncio.run(
                citizen_intake_orchestration(
                    CitizenIntakeRequest(text=txt, preferredLanguage="hi")
                )
            )
            self.assertEqual(res.classification.category, "WATER SUPPLY", msg=txt)
            self.assertEqual(res.classification.categoryId, "C004", msg=txt)

    def test_english_water_complaints(self):
        for txt in [
            "Severe water shortage in our area.",
            "Drinking water shortage since last week.",
            "Major water supply problem and lack of drinking water.",
        ]:
            res = asyncio.run(
                citizen_intake_orchestration(
                    CitizenIntakeRequest(text=txt, preferredLanguage="en")
                )
            )
            self.assertEqual(res.classification.category, "WATER SUPPLY", msg=txt)
            self.assertEqual(res.classification.categoryId, "C004", msg=txt)

    def test_sambhajinagar_aliases_recognized(self):
        for txt in [
            "Sambhaji Nagar madhe paanyachi kamtarta aahe.",
            "Chhatrapati Sambhajinagar district has water shortage.",
            "Sambhajinagar has drinking water shortage.",
        ]:
            res = asyncio.run(
                citizen_intake_orchestration(
                    CitizenIntakeRequest(text=txt, preferredLanguage="en")
                )
            )
            self.assertEqual(res.draft.district, "Sambhajinagar", msg=txt)
            self.assertEqual(res.draft.state, "Maharashtra", msg=txt)

    def test_village_explicitly_mentioned_lasur_resolves(self):
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="Lasur gaon mein pani ki kami hai.",
                    preferredLanguage="hi",
                )
            )
        )
        self.assertEqual(res.classification.category, "WATER SUPPLY")
        self.assertEqual(res.classification.categoryId, "C004")
        self.assertEqual(res.draft.villageName, "Lasur")
        self.assertEqual(res.draft.block, "Gangapur")
        self.assertEqual(res.draft.district, "Sambhajinagar")
        self.assertEqual(res.draft.state, "Maharashtra")

    def test_ambiguous_village_across_districts(self):
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="Rampur village has drinking water shortage.",
                    preferredLanguage="en",
                )
            )
        )
        self.assertEqual(res.classification.category, "WATER SUPPLY")
        self.assertEqual(res.classification.categoryId, "C004")
        self.assertIsNone(res.draft.district)
        self.assertEqual(
            sorted(res.gisValidation.matchingDistricts), ["Gorakhpur", "Varanasi"]
        )
        self.assertEqual(
            res.gisValidation.locationVerification.district, "NEEDS_CONFIRMATION"
        )

    def test_district_not_in_master_data_is_pending_verification(self):
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="zila Unknownpur mein pani ki kami hai.",
                    preferredLanguage="hi",
                )
            )
        )
        self.assertEqual(res.classification.category, "WATER SUPPLY")
        self.assertEqual(res.classification.categoryId, "C004")
        self.assertEqual(res.draft.district, "Unknownpur")
        self.assertEqual(
            res.gisValidation.locationVerification.district, "PENDING_VERIFICATION"
        )


if __name__ == "__main__":
    unittest.main()
