import { apiClient } from './client';

export interface IncidentGroupItem {
  id: string;
  incidentKey: string;
  category: string;
  state: string;
  district: string;
  blockTaluka?: string | null;
  villageLocality: string;
  latitude?: number | null;
  longitude?: number | null;
  geoConfidence: string;
  firstReportedAt: string;
  lastReportedAt: string;
  reportCount: number;
  grievanceRefs: string[];
  repairRecorded: boolean;
  latestRepairAt?: string | null;
  fieldVerificationStatus?: string | null;
}

export interface HotspotAssessmentItem {
  id: string;
  hotspotKey: string;
  state: string;
  district: string;
  blockTaluka?: string | null;
  villageLocality: string;
  category: string;
  latitude?: number | null;
  longitude?: number | null;
  geoConfidence: string;
  distinctIncidentCount: number;
  totalReportCount: number;
  incidentIds: string[];
  supportingGrievanceRefs: string[];
  incidentDates: string[];
  earlierRepairDates: string[];
  fieldVerificationStatuses: string[];
  patternSummary: string;
  rootCauseHypothesis: string;
  supportingEvidenceSummary: string;
  missingInfoUncertainty: string;
  evidenceStrength: string;
  recommendedInspection: string;
  recommendationReason: string;
  reviewStatus: string;
  reviewedByActor?: string | null;
  reviewedByRole?: string | null;
  reviewerNotes?: string | null;
  reviewedAt?: string | null;
}

export interface HotspotAnalysisSummary {
  incidentGroups: IncidentGroupItem[];
  recurringHotspots: HotspotAssessmentItem[];
}

export const fetchHotspots = async (): Promise<HotspotAnalysisSummary> => {
  const res = await apiClient.get<HotspotAnalysisSummary>('/analytics/hotspots');
  return res.data;
};

export const runHotspotAnalysis = async (): Promise<HotspotAnalysisSummary> => {
  const res = await apiClient.post<HotspotAnalysisSummary>('/analytics/hotspots/analyze');
  return res.data;
};

export const reviewHotspotRecommendation = async (
  hotspotId: string,
  decision: 'ACCEPTED_FOR_INSPECTION' | 'REJECTED' | 'ADDITIONAL_EVIDENCE_REQUESTED' | 'INSPECTION_COMPLETED',
  notes?: string
): Promise<HotspotAssessmentItem> => {
  const res = await apiClient.post<HotspotAssessmentItem>(
    `/analytics/hotspots/${encodeURIComponent(hotspotId)}/review`,
    { decision, notes }
  );
  return res.data;
};

export const fetchHotspotSyntheticDemo = async (): Promise<any> => {
  const res = await apiClient.get('/analytics/hotspots/demo/synthetic-cases');
  return res.data;
};
