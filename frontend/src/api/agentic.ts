import axios from 'axios';
import { apiClient } from './client';

export type LocationVerificationState =
  | 'VERIFIED'
  | 'NEEDS_CONFIRMATION'
  | 'NOT_FOUND'
  | 'PENDING_VERIFICATION';

export interface LocationFieldStatus {
  village: LocationVerificationState;
  block: LocationVerificationState;
  tehsil: LocationVerificationState;
  district: LocationVerificationState;
  state: LocationVerificationState;
}

export interface CitizenIntakeDraft {
  workflowType: 'JAN_AAVASHYAKTA' | 'GROUND_OBSERVATION' | 'EXISTING_PROJECT_COMPLAINT';
  detectedLanguage: 'mr' | 'hi' | 'en';
  title: string;
  category: string;
  categoryId?: string | null;
  subcategory: string;
  description: string;
  locationText?: string | null;
  state?: string | null;
  district?: string | null;
  tehsil?: string | null;
  block?: string | null;
  village?: string | null;
  villageName?: string | null;
  villageAmbiguous?: boolean;
  villageCandidates?: string[];
  locationEntities?: string[];
  locationVerification?: LocationFieldStatus;
  recommendedDepartmentCode?: string | null;
  originalTranscript?: string | null;
  relatedProjectCode?: string | null;
  urgency: 'LOW' | 'MEDIUM' | 'HIGH';
  estimatedPeopleAffected?: number | null;
  missingInformation: string[];
  supportingEvidenceHints: string[];
  requiresConfirmation: boolean;
  responseMessage: string;
}

export interface CitizenIntakeResult {
  traceId: string;
  draft: CitizenIntakeDraft;
  classification: {
    category: string;
    categoryId?: string | null;
    subcategory: string;
    responsibleDepartmentCandidate: string;
    confidence: number;
    explanation: string;
  };
  similarCases: {
    referenceId: string;
    title: string;
    category: string;
    district?: string | null;
    similarityScore: number;
    resolutionSummary?: string | null;
  }[];
  duplicateAnalysis: {
    hasPotentialDuplicates: boolean;
    rootIncidentReference?: string | null;
    relatedReferences: string[];
    similarityExplanation: string;
    retainsIndividualRecords: boolean;
  };
  policyEvaluation: {
    sensitiveCase: boolean;
    confidenceBand: string;
    outcome: string;
    humanReviewRequired: boolean;
    policyReason: string;
  };
  gisValidation?: {
    jurisdictionStatus: string;
    verifiedDistrict?: string | null;
    verifiedState?: string | null;
    verifiedTehsil?: string | null;
    verifiedBlock?: string | null;
    verifiedVillage?: string | null;
    villageAmbiguous?: boolean;
    villageCandidates?: string[];
    matchingDistricts?: string[];
    locationEntities: string[];
    locationVerification?: LocationFieldStatus;
    recommendedDepartmentCode: string;
    requiresLocationConfirmation: boolean;
    uncertaintyReason?: string | null;
    nearbyProjects?: {
      referenceId: string;
      title: string;
      category: string;
      district?: string | null;
      distanceMeters?: number | null;
      matchReason: string;
    }[];
  } | null;
  slaPrediction?: {
    delayRisk: string;
    remainingHours: number;
    explanation: string;
  } | null;
  grievancePriorityScore: number;
  grievancePriorityFactors: string[];
  followUpQuestions?: string[];
  officerSummary?: string | null;
  ragCaseExplanation?: string | null;
  policyExplanation?: string | null;
  citizenNotification?: string | null;
  validationStatus?: string;
  validationReason?: string | null;
  priorityLevel?: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';
  priorityExplanation?: string | null;
  isConfidential?: boolean;
  source: 'AI_SERVICE' | 'LOCAL_STRUCTURED_PREVIEW';
}

export interface AudioTranscriptionResult {
  traceId: string;
  status: 'TRANSCRIBED' | 'PROVIDER_UNAVAILABLE' | 'TRANSCRIPTION_FAILED';
  transcript?: string | null;
  detectedLanguage?: 'mr' | 'hi' | 'en' | null;
  audioReferenceId: string;
  mimeType: string;
  byteLength: number;
  provider: string;
  model: string;
  latencyMs: number;
  usedFallback: boolean;
  message: string;
  error?: string | null;
}

