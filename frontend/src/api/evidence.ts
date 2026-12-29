import { apiClient } from './client';

export interface PhotoSummaryItem {
  id: string;
  fileName: string;
  evidencePhase: string;
  latitude?: number | null;
  longitude?: number | null;
  gpsAvailable: boolean;
  capturedAt?: string | null;
  exifTimestampPresent: boolean;
  perceptualHash?: string | null;
  blurScore?: number | null;
  brightnessScore?: number | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
}

export interface EvidenceAssessmentItem {
  id: string;
  referenceId: string;
  overallStatus: string;
  visualComparisonStatus: string;
  duplicateReuseStatus: string;
  croppedCopyStatus: string;
  locationConsistencyStatus: string;
  timestampConsistencyStatus: string;
  imageQualityStatus: string;
  visualChangeSummary: string;
  matchedChecks: string[];
  concernChecks: string[];
  missingMetadata: string[];
  explanation: string;
  additionalEvidenceRequested: boolean;
  humanReviewRequired: boolean;
  reviewerDecision: string;
  reviewerActor?: string | null;
  reviewerNotes?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  beforePhoto?: PhotoSummaryItem | null;
  afterPhoto?: PhotoSummaryItem | null;
}

export const compareAssignmentEvidence = async (assignmentId: string): Promise<EvidenceAssessmentItem> => {
  const res = await apiClient.post<EvidenceAssessmentItem>(`/routing/evidence/assignments/${encodeURIComponent(assignmentId)}/compare`);
  return res.data;
};

export const fetchRequestEvidenceAssessments = async (referenceId: string): Promise<EvidenceAssessmentItem[]> => {
  const res = await apiClient.get<EvidenceAssessmentItem[]>(`/routing/evidence/requests/${encodeURIComponent(referenceId)}/assessments`);
  return res.data;
};

export const submitEvidenceReviewDecision = async (
  assessmentId: string,
  decision: 'APPROVED' | 'REJECTED' | 'ADDITIONAL_EVIDENCE_REQUESTED',
  notes?: string
): Promise<EvidenceAssessmentItem> => {
  const res = await apiClient.post<EvidenceAssessmentItem>(`/routing/evidence/assessments/${encodeURIComponent(assessmentId)}/decision`, {
    decision,
    notes,
  });
  return res.data;
};
