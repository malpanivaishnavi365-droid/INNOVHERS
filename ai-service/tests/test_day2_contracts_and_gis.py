import asyncio
import unittest
from uuid import uuid4

from app.agents.gis_validator import validate_gis_location
from app.agents.policy_sla_verification import run_sla_prediction
from app.api.router import citizen_intake_orchestration
from app.engines.orchestrator import run_assessment
from app.schemas.agentic import CitizenIntakeRequest, SlaPredictionRequest
from app.schemas.assessment import AssessmentContext, FinancialsInput, ProjectAssessmentRequest, ProjectMasterInput


class Day2ContractsAndGisTests(unittest.TestCase):
    def test_five_engines_output_contract_and_vps_dci_separation(self):
        req = ProjectAssessmentRequest(
            assessmentContext=AssessmentContext(projectId=uuid4(), workCode="MPLADS-2024-VNS-001"),
            projectMaster=ProjectMasterInput(
                title="CC Road Baragaon",
                workCategory="ROADS",
                district="Varanasi",
                state="Uttar Pradesh",
            ),
            financials=FinancialsInput(sanctionedAmount=1500000.0),
        )
        res = run_assessment(req)
        self.assertIsNone(res.assessmentSummary.verificationPriorityScore)
        self.assertEqual(res.assessmentSummary.dataCompletenessIndex, 0.0)
        self.assertEqual(res.assessmentSummary.priorityLevel, "NOT_EVALUATED")

        engines = [
            res.engineResults.costAnomaly,
            res.engineResults.duplicateRisk,
            res.engineResults.delayRisk,
            res.engineResults.progressSpendDivergence,
            res.engineResults.visualEvidence,
        ]
        for eng in engines:
            self.assertIsNotNone(eng.executionDurationMs)
            self.assertGreaterEqual(eng.executionDurationMs, 0.0)
            self.assertEqual(eng.reviewerDecision, "PENDING_REVIEW")
            if eng.status == "INSUFFICIENT_DATA":
                self.assertTrue(bool(eng.insufficientDataReason))

    def test_nlp_gis_hierarchy_and_no_invented_coordinates(self):
        gis = validate_gis_location(
            text="Water handpump broken near Baragaon in Pindra block Varanasi",
            category="DRINKING_WATER",
            existing_records=[
                {
                    "referenceId": "MPLADS-2024-VNS-004",
                    "title": "Baragaon Solar Tube Well",
                    "category": "DRINKING_WATER",
                    "district": "Varanasi",
                    "latitude": 25.4851,
                    "longitude": 82.8122,
                }
            ],
        )
        self.assertEqual(gis.jurisdictionStatus, "VERIFIED_HIERARCHY")
        self.assertEqual(gis.verifiedDistrict, "Varanasi")
        self.assertEqual(gis.verifiedBlock, "Pindra")
        self.assertEqual(gis.recommendedDepartmentCode, "WATER")
        self.assertFalse(gis.requiresLocationConfirmation)
        self.assertFalse(gis.coordinatesProvided)
        self.assertGreaterEqual(len(gis.nearbyProjects), 1)

    def test_uncertain_location_requests_confirmation(self):
        gis = validate_gis_location(
            text="Street light is not working near main market",
            category="ENERGY",
        )
        self.assertEqual(gis.jurisdictionStatus, "UNVERIFIED_UNCERTAIN")
        self.assertTrue(gis.requiresLocationConfirmation)
        self.assertIsNotNone(gis.uncertaintyReason)
        self.assertFalse(gis.coordinatesProvided)

    def test_sla_unavailable_without_sufficient_history(self):
        sla = run_sla_prediction(
            SlaPredictionRequest(
                referenceId="GRV-TEST-1",
                ageHours=0.0,
                slaDeadlineHours=72.0,
                departmentPendingCount=0,
                historicalSampleCount=1,
            )
        )
        self.assertEqual(sla.delayRisk, "UNAVAILABLE")
        self.assertIsNone(sla.confidence)

    def test_citizen_intake_orchestration_includes_gis_and_sla(self):
        res = asyncio.run(
            citizen_intake_orchestration(
                CitizenIntakeRequest(
                    text="पिंडरा ब्लॉक के बड़ागांव वाराणसी में पीने के पानी का हैंडपंप खराब है",
                    preferredLanguage="hi",
                )
            )
        )
        self.assertIsNotNone(res.gisValidation)
        self.assertEqual(res.gisValidation.verifiedDistrict, "Varanasi")
        self.assertEqual(res.gisValidation.recommendedDepartmentCode, "WATER")
        self.assertIsNotNone(res.slaPrediction)
        self.assertTrue(res.draft.requiresConfirmation)


if __name__ == "__main__":
    unittest.main()