export interface SanitizedTraceItem {
  traceId: string;
  agentName: string;
  actorType: string;
  confidence: number;
  durationMs: number;
  decisionSummary?: string | null;
  policyReason?: string | null;
  executionResult: string;
  executedAt: string;
}

export interface CitizenDisputeItem {
  id: string;
  disputeReferenceId: string;
  targetType: string;
  targetReferenceId: string;
  disputeReason: string;
  status: string;
  routedToDistrict?: string | null;
  createdAt: string;
}

const DEFAULT_AI_HOST =
  typeof window !== 'undefined' && window.location.hostname === '127.0.0.1'
    ? '127.0.0.1'
    : 'localhost';
const AI_BASE_URL = import.meta.env.VITE_AI_SERVICE_URL || `http://${DEFAULT_AI_HOST}:8000/api/v1`;
const canReachDirectAiService = (): boolean => {
  if (import.meta.env.VITE_AI_SERVICE_URL) return true;
  if (typeof window === 'undefined') return false;
  return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
};

export const runCitizenAiIntake = async (
  text: string,
  preferredLanguage?: 'mr' | 'hi' | 'en',
  district?: string,
  existingRecords: Record<string, unknown>[] = []
): Promise<CitizenIntakeResult> => {
  try {
    if (!canReachDirectAiService()) {
      throw new Error('Direct AI microservice URL not configured in production; using structured fallback.');
    }
    const res = await axios.post(
      `${AI_BASE_URL}/ai/agents/citizen-intake`,
      { text, preferredLanguage, district, existingRecords },
      { timeout: 25000 }
    );
    return { ...res.data, source: 'AI_SERVICE' };
  } catch {
    // Deterministic local multilingual draft structuring when AI microservice is offline
    const lower = text.toLowerCase();
    const hasDevanagari = /[\u0900-\u097F]/.test(text);
    const lang: 'mr' | 'hi' | 'en' =
      preferredLanguage ||
      (hasDevanagari
        ? /आहे|पाणी|रस्ता|शाळा|गावात|गरज|नाही/.test(text)
          ? 'mr'
          : 'hi'
        : 'en');

    const category = /water|handpump|paani|pani|paanyachi|panyachi|kamtarta|tanchai|peyjal|पाणी|पानी|पेयजल|हैंडपंप/.test(lower)
      ? 'DRINKING_WATER'
      : /road|bridge|rasta|sadak|रस्ता|सड़क|पूल/.test(lower)
      ? 'ROADS'
      : /school|shala|vidyalaya|शाळा|स्कूल/.test(lower)
      ? 'EDUCATION'
      : /health|hospital|clinic|davakhana|aspatal|आरोग्य|दवाखाना|अस्पताल/.test(lower)
      ? 'HEALTH'
      : /solar|light|electricity|bijli|vij|वीज|बिजली|सोलर/.test(lower)
      ? 'ENERGY'
      : 'OTHER';

    const isObs = /missing|board|locked|incomplete|बंद|अपूर्ण|अधूरा|बोर्ड/.test(lower);
    const codeMatch = text.match(/MPLADS-\d{4}-[A-Z]{2,5}-\d{3,}/i);
    const workflowType = codeMatch
      ? 'EXISTING_PROJECT_COMPLAINT'
      : isObs
      ? 'GROUND_OBSERVATION'
      : 'JAN_AAVASHYAKTA';

    const sensitive = /bribe|corruption|fraud|threat|रिश्वत|भ्रष्टाचार|लाच/.test(lower);
    const missing: string[] = [];
    if (!district) missing.push('District');
    if (text.trim().length < 25) missing.push('Specific village/locality details');

    const trimmedLower = text.trim().toLowerCase();
    let localValStatus = 'VALID';
    let localValReason: string | null = null;
    if (/^(test|testing|test complaint|sample|dummy|abc|123|12345)$/i.test(trimmedLower)) {
      localValStatus = 'INVALID_TEST';
      localValReason = 'Input appears to be a test or placeholder entry. Please enter a genuine public grievance.';
    } else if (/^(hi|hii|hello|hey|namaste|ok)$/i.test(trimmedLower)) {
      localValStatus = 'INSUFFICIENT_INFORMATION';
      localValReason = 'Please describe the specific public issue and your village/district.';
    } else if (/asdf|qwerty|zxcv/i.test(trimmedLower) && category === 'OTHER') {
      localValStatus = 'INVALID_GIBBERISH';
      localValReason = 'Input could not be understood as a meaningful complaint.';
    }

    return {
      traceId: `local-${Date.now()}`,
      source: 'LOCAL_STRUCTURED_PREVIEW',
      validationStatus: localValStatus,
      validationReason: localValReason,
      draft: {
        workflowType,
        detectedLanguage: lang,
        title: text.trim().split('\n')[0].slice(0, 100),
        category,
        subcategory: category.replace(/_/g, ' '),
        description: text.trim(),
        district: district || null,
        relatedProjectCode: codeMatch ? codeMatch[0].toUpperCase() : null,
        urgency: /urgent|emergency|तातडी|तुरंत/.test(lower) ? 'HIGH' : 'MEDIUM',
        missingInformation: missing,
        supportingEvidenceHints: ['Site photograph (optional)'],
        requiresConfirmation: true,
        responseMessage:
          lang === 'mr'
            ? 'संरचित मसुदा तयार आहे. कृपया तपासून पुष्टी करा.'
            : lang === 'hi'
            ? 'संरचित मसौदा तैयार है। कृपया जांचकर पुष्टि करें।'
            : 'Structured draft ready. Please review and confirm before submitting.',
      },
      classification: {
        category,
        subcategory: category.replace(/_/g, ' '),
        responsibleDepartmentCandidate: 'District Authority / Implementing Agency',
        confidence: 0.72,
        explanation: 'Structured locally while AI service is offline.',
      },
      similarCases: [],
      duplicateAnalysis: {
        hasPotentialDuplicates: false,
        relatedReferences: [],
        similarityExplanation: 'Connect AI service + backend for live historical duplicate lookup.',
        retainsIndividualRecords: true,
      },
      policyEvaluation: {
        sensitiveCase: sensitive,
        confidenceBand: 'MEDIUM',
        outcome: sensitive ? 'MANDATORY_HUMAN_REVIEW' : 'REVIEWER_CONFIRMATION',
        humanReviewRequired: true,
        policyReason: sensitive
          ? 'Sensitive policy trigger: mandatory human officer review required.'
          : 'Requires citizen confirmation and authorized reviewer review.',
      },
      grievancePriorityScore: sensitive ? 50 : 35,
      grievancePriorityFactors: ['Base intake weight: 20.0', 'Urgency & policy evaluation applied'],
    };
  }
};

