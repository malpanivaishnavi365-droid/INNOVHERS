import { apiClient } from './client';

export interface CitizenDraftDto {
  id: string;
  title?: string | null;
  category?: string | null;
  categoryId?: string | null;
  subcategory?: string | null;
  state?: string | null;
  district?: string | null;
  blockTaluka?: string | null;
  gramPanchayat?: string | null;
  villageLocality?: string | null;
  description?: string | null;
  reasonForNeed?: string | null;
  estimatedPeopleAffected?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  answersJson?: string | null;
  attachmentMetaJson?: string | null;
  draftStatus: string;
  clientSubmissionId?: string | null;
  lastSavedAt: string;
  updatedAt: string;
}

export interface CitizenFollowupItem {
  id: string;
  requestId: string;
  referenceId: string;
  requestedByActor: string;
  requestedByRole: string;
  reason: string;
  requestDate: string;
  reminderDueAt: string;
  responseDeadlineAt: string;
  reminderSentAt?: string | null;
  reminderCount: number;
  responseStatus: string;
  citizenResponseText?: string | null;
  citizenRespondedAt?: string | null;
  escalatedForAttention: boolean;
  escalationReason?: string | null;
  escalatedAt?: string | null;
  complaintStatus: string;
  priorityLevel: string;
  confidential: boolean;
}

export const fetchMyDrafts = async (citizenToken: string): Promise<CitizenDraftDto[]> => {
  const res = await apiClient.get<CitizenDraftDto[]>('/public/citizen/drafts', {
    headers: { 'X-Citizen-Token': citizenToken },
  });
  return res.data;
};

export const saveMyDraft = async (
  citizenToken: string,
  payload: Partial<CitizenDraftDto>
): Promise<CitizenDraftDto> => {
  const res = await apiClient.post<CitizenDraftDto>('/public/citizen/drafts', payload, {
    headers: { 'X-Citizen-Token': citizenToken },
  });
  return res.data;
};

export const deleteMyDraft = async (citizenToken: string, draftId: string): Promise<void> => {
  await apiClient.delete(`/public/citizen/drafts/${encodeURIComponent(draftId)}`, {
    headers: { 'X-Citizen-Token': citizenToken },
  });
};

export const fetchCitizenFollowups = async (
  referenceId: string,
  citizenToken?: string | null,
  trackingToken?: string | null
): Promise<CitizenFollowupItem[]> => {
  const headers: Record<string, string> = {};
  if (citizenToken) headers['X-Citizen-Token'] = citizenToken;
  if (trackingToken) headers['X-Tracking-Token'] = trackingToken;
  const res = await apiClient.get<CitizenFollowupItem[]>(
    `/public/citizen/requests/${encodeURIComponent(referenceId)}/followups`,
    { headers }
  );
  return res.data;
};

export const submitCitizenFollowupReply = async (
  referenceId: string,
  responseText: string,
  citizenToken?: string | null,
  trackingToken?: string | null
): Promise<CitizenFollowupItem> => {
  const headers: Record<string, string> = {};
  if (citizenToken) headers['X-Citizen-Token'] = citizenToken;
  const res = await apiClient.post<CitizenFollowupItem>(
    `/public/citizen/requests/${encodeURIComponent(referenceId)}/followup-reply`,
    { trackingToken: trackingToken || undefined, responseText },
    { headers }
  );
  return res.data;
};

export const createOfficerFollowup = async (
  referenceId: string,
  reason: string,
  reminderHours = 24,
  deadlineHours = 72
): Promise<CitizenFollowupItem> => {
  const res = await apiClient.post<CitizenFollowupItem>(
    `/citizen/requests/${encodeURIComponent(referenceId)}/followup-requests`,
    { reason, reminderHours, deadlineHours }
  );
  return res.data;
};

export const fetchPendingAttentionFollowups = async (): Promise<CitizenFollowupItem[]> => {
  const res = await apiClient.get<CitizenFollowupItem[]>('/citizen/requests/followup/pending-attention');
  return res.data;
};

export const runFollowupMonitorCheck = async (): Promise<{
  remindersSent: number;
  markedSilentPending: number;
  urgentEscalated: number;
}> => {
  const res = await apiClient.post('/citizen/requests/followup/run-check');
  return res.data;
};
