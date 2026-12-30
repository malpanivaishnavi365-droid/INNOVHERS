import { apiClient } from './client';
import type { AssessmentResponse } from '../types/assessment';

export interface PrototypeSampleMeta {
  sampleId: string;
  workCode: string;
  title: string;
  category: string;
  district: string;
  state: string;
  sanctionedAmountInr: number;
  cumulativeExpenditureInr: number;
  physicalProgressPct: number;
  evidenceCondition: string;
  syntheticLabel: string;
  evidenceItems: string[];
}

export interface PrototypeRunOverrides {
  costMultiplier?: number;
  physicalProgressPct?: number;
  financialSpentPct?: number;
  includeDuplicateCandidate?: boolean;
  includeReusedPhoto?: boolean;
  includeEvidence?: boolean;
}

export type PrototypeAssessmentPayload = AssessmentResponse;

export interface PrototypeRunResult {
  sample: PrototypeSampleMeta;
  assessment: PrototypeAssessmentPayload;
  evaluatedAt: string;
}

export interface PrototypeDossierDto {
  sample: PrototypeSampleMeta;
  inputPayload: Record<string, unknown>;
  assessment: PrototypeAssessmentPayload | null;
  disclaimer: string;
}

export const fetchPrototypeSamples = async (): Promise<PrototypeSampleMeta[]> => {
  const res = await apiClient.get<PrototypeSampleMeta[]>('/admin/prototype/verification/samples');
  return res.data;
};

export const runPrototypeSample = async (
  sampleId: string,
  overrides?: PrototypeRunOverrides
): Promise<PrototypeRunResult> => {
  const res = await apiClient.post<PrototypeRunResult>(
    `/admin/prototype/verification/samples/${encodeURIComponent(sampleId)}/run`,
    overrides || {}
  );
  return res.data;
};

export const runAllPrototypeSamples = async (): Promise<PrototypeRunResult[]> => {
  const res = await apiClient.post<PrototypeRunResult[]>('/admin/prototype/verification/run-all', {}, { timeout: 60000 });
  return res.data;
};

export const fetchPrototypeDossier = async (sampleId: string): Promise<PrototypeDossierDto> => {
  const res = await apiClient.get<PrototypeDossierDto>(
    `/admin/prototype/verification/samples/${encodeURIComponent(sampleId)}/dossier`
  );
  return res.data;
};