export const submitCitizenDispute = async (
  targetType: 'REQUEST' | 'OBSERVATION',
  targetReferenceId: string,
  disputeReason: string,
  trackingToken: string
): Promise<CitizenDisputeItem> => {
  const res = await apiClient.post<CitizenDisputeItem>('/public/agentic/disputes', {
    targetType,
    targetReferenceId,
    disputeReason,
    trackingToken,
  });
  return res.data;
};

export interface ResolutionConfirmResult {
  referenceId: string;
  status: string;
  confirmedAt: string;
  message: string;
}

export const confirmCitizenResolution = async (
  referenceId: string,
  trackingToken: string,
  feedbackNote?: string
): Promise<ResolutionConfirmResult> => {
  const res = await apiClient.post<ResolutionConfirmResult>(
    `/public/agentic/complaints/${encodeURIComponent(referenceId)}/confirm-resolution`,
    { trackingToken, feedbackNote }
  );
  return res.data;
};

export interface SimulatedDepartmentNotificationItem {
  id: string;
  referenceId: string;
  departmentCode: string;
  departmentName?: string;
  mockWebhookId?: string;
  contactChannel?: string;
  eventType: string;
  payloadSummary: string;
  isSimulated: boolean;
  createdAt: string;
}

export const fetchComplaintSimulatedNotifications = async (
  referenceId: string
): Promise<SimulatedDepartmentNotificationItem[]> => {
  const res = await apiClient.get<{ notifications: SimulatedDepartmentNotificationItem[] }>(
    `/public/agentic/complaints/${encodeURIComponent(referenceId)}/notifications`
  );
  return res.data.notifications || [];
};

