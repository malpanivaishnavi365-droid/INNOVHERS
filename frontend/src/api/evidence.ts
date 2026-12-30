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

export interface RequestPhotoMetaItem {
  id: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
  gpsAvailable: boolean;
  latitude?: number | null;
  longitude?: number | null;
  gpsAccuracyMeters?: number | null;
  gpsNotice?: string | null;
  evidencePhase?: string | null;
  capturedAt?: string | null;
}

export const fetchRequestPhotos = async (referenceId: string): Promise<RequestPhotoMetaItem[]> => {
  const res = await apiClient.get<RequestPhotoMetaItem[]>(`/citizen/requests/${encodeURIComponent(referenceId)}/photos`);
  return res.data;
};

export const fetchGovernmentPhotoBlobUrl = async (referenceId: string, photoId: string): Promise<string> => {
  const res = await apiClient.get<Blob>(`/citizen/requests/${encodeURIComponent(referenceId)}/photos/${encodeURIComponent(photoId)}/content`, {
    responseType: 'blob',
  });
  return URL.createObjectURL(res.data);
};

export const compareAssignmentEvidence = async (assignmentId: string): Promise<EvidenceAssessmentItem> => {
  const res = await apiClient.post<EvidenceAssessmentItem>(`/routing/evidence/assignments/${encodeURIComponent(assignmentId)}/compare`);
  return res.data;
};

export const compareRequestEvidence = async (referenceId: string): Promise<EvidenceAssessmentItem> => {
  const res = await apiClient.post<EvidenceAssessmentItem>(`/routing/evidence/requests/${encodeURIComponent(referenceId)}/compare`);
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
