import { apiClient } from './client';

export interface PolicyDepartmentRule {
  departmentId: string;
  departmentName: string;
  serviceScope?: string;
  jurisdictionType?: string;
  jurisdictionMapping?: string;
  contactEmailDemo?: string;
  contactChannel?: string;
  mockWebhookId?: string;
  isRealContact?: boolean;
  notes?: string;
}

export interface PolicyCategoryRule {
  categoryId: string;
  categoryName: string;
  subcategory: string;
  responsibleDepartmentId: string;
  responsibleDepartment?: string;
  defaultAssignee?: string;
  slaDays: number;
  sensitive: boolean;
  identityHiding: boolean;
  defaultPriority: string;
  autoResolutionAllowed: boolean;
  policyNote?: string;
  requiredFields?: string;
  evidenceMode?: string | null;
  escalationHours?: string | null;
}

export interface PolicyLocalRule {
  categoryId: string;
  taluka: string;
  departmentId: string;
  slaDays: number;
  requireReview: boolean;
}

export interface PolicyFieldDefinition {
  fieldId: string;
  prompt: string;
  type: string;
  constraint?: string;
}

export interface PolicySnapshotPayload {
  requestedVersionId?: string;
  sourceOrigin?: string;
  notes?: string;
  departments: PolicyDepartmentRule[];
  categories: PolicyCategoryRule[];
  localRules: PolicyLocalRule[];
  fields: PolicyFieldDefinition[];
}

export interface PolicyValidationError {
  file: string;
  rowNumber: number;
  recordKey: string;
  cause: string;
}

export interface PolicyValidationResult {
  versionId: string;
  valid: boolean;
  status: string;
  departmentsCount: number;
  categoriesCount: number;
  localRulesCount: number;
  fieldsCount: number;
  errors: PolicyValidationError[];
}

export interface PolicyVersionSummary {
  versionId: string;
  versionNumber: number;
  status: string;
  sourceOrigin: string;
  checksumSha256: string;
  departmentsCount: number;
  categoriesCount: number;
  localRulesCount: number;
  fieldsCount: number;
  notes?: string | null;
  createdBy: string;
  createdAt: string;
  validatedAt?: string | null;
  publishedBy?: string | null;
  publishedAt?: string | null;
  supersededAt?: string | null;
  rolledBackFromVersion?: string | null;
}

export interface PolicyVersionDetail {
  summary: PolicyVersionSummary;
  snapshot: PolicySnapshotPayload;
  validationReport?: PolicyValidationResult | null;
}

export interface PolicyAuditEvent {
  id: string;
  versionId: string;
  action: string;
  actorId: string;
  actorRole: string;
  previousActiveVersion?: string | null;
  newActiveVersion?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface EffectivePolicyDecision {
  policyVersionId: string;
  categoryId: string;
  categoryName: string;
  subcategory: string;
  departmentId: string;
  departmentName: string;
  dutyOfficer: string;
  mockWebhookId?: string | null;
  slaDays: number;
  dueDate: string;
  sensitive: boolean;
  identityHiding: boolean;
  humanReviewRequired: boolean;
  autoResolutionAllowed: boolean;
  evidenceMode: string;
  escalationHours: string;
  requiredFields: string[];
  missingOrInvalidFields: string[];
  localRuleMatched: boolean;
}

export const fetchActivePolicy = async (): Promise<PolicyVersionDetail> => {
  const res = await apiClient.get<PolicyVersionDetail>('/admin/policies/active');
  return res.data;
};

export const fetchPolicyVersions = async (): Promise<PolicyVersionSummary[]> => {
  const res = await apiClient.get<PolicyVersionSummary[]>('/admin/policies/versions');
  return res.data;
};

export const fetchPolicyVersionDetail = async (versionId: string): Promise<PolicyVersionDetail> => {
  const res = await apiClient.get<PolicyVersionDetail>(`/admin/policies/versions/${encodeURIComponent(versionId)}`);
  return res.data;
};

export const createPolicyDraft = async (payload: PolicySnapshotPayload): Promise<PolicyVersionDetail> => {
  const res = await apiClient.post<PolicyVersionDetail>('/admin/policies/drafts', payload);
  return res.data;
};

export const updatePolicyDraft = async (versionId: string, payload: PolicySnapshotPayload): Promise<PolicyVersionDetail> => {
  const res = await apiClient.put<PolicyVersionDetail>(`/admin/policies/drafts/${encodeURIComponent(versionId)}`, payload);
  return res.data;
};

export const validatePolicyVersion = async (versionId: string): Promise<PolicyValidationResult> => {
  const res = await apiClient.post<PolicyValidationResult>(`/admin/policies/versions/${encodeURIComponent(versionId)}/validate`);
  return res.data;
};

export const publishPolicyVersion = async (versionId: string): Promise<PolicyVersionDetail> => {
  const res = await apiClient.post<PolicyVersionDetail>(`/admin/policies/versions/${encodeURIComponent(versionId)}/publish`);
  return res.data;
};

export const rollbackPolicyVersion = async (versionId: string): Promise<PolicyVersionDetail> => {
  const res = await apiClient.post<PolicyVersionDetail>(`/admin/policies/versions/${encodeURIComponent(versionId)}/rollback`);
  return res.data;
};

export const importPolicyCsvBundle = async (formData: FormData): Promise<any> => {
  const res = await apiClient.post('/admin/policies/import-csv', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
};

export const evaluateEffectivePolicy = async (params: {
  categoryId: string;
  taluka?: string;
  submittedOn?: string;
  answersJson?: string;
}): Promise<EffectivePolicyDecision> => {
  const res = await apiClient.post<EffectivePolicyDecision>('/admin/policies/evaluate', params);
  return res.data;
};

export const fetchPolicyAudit = async (versionId?: string): Promise<PolicyAuditEvent[]> => {
  const res = await apiClient.get<PolicyAuditEvent[]>('/admin/policies/audit', {
    params: versionId ? { versionId } : undefined,
  });
  return res.data;
};