export const fetchSanitizedTraceById = async (traceId: string) => {
  try {
    const res = await apiClient.get(`/public/agentic/observability/traces/${encodeURIComponent(traceId)}`);
    return res.data;
  } catch (err) {
    if (!canReachDirectAiService()) throw err;
    const res = await axios.get(`${AI_BASE_URL}/ai/observability/traces/${encodeURIComponent(traceId)}`, {
      timeout: 4000,
    });
    return res.data;
  }
};

export const fetchSanitizedObservability = async (): Promise<SanitizedTraceItem[]> => {
  try {
    const res = await apiClient.get<{ traces: SanitizedTraceItem[] }>('/public/agentic/observability');
    return res.data.traces || [];
  } catch (err) {
    if (!canReachDirectAiService()) throw err;
    const res = await axios.get<{ traces: SanitizedTraceItem[] }>(`${AI_BASE_URL}/ai/observability/traces`, {
      timeout: 4000,
    });
    return res.data.traces || [];
  }
};

export const fetchReviewerDisputes = async (): Promise<CitizenDisputeItem[]> => {
  const res = await apiClient.get<CitizenDisputeItem[]>('/reviewer/agentic/disputes');
  return res.data;
};

export interface DepartmentLeaderboardEntry {
  departmentName: string;
  category: string;
  totalRequests: number;
  resolvedOrForwarded: number;
  pendingReview: number;
  resolutionRatePct: number;
  onTimeSlaPct: number;
}

export const fetchDepartmentLeaderboard = async (): Promise<DepartmentLeaderboardEntry[]> => {
  const res = await apiClient.get<DepartmentLeaderboardEntry[]>('/reviewer/agentic/department-leaderboard');
  return res.data;
};

export const evaluateReviewerSla = async (payload: {
  targetEntityType: string;
  targetEntityId: string;
  referenceId: string;
  district?: string;
  state?: string;
  ageHours: number;
  slaDeadlineHours: number;
  departmentPendingCount: number;
  historicalSampleCount: number;
}) => {
  const res = await apiClient.post('/reviewer/agentic/sla', payload);
  return res.data;
};

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio blob.'));
    reader.readAsDataURL(blob);
  });

export interface ConfirmIntakeResult {
  grievanceReference: string;
  trackingToken: string;
  status: string;
  departmentCode: string;
  assignmentStatus: string;
  humanReviewRequired: boolean;
  duplicateSubmission: boolean;
  message: string;
}

export const confirmVoiceIntakeAndRoute = async (payload: {
  traceId: string;
  citizenConfirmed: boolean;
  title: string;
  category: string;
  categoryId?: string;
  subcategory?: string;
  description: string;
  district: string;
  state?: string;
  block?: string;
  village?: string;
  urgency?: string;
  detectedLanguage?: string;
  audioReferenceId?: string | null;
  originalTranscript?: string | null;
  confidence: number;
  sensitiveCase: boolean;
  humanReviewRequired: boolean;
  policyOutcome: string;
  policyReason: string;
  consentGiven: boolean;
}): Promise<ConfirmIntakeResult> => {
  const res = await apiClient.post<ConfirmIntakeResult>('/public/agentic/confirm-intake', payload);
  return res.data;
};

