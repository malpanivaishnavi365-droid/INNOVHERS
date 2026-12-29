import { apiClient } from './client';

export interface RowQualityError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface BulkPreviewDto {
  fileName: string;
  fileFormat: string;
  fileChecksum: string;
  fileSizeBytes: number;
  detectedHeaders: string[];
  suggestedMapping: Record<string, string>;
  totalRecords: number;
  validRecords: number;
  invalidRecords: number;
  duplicateIdsCount: number;
  missingColumns: string[];
  errors: RowQualityError[];
  normalizedPreviewRows: Record<string, unknown>[];
}

export interface BulkEngineFindingDto {
  engineName: string;
  findingCategory: string;
  explanation: string;
  supportingInputs: Record<string, unknown>;
  evidenceRefs: string;
  confidence: number | null;
  recommendedAction: string;
}

export interface BulkProjectAssessmentDto {
  workCode: string;
  title: string;
  district: string;
  state: string;
  workCategory: string;
  verificationStatus: string;
  verificationPriorityScore: number | null;
  dataCompletenessIndex: number | null;
  priority?: string;
  assignedDepartment?: string;
  assignedInspector?: string;
  assignmentReason?: string;
  engineStatuses: Record<string, string>;
  findings: BulkEngineFindingDto[];
}

export interface BulkAssessmentResponse {
  datasetName: string;
  sandboxMode: boolean;
  totalProcessed: number;
  noAnomalyCount: number;
  potentialAnomalyCount: number;
  duplicateSuspectedCount: number;
  delayRiskCount: number;
  progressMismatchCount: number;
  visualMismatchCount: number;
  insufficientDataCount: number;
  humanReviewCount: number;
  disclaimer: string;
  results: BulkProjectAssessmentDto[];
}

export interface CitizenDemoVerificationResponse {
  sandboxMode: boolean;
  notice: string;
  preview: BulkPreviewDto;
  verification: BulkAssessmentResponse;
}

export interface BulkVerificationJobDto {
  id: string;
  jobReference: string;
  batchId: string | null;
  sourceSystem: string;
  fileName: string;
  fileFormat: string;
  fileChecksum: string;
  sandboxDemo: boolean;
  status: string;
  totalRecords: number;
  eligibleRecords: number;
  processedRecords: number;
  noAnomalyCount: number;
  anomalyCount: number;
  duplicateGroupCount: number;
  delayRiskCount: number;
  progressMismatchCount: number;
  visualMismatchCount: number;
  insufficientDataCount: number;
  humanReviewCount: number;
  createdBy: string;
  createdRole: string;
  startedAt: string;
  completedAt: string | null;
  errorSummary: string | null;
}

export interface BulkVerificationResultDto {
  id: string;
  jobId: string;
  projectId: string | null;
  workCode: string;
  projectTitle: string;
  district: string;
  state: string;
  workCategory: string;
  verificationStatus: string;
  verificationPriorityScore: number | null;
  dataCompletenessIndex: number | null;
  findingsCount: number;
  findingsJson: string;
  engineStatusesJson: string;
  reviewStatus: string;
  reviewedBy: string | null;
  reviewerRemarks: string | null;
  assignedInspectorRef: string | null;
  reviewedAt: string | null;
}

export const BULK_TARGET_FIELDS = [
  { value: '', label: '-- Ignore Column --' },
  { value: 'workCode', label: 'Project ID / Work Code' },
  { value: 'title', label: 'Project Name / Title' },
  { value: 'workCategory', label: 'Work Category' },
  { value: 'state', label: 'State' },
  { value: 'district', label: 'District' },
  { value: 'blockTehsil', label: 'Block / Taluka' },
  { value: 'villageTown', label: 'Village / Town' },
  { value: 'sanctionedAmount', label: 'Sanctioned Cost' },
  { value: 'releasedAmount', label: 'Released Amount' },
  { value: 'cumulativeExpenditure', label: 'Expenditure' },
  { value: 'startDate', label: 'Start Date' },
  { value: 'expectedCompletionDate', label: 'Expected Completion Date' },
  { value: 'actualCompletionDate', label: 'Actual Completion Date' },
  { value: 'reportedPhysicalProgressPct', label: 'Reported Progress (%)' },
  { value: 'latitude', label: 'Latitude' },
  { value: 'longitude', label: 'Longitude' },
  { value: 'contractorRef', label: 'Contractor / Agency Ref' },
  { value: 'photoRefs', label: 'Before/During/After Photo Refs' },
  { value: 'photoPHash', label: 'Photo Perceptual Hash' },
  { value: 'photoLatitude', label: 'Photo EXIF Latitude' },
  { value: 'photoLongitude', label: 'Photo EXIF Longitude' },
  { value: 'status', label: 'Project Status' },
];

