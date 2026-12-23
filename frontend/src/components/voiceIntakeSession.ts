import type {
  CitizenIntakeResult,
  ConfirmIntakeResult,
  AudioTranscriptionResult,
} from '../api/agentic';

export interface VoiceIntakeState {
  sessionId: number;
  language: 'mr' | 'hi' | 'en';
  inputText: string;
  recordingAudio: boolean;
  recordingSeconds: number;
  transcribing: boolean;
  recordedAudioUrl: string | null;
  audioReferenceId: string | null;
  originalTranscript: string | null;
  transcriptionSuccess: string | null;
  voiceError: string | null;
  loading: boolean;
  result: CitizenIntakeResult | null;
  editableTitle: string;
  editableDesc: string;
  editableState: string;
  editableDistrict: string;
  editableTehsil: string;
  editableBlock: string;
  editableVillage: string;
  routedResult: ConfirmIntakeResult | null;
  routeError: string | null;
}

export function createInitialVoiceIntakeState(
  language: 'mr' | 'hi' | 'en' = 'en'
): VoiceIntakeState {
  return {
    sessionId: 0,
    language,
    inputText: '',
    recordingAudio: false,
    recordingSeconds: 0,
    transcribing: false,
    recordedAudioUrl: null,
    audioReferenceId: null,
    originalTranscript: null,
    transcriptionSuccess: null,
    voiceError: null,
    loading: false,
    result: null,
    editableTitle: '',
    editableDesc: '',
    editableState: '',
    editableDistrict: '',
    editableTehsil: '',
    editableBlock: '',
    editableVillage: '',
    routedResult: null,
    routeError: null,
  };
}

/**
 * Resets all previous complaint text, audio references, errors, and structured draft fields,
 * and advances sessionId so any in-flight asynchronous transcription or intake response is ignored.
 */
export function startNewComplaintSession(
  state: VoiceIntakeState
): VoiceIntakeState {
  return {
    ...state,
    sessionId: state.sessionId + 1,
    inputText: '',
    recordingAudio: false,
    recordingSeconds: 0,
    transcribing: false,
    recordedAudioUrl: null,
    audioReferenceId: null,
    originalTranscript: null,
    transcriptionSuccess: null,
    voiceError: null,
    loading: false,
    result: null,
    editableTitle: '',
    editableDesc: '',
    editableState: '',
    editableDistrict: '',
    editableTehsil: '',
    editableBlock: '',
    editableVillage: '',
    routedResult: null,
    routeError: null,
  };
}

export function applyTranscriptionStart(
  state: VoiceIntakeState,
  requestSessionId: number
): VoiceIntakeState {
  if (requestSessionId !== state.sessionId) return state;
  return {
    ...state,
    transcribing: true,
    voiceError: null,
    transcriptionSuccess: null,
  };
}

export function applyTranscriptionResult(
  state: VoiceIntakeState,
  requestSessionId: number,
  res: AudioTranscriptionResult
): VoiceIntakeState {
  if (requestSessionId !== state.sessionId) return state;

  const base: VoiceIntakeState = {
    ...state,
    transcribing: false,
    audioReferenceId: res.audioReferenceId,
  };

  if (res.status === 'TRANSCRIBED' && res.transcript) {
    const nextLanguage = res.detectedLanguage || state.language;
    return {
      ...base,
      language: nextLanguage,
      inputText: res.transcript,
      originalTranscript: res.transcript,
      transcriptionSuccess: `Transcribed (${nextLanguage.toUpperCase()}) • Ref ${res.audioReferenceId}. Review or edit before structuring.`,
      voiceError: null,
    };
  }

  return {
    ...base,
    voiceError:
      res.message ||
      'Automatic transcription unavailable. Retry or type your complaint below.',
  };
}

export function applyTranscriptionError(
  state: VoiceIntakeState,
  requestSessionId: number,
  message: string
): VoiceIntakeState {
  if (requestSessionId !== state.sessionId) return state;
  return {
    ...state,
    transcribing: false,
    voiceError: message,
  };
}

export function applyStructuredDraftStart(
  state: VoiceIntakeState,
  requestSessionId: number
): VoiceIntakeState {
  if (requestSessionId !== state.sessionId) return state;
  return {
    ...state,
    loading: true,
    result: null,
    routedResult: null,
    routeError: null,
  };
}

export function applyStructuredDraftResult(
  state: VoiceIntakeState,
  requestSessionId: number,
  res: CitizenIntakeResult
): VoiceIntakeState {
  if (requestSessionId !== state.sessionId) return state;
  return {
    ...state,
    loading: false,
    result: res,
    editableTitle: res.draft.title,
    editableDesc: res.draft.description,
    editableState: res.gisValidation?.verifiedState || res.draft.state || '',
    editableDistrict:
      res.gisValidation?.verifiedDistrict || res.draft.district || '',
    editableTehsil:
      res.gisValidation?.verifiedTehsil || res.draft.tehsil || '',
    editableBlock: res.gisValidation?.verifiedBlock || res.draft.block || '',
    editableVillage:
      res.draft.villageName ||
      res.gisValidation?.verifiedVillage ||
      res.draft.village ||
      '',
    routedResult: null,
    routeError: null,
  };
}

export function applyStructuredDraftError(
  state: VoiceIntakeState,
  requestSessionId: number
): VoiceIntakeState {
  if (requestSessionId !== state.sessionId) return state;
  return {
    ...state,
    loading: false,
  };
}