export const transcribeCitizenAudio = async (
  blob: Blob,
  preferredLanguage?: 'mr' | 'hi' | 'en',
  durationSeconds?: number
): Promise<AudioTranscriptionResult> => {
  const audioBase64 = await blobToBase64(blob);
  const normalizedMime = (blob.type || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm';
  const payload = {
    audioBase64,
    mimeType: normalizedMime,
    preferredLanguage,
    durationSeconds,
  };
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const hasConfiguredAiUrl = Boolean(import.meta.env.VITE_AI_SERVICE_URL);

  let aiFallbackResult: AudioTranscriptionResult | null = null;
  if (isLocalHost || hasConfiguredAiUrl) {
    try {
      const res = await axios.post<AudioTranscriptionResult>(
        `${AI_BASE_URL}/ai/agents/transcribe`,
        payload,
        { timeout: 35000 }
      );
      if (res.data?.status === 'TRANSCRIBED' && res.data?.transcript) {
        return res.data;
      }
      if (res.data?.status) {
        aiFallbackResult = res.data;
      }
    } catch {
      // Fall through to authoritative backend /public/agentic/transcribe
    }
  }

  try {
    const backendRes = await apiClient.post<AudioTranscriptionResult>(
      '/public/agentic/transcribe',
      payload,
      { timeout: 35000 }
    );
    return backendRes.data;
  } catch (err) {
    if (aiFallbackResult) {
      return aiFallbackResult;
    }
    throw err;
  }
};

export type VoiceConversationStage =
  | 'INITIAL_COMPLAINT'
  | 'AWAIT_REGISTER_PERMISSION'
  | 'COLLECTING_DETAILS'
  | 'AWAIT_FINAL_CONFIRMATION'
  | 'READY_TO_SUBMIT'
  | 'CANCELLED';

export interface VoiceConversationState {
  title: string;
  category: string;
  categoryId?: string | null;
  subcategory?: string | null;
  description: string;
  originalComplaint: string;
  summary: string;
  village?: string | null;
  block?: string | null;
  district?: string | null;
  state?: string | null;
  exactLocation?: string | null;
  durationSince?: string | null;
  attachmentsNote?: string | null;
  urgency: string;
  detectedLanguage: 'mr' | 'hi' | 'en';
  recommendedDepartmentCode?: string | null;
  traceId?: string | null;
  audioReferenceId?: string | null;
  currentQuestionField?: string | null;
  askedFields: string[];
  confidence: number;
  sensitiveCase: boolean;
  humanReviewRequired: boolean;
  policyOutcome: string;
  policyReason: string;
}

export interface VoiceConversationTurnResponse {
  sessionId: string;
  traceId: string;
  stage: VoiceConversationStage;
  nextStage: VoiceConversationStage;
  assistantText: string;
  currentQuestionField?: string | null;
  missingFields: string[];
  readyToSubmit: boolean;
  cancelled: boolean;
  intent: 'YES' | 'NO' | 'UNCLEAR' | 'CORRECTION' | 'INFO';
  state: VoiceConversationState;
  ttsStatus: 'SYNTHESIZED' | 'TTS_FAILED';
  audioBase64?: string | null;
  audioMimeType?: string | null;
  ttsProvider: string;
  ttsVoice?: string | null;
  ttsError?: string | null;
  safetyNotice?: string | null;
}

export interface TextToSpeechResponse {
  traceId: string;
  status: 'SYNTHESIZED' | 'TTS_FAILED';
  audioBase64?: string | null;
  mimeType?: string | null;
  byteLength: number;
  provider: string;
  voice?: string | null;
  latencyMs: number;
  error?: string | null;
}

export const runVoiceConversationTurn = async (payload: {
  sessionId?: string | null;
  stage: VoiceConversationStage;
  userText: string;
  preferredLanguage: 'mr' | 'hi' | 'en';
  state?: VoiceConversationState | null;
}): Promise<VoiceConversationTurnResponse> => {
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const hasConfiguredAiUrl = Boolean(import.meta.env.VITE_AI_SERVICE_URL);

  if (isLocalHost || hasConfiguredAiUrl) {
    try {
      const res = await axios.post<VoiceConversationTurnResponse>(
        `${AI_BASE_URL}/ai/agents/voice-conversation/turn`,
        payload,
        { timeout: 35000 }
      );
      if (res.data?.assistantText) {
        return res.data;
      }
    } catch {
      // Fall through to Spring Boot proxy /public/agentic/voice-conversation/turn
    }
  }

  const backendRes = await apiClient.post<VoiceConversationTurnResponse>(
    '/public/agentic/voice-conversation/turn',
    payload,
    { timeout: 35000 }
  );
  return backendRes.data;
};

export const synthesizeAssistantSpeech = async (
  text: string,
  language: 'mr' | 'hi' | 'en'
): Promise<TextToSpeechResponse> => {
  const res = await apiClient.post<TextToSpeechResponse>(
    '/public/agentic/tts',
    { text, language },
    { timeout: 25000 }
  );
  return res.data;
};