export function getSampleDatasetUrl(): string {
  const base = (apiClient.defaults.baseURL || '/api/v1').replace(/\/$/, '');
  return `${base}/public/ai-lab/sample-dataset.csv`;
}

export async function previewCitizenDemoDataset(
  file: File,
  mapping?: Record<string, string>,
  onProgress?: (pct: number) => void,
): Promise<BulkPreviewDto> {
  const form = new FormData();
  form.append('file', file);
  if (mapping && Object.keys(mapping).length > 0) {
    form.append('mappingJson', JSON.stringify(mapping));
  }
  const res = await apiClient.post<BulkPreviewDto>('/public/ai-lab/preview', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (e) => {
      if (e.total && onProgress) onProgress(Math.round((e.loaded * 100) / e.total));
    },
  });
  return res.data;
}

export interface ActiveSevenDayBatchDto {
  batchId?: string;
  batchCode?: string;
  fileName?: string;
  status: string;
  recordCount: number;
  periodStart?: string;
  periodEnd?: string;
  daysRemaining?: number;
  sanitizedCsv?: string;
}

export interface VerifyActiveBatchResponse extends CitizenDemoVerificationResponse {
  batchCode?: string;
  nextBatchCode?: string;
  batchStatus?: string;
  routedCount?: number;
  departmentBreakdown?: Record<string, number>;
  routedItems?: Array<{
    referenceId: string;
    aiCategory?: string;
    aiRecommendedDepartment?: string;
    routedInspectorRef?: string;
    routingStatus?: string;
    routingReason?: string;
  }>;
}

export async function fetchActiveSevenDayBatch(): Promise<ActiveSevenDayBatchDto> {
  const res = await apiClient.get<ActiveSevenDayBatchDto>('/public/ai-lab/active-batch');
  return res.data;
}

export async function verifyActiveSevenDayBatch(): Promise<VerifyActiveBatchResponse> {
  const res = await apiClient.post<VerifyActiveBatchResponse>('/public/ai-lab/verify-active-batch');
  return res.data;
}

export async function runCitizenDemoVerification(
  file: File,
  mapping?: Record<string, string>,
): Promise<CitizenDemoVerificationResponse> {
  const form = new FormData();
  form.append('file', file);
  if (mapping && Object.keys(mapping).length > 0) {
    form.append('mappingJson', JSON.stringify(mapping));
  }
  const res = await apiClient.post<CitizenDemoVerificationResponse>('/public/ai-lab/verify-demo', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

export async function startGovernmentBulkJob(
  file: File,
  sourceSystem: string,
  mapping?: Record<string, string>,
  onProgress?: (pct: number) => void,
): Promise<BulkVerificationJobDto> {
  const form = new FormData();
  form.append('file', file);
  form.append('sourceSystem', sourceSystem);
  if (mapping && Object.keys(mapping).length > 0) {
    form.append('mappingJson', JSON.stringify(mapping));
  }
  const res = await apiClient.post<BulkVerificationJobDto>('/bulk-verification/jobs', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (e) => {
      if (e.total && onProgress) onProgress(Math.round((e.loaded * 100) / e.total));
    },
  });
  return res.data;
}

export async function listGovernmentBulkJobs(): Promise<BulkVerificationJobDto[]> {
  const res = await apiClient.get<BulkVerificationJobDto[]>('/bulk-verification/jobs');
  return res.data;
}

export async function getGovernmentJobResults(jobId: string): Promise<BulkVerificationResultDto[]> {
  const res = await apiClient.get<BulkVerificationResultDto[]>(`/bulk-verification/jobs/${jobId}/results`);
  return res.data;
}

export async function reviewBulkResult(
  resultId: string,
  decision: 'CONFIRMED' | 'REJECTED' | 'FURTHER_INVESTIGATION' | 'FIELD_VERIFICATION_REQUESTED',
  remarks: string,
): Promise<BulkVerificationResultDto> {
  const res = await apiClient.post<BulkVerificationResultDto>(`/bulk-verification/results/${resultId}/review`, {
    decision,
    remarks,
  });
  return res.data;
}

export async function downloadBulkReportBlob(jobId: string, format: 'csv' | 'pdf', mode: 'projects' | 'district' | 'engine' = 'projects'): Promise<Blob> {
  const url = format === 'pdf'
    ? `/bulk-verification/jobs/${jobId}/export/pdf`
    : `/bulk-verification/jobs/${jobId}/export/csv?mode=${mode}`;
  const res = await apiClient.get(url, { responseType: 'blob' });
  return res.data;
}
