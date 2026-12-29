import { apiClient } from './client';

export interface EscalationEventItem {
  id: string;
  requestId: string;
  referenceId: string;
  previousOwner?: string | null;
  newOwner: string;
  previousLevel: string;
  newLevel: string;
  triggerType: string;
  triggerReason: string;
  previousDeadline?: string | null;
  newDeadline?: string | null;
  triggeredAt: string;
  actor: string;
  notificationStatus: string;
  humanReviewStatus: string;
}

export interface EscalationTimelineDto {
  requestId: string;
  referenceId: string;
  status: string;
  createdAt: string;
  reopenedAt?: string | null;
  currentEscalationTier: string;
  escalationLevel: number;
  currentOwnerRef?: string | null;
  currentOwnerRole?: string | null;
  currentDeadline?: string | null;
  humanInterventionRequired: boolean;
  humanInterventionReason?: string | null;
  events: EscalationEventItem[];
}

export const disputeAndReopenComplaint = async (
  referenceId: string,
  disputeReason: string,
  citizenToken?: string | null,
  trackingToken?: string | null,
  idempotencyKey?: string
): Promise<EscalationTimelineDto> => {
  const headers: Record<string, string> = {};
  if (citizenToken) headers['X-Citizen-Token'] = citizenToken;
  const res = await apiClient.post<EscalationTimelineDto>(
    `/public/citizen/requests/${encodeURIComponent(referenceId)}/dispute-reopen`,
    {
      trackingToken: trackingToken || undefined,
      disputeReason,
      idempotencyKey: idempotencyKey || `ui-disp-${referenceId}-${Date.now()}`,
    },
    { headers }
  );
  return res.data;
};

export const fetchCitizenEscalationTimeline = async (
  referenceId: string,
  citizenToken?: string | null,
  trackingToken?: string | null
): Promise<EscalationTimelineDto> => {
  const headers: Record<string, string> = {};
  if (citizenToken) headers['X-Citizen-Token'] = citizenToken;
  if (trackingToken) headers['X-Tracking-Token'] = trackingToken;
  const res = await apiClient.get<EscalationTimelineDto>(
    `/public/citizen/requests/${encodeURIComponent(referenceId)}/escalation-timeline`,
    { headers }
  );
  return res.data;
};

export const fetchHumanInterventionCases = async (): Promise<EscalationTimelineDto[]> => {
  const res = await apiClient.get<EscalationTimelineDto[]>('/citizen/requests/escalations/human-intervention');
  return res.data;
};

export const runMissedDeadlineCheck = async (): Promise<{ escalatedCount: number }> => {
  const res = await apiClient.post<{ escalatedCount: number }>('/citizen/requests/escalations/run-check');
  return res.data;
};

export const fetchSimulatedClockDemo = async (): Promise<any> => {
  const res = await apiClient.get('/citizen/requests/escalations/demo/simulated-clock');
  return res.data;
};
