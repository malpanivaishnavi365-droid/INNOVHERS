import { apiClient } from './client';

export interface DepartmentDependencyItem {
  id: string;
  departmentCode: string;
  dependencyRole: string;
  status: string;
  assignedAuthorityRef?: string | null;
  dependencyReason: string;
  createdBy: string;
  createdAt: string;
  resolvedAt?: string | null;
  dueAt?: string | null;
  dependsOnDepartmentCode?: string | null;
  blockedByPrerequisite?: boolean;
  executionState?: 'READY' | 'WAITING_ON_PREREQUISITE' | 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED' | string;
}

export interface DepartmentHandoffItem {
  id: string;
  hopNumber: number;
  fromDepartmentCode: string;
  toDepartmentCode: string;
  reason: string;
  status: string;
  loopDetected: boolean;
  initiatedBy: string;
  initiatedRole: string;
  approvedBy?: string | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface CoordinationSummary {
  referenceId: string;
  primaryDepartmentCode?: string | null;
  grievanceStatus: string;
  handoffCount: number;
  handoffLoopDetected: boolean;
  dependencies: DepartmentDependencyItem[];
  handoffs: DepartmentHandoffItem[];
}

export interface HandoffResult {
  handoffId: string;
  referenceId: string;
  hopNumber: number;
  fromDepartmentCode: string;
  toDepartmentCode: string;
  status: string;
  loopDetected: boolean;
  message: string;
}

export const fetchCoordinationSummary = async (referenceId: string): Promise<CoordinationSummary> => {
  const res = await apiClient.get<CoordinationSummary>(`/routing/coordination/${encodeURIComponent(referenceId)}`);
  return res.data;
};

export const registerDepartmentDependencies = async (
  referenceId: string,
  payload: {
    primaryDepartmentCode?: string;
    supportingDepartmentCodes: string[];
    reason: string;
    dueAt?: string;
    dependsOnDepartmentCode?: string;
  }
): Promise<CoordinationSummary> => {
  const res = await apiClient.post<CoordinationSummary>(
    `/routing/coordination/${encodeURIComponent(referenceId)}/dependencies`,
    payload
  );
  return res.data;
};

export const executeDepartmentHandoff = async (
  referenceId: string,
  payload: { toDepartmentCode: string; reason: string; overrideLoop?: boolean }
): Promise<HandoffResult> => {
  const res = await apiClient.post<HandoffResult>(
    `/routing/coordination/${encodeURIComponent(referenceId)}/handoffs`,
    { ...payload, overrideLoop: Boolean(payload.overrideLoop) }
  );
  return res.data;
};

export const updateDepartmentDependencyStatus = async (
  referenceId: string,
  departmentCode: string,
  status: string,
  options?: { dueAt?: string; dependsOnDepartmentCode?: string }
): Promise<CoordinationSummary> => {
  const res = await apiClient.patch<CoordinationSummary>(
    `/routing/coordination/${encodeURIComponent(referenceId)}/dependencies/${encodeURIComponent(departmentCode)}`,
    { status, ...options }
  );
  return res.data;
};
