import { apiClient } from './client';

export interface RowValidationErrorDto {
  rowNumber: number;
  fieldName: string | null;
  errorCode: string;
  errorMessage: string;
  rawRowPreview: string;
}

export interface ImportPreviewResponse {
  fileFormat: string;
  fileChecksum: string;
  duplicateFileDetected: boolean;
  existingBatchId: string | null;
  detectedHeaders: string[];
  appliedMapping: Record<string, string>;
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  missingEngineDependencies: string[];
  errors: RowValidationErrorDto[];
  sampleNormalizedRows: Record<string, string>[];
}

export interface ImportCommitResponse {
  batchId: string;
  batchReference: string;
  status: string;
  fileChecksum: string;
  importedCount: number;
  skippedDuplicates: number;
  errorCount: number;
  missingEngineDependencies: string[];
}

export interface ImportBatchSummaryDto {
  batchId: string;
  batchReference: string;
  sourceSystem: string;
  fileFormat: string;
  fileChecksum: string;
  status: string;
  recordsCount: number;
  importedBy: string;
  startedAt: string;
  completedAt: string | null;
  rolledBackAt: string | null;
}

export const TARGET_NIRIKSHAN_FIELDS = [
  { value: '', label: '-- Ignore Column --' },
  { value: 'workCode', label: 'Work Code (Required)' },
  { value: 'title', label: 'Project Title (Required)' },
  { value: 'workCategory', label: 'Work Category / Sector (Required)' },
  { value: 'district', label: 'District (Required)' },
  { value: 'state', label: 'State (Required)' },
  { value: 'blockTehsil', label: 'Block / Tehsil' },
  { value: 'villageTown', label: 'Village / Town' },
  { value: 'description', label: 'Work Description' },
  { value: 'estimatedCost', label: 'Estimated Cost (INR)' },
  { value: 'sanctionedAmount', label: 'Sanctioned Amount (INR)' },
  { value: 'cumulativeExpenditure', label: 'Cumulative Expenditure (INR)' },
  { value: 'reportedPhysicalProgressPct', label: 'Physical Progress (%)' },
  { value: 'latitude', label: 'Latitude (WGS-84)' },
  { value: 'longitude', label: 'Longitude (WGS-84)' },
  { value: 'implementingAgencyName', label: 'Implementing Agency' },
  { value: 'contractorName', label: 'Contractor Name' },
  { value: 'workOrderRef', label: 'Work Order Ref' },
  { value: 'mbNumber', label: 'Measurement Book (MB) Ref' },
  { value: 'billNumber', label: 'Bill / Voucher Ref' },
  { value: 'grievanceRef', label: 'Grievance Reference' },
];

export const previewDatasetImport = async (
  file: File,
  mapping: Record<string, string>
): Promise<ImportPreviewResponse> => {
  const form = new FormData();
  form.append('file', file);
  if (Object.keys(mapping).length > 0) {
    form.append('mappingJson', JSON.stringify(mapping));
  }
  const res = await apiClient.post<ImportPreviewResponse>('/imports/preview', form, {
    headers: { 'Content-Type': undefined as unknown as string },
  });
  return res.data;
};

export const commitDatasetImport = async (
  file: File,
  sourceSystem: string,
  mapping: Record<string, string>
): Promise<ImportCommitResponse> => {
  const form = new FormData();
  form.append('file', file);
  form.append('sourceSystem', sourceSystem || 'EXTERNAL_DATASET_UPLOAD');
  if (Object.keys(mapping).length > 0) {
    form.append('mappingJson', JSON.stringify(mapping));
  }
  const res = await apiClient.post<ImportCommitResponse>('/imports/commit', form, {
    headers: { 'Content-Type': undefined as unknown as string },
  });
  return res.data;
};

export const listImportBatches = async (): Promise<ImportBatchSummaryDto[]> => {
  const res = await apiClient.get<ImportBatchSummaryDto[]>('/imports/batches');
  return res.data;
};

export const getImportBatchErrors = async (batchId: string): Promise<RowValidationErrorDto[]> => {
  const res = await apiClient.get<RowValidationErrorDto[]>(`/imports/batches/${batchId}/errors`);
  return res.data;
};

export const rollbackImportBatch = async (batchId: string): Promise<ImportBatchSummaryDto> => {
  const res = await apiClient.post<ImportBatchSummaryDto>(`/imports/batches/${batchId}/rollback`);
  return res.data;
};

export interface LocationImportResult {
  batchId: string;
  batchReference: string;
  status: string;
  fileChecksum: string;
  importedCount: number;
  skippedDuplicates: number;
  errorCount: number;
  errors: string[];
}

export const commitLocationImport = async (
  file: File,
  sourceSystem: string,
  mapping: Record<string, string>
): Promise<LocationImportResult> => {
  const form = new FormData();
  form.append('file', file);
  form.append('sourceSystem', sourceSystem || 'ADMIN_MASTER_UPLOAD');
  if (Object.keys(mapping).length > 0) {
    form.append('mappingJson', JSON.stringify(mapping));
  }
  const res = await apiClient.post<LocationImportResult>('/imports/locations/commit', form, {
    headers: { 'Content-Type': undefined as unknown as string },
  });
  return res.data;
};

export const rollbackLocationBatch = async (batchId: string): Promise<{ status: string; batchId: string }> => {
  const res = await apiClient.post<{ status: string; batchId: string }>(
    `/imports/locations/batches/${batchId}/rollback`
  );
  return res.data;
};
