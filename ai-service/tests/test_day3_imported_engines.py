import unittest
from datetime import date, datetime, timezone
from uuid import uuid4

from app.engines.orchestrator import run_assessment
from app.schemas.assessment import (
    AssessmentContext,
    CostAnalysisItemInput,
    DuplicateCandidateProjectInput,
    FinancialsInput,
    PeerGroupStatisticsInput,
    PhotoEvidenceInput,
    ProjectAssessmentRequest,
    ProjectMasterInput,
    ReportedContractorRecordInput,
    TimelineInput,
)


class Day3ImportedDataEngineTests(unittest.TestCase):
    def test_imported_project_with_missing_engine_fields_returns_insufficient_data_without_fabrication(self):
        req = ProjectAssessmentRequest(
            assessmentContext=AssessmentContext(projectId=uuid4(), workCode="IMP-2026-001"),
            projectMaster=ProjectMasterInput(
                title="Imported Village Tube Well",
                workCategory="DRINKING_WATER",
                district="Varanasi",
                state="Uttar Pradesh",
            ),
            financials=FinancialsInput(sanctionedAmount=0.0),
        )
        res = run_assessment(req)
        self.assertIsNone(res.assessmentSummary.verificationPriorityScore)
        self.assertEqual(res.assessmentSummary.priorityLevel, "NOT_EVALUATED")
        self.assertEqual(res.engineResults.costAnomaly.status, "INSUFFICIENT_DATA")
        self.assertEqual(res.engineResults.delayRisk.status, "INSUFFICIENT_DATA")
        self.assertEqual(res.engineResults.progressSpendDivergence.status, "INSUFFICIENT_DATA")
        self.assertEqual(res.engineResults.visualEvidence.status, "INSUFFICIENT_DATA")

    def test_imported_project_with_complete_records_evaluates_all_five_engines_with_vps_dci_separation(self):
        req = ProjectAssessmentRequest(
            assessmentContext=AssessmentContext(projectId=uuid4(), workCode="IMP-2026-002"),
            projectMaster=ProjectMasterInput(
                title="Imported CC Road and Drain Baragaon",
                workCategory="ROADS",
                district="Varanasi",
                state="Uttar Pradesh",
                coordinates={"latitude": 25.4851, "longitude": 82.8122},
            ),
            financials=FinancialsInput(
                sanctionedAmount=1500000.0,
                cumulativeExpenditure=1200000.0,
                latestBillClaimedAmount=400000.0,
                claimedMilestonePct=80.0,
                latestBillPassedAmount=400000.0,
                latestBillStatus="PASSED",
            ),
            costAnalysisItems=[
                CostAnalysisItemInput(
                    evidenceRef="MB-IMP-01",
                    sorItemCode="SOR-CC-20",
                    normalizedDescription="M20 Concrete Road",
                    quantity=100.0,
                    unitOfMeasure="cum",
                    claimedRate=6200.0,
                    region="Varanasi",
                    peerGroupStatistics=PeerGroupStatisticsInput(
                        sampleCount=25,
                        meanRate=6000.0,
                        stdDevRate=300.0,
                        medianRate=5950.0,
                        p25Rate=5800.0,
                        p75Rate=6200.0,
                        ratePeriod="2024-25",
                        selectionCriteria="Varanasi ROADS",
                        confidenceLimitation="Synthetic peer baseline",
                    ),
                )
            ],
            duplicateCandidateProjects=[
                DuplicateCandidateProjectInput(
                    candidateProjectId="cand-1",
                    workCode="MPLADS-2024-VNS-001",
                    title="CC Road Baragaon Main Chowk",
                    workCategory="ROADS",
                    coordinates={"latitude": 25.4853, "longitude": 82.8124},
                )
            ],
            timeline=TimelineInput(
                sanctionDate=date(2024, 4, 15),
                stipulatedCompletionDate=date(2024, 11, 30),
                evaluationDate=date(2024, 10, 15),
            ),
            reportedContractorRecord=ReportedContractorRecordInput(
                contractorRef="CON-IMP-1",
                reportedActiveConcurrentProjects=2,
                historicalAverageDelayDays=10.0,
                recordedDefectNotices=0,
            ),
            photoEvidence=[
                PhotoEvidenceInput(
                    evidenceRef="PH-IMP-01",
                    capturedAt=datetime(2024, 10, 10, 11, 0, tzinfo=timezone.utc),
                    coordinates={"latitude": 25.4851, "longitude": 82.8122},
                    hasExif=True,
                    claimedStage="FINISHING",
                    pHash="a1b2c3d4e5f60718",
                )
            ],
        )
        res = run_assessment(req)
        self.assertIsNotNone(res.assessmentSummary.verificationPriorityScore)
        self.assertIsNotNone(res.assessmentSummary.dataCompletenessIndex)
        self.assertGreaterEqual(res.assessmentSummary.dataCompletenessIndex, 0.60)
        for eng in [
            res.engineResults.costAnomaly,
            res.engineResults.duplicateRisk,
            res.engineResults.delayRisk,
            res.engineResults.progressSpendDivergence,
            res.engineResults.visualEvidence,
        ]:
            self.assertEqual(eng.status, "EVALUATED")
            self.assertIsNotNone(eng.executionDurationMs)
            self.assertEqual(eng.reviewerDecision, "PENDING_REVIEW")


if __name__ == "__main__":
    unittest.main()
