import React, { useState } from 'react';
import { Mic, MicOff, Sparkles, CheckCircle2, AlertTriangle, X, RotateCcw } from 'lucide-react';
import {
  runCitizenAiIntake,
  transcribeCitizenAudio,
  confirmVoiceIntakeAndRoute,
  CitizenIntakeDraft,
} from '../api/agentic';
import {
  VoiceIntakeState,
  createInitialVoiceIntakeState,
  startNewComplaintSession,
  applyTranscriptionStart,
  applyTranscriptionResult,
  applyTranscriptionError,
  applyStructuredDraftStart,
  applyStructuredDraftResult,
  applyStructuredDraftError,
} from './voiceIntakeSession';

interface MultilingualAiIntakePanelProps {
  district?: string;
  language?: 'mr' | 'hi' | 'en';
  onLanguageChange?: (lang: 'mr' | 'hi' | 'en') => void;
  onDraftPrepared?: (draft: CitizenIntakeDraft) => void;
  onConfirmDraft: (draft: CitizenIntakeDraft) => void;
  onResetSession?: () => void;
}

export const MultilingualAiIntakePanel: React.FC<MultilingualAiIntakePanelProps> = ({
  district: _district,
  language: controlledLanguage,
  onLanguageChange,
  onDraftPrepared,
  onConfirmDraft,
  onResetSession,
}) => {
  const [intakeState, setIntakeState] = useState<VoiceIntakeState>(() =>
    createInitialVoiceIntakeState(controlledLanguage || 'en')
  );
  const [micLevel, setMicLevel] = useState(0);
  const [submittingRoute, setSubmittingRoute] = useState(false);

  React.useEffect(() => {
    if (controlledLanguage) {
      setIntakeState((prev) =>
        prev.language === controlledLanguage ? prev : { ...prev, language: controlledLanguage }
      );
    }
  }, [controlledLanguage]);

  const sessionIdRef = React.useRef(0);
  const transcribingSessionRef = React.useRef<number | null>(null);
  const cancelledSessionRef = React.useRef<number | null>(null);
  const loadingSessionRef = React.useRef<number | null>(null);
  const recordedAudioUrlRef = React.useRef<string | null>(null);

  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const lastRecordedBlobRef = React.useRef<Blob | null>(null);
  const timerRef = React.useRef<number | null>(null);
  const audioMonitorRef = React.useRef<{ stop: () => void; hadSignal: () => boolean } | null>(null);

  const {
    language,
    inputText,
    recordingAudio,
    recordingSeconds,
    transcribing,
    recordedAudioUrl,
    audioReferenceId,
    originalTranscript,
    transcriptionSuccess,
    voiceError,
    loading,
    result,
    editableTitle,
    editableDesc,
    editableState,
    editableDistrict,
    editableTehsil,
    editableBlock,
    editableVillage,
    routedResult,
    routeError,
  } = intakeState;

  const setLanguage = (nextLang: 'mr' | 'hi' | 'en') => {
    setIntakeState((prev) => ({ ...prev, language: nextLang }));
    onLanguageChange?.(nextLang);
  };
  const setInputText = (nextText: string) =>
    setIntakeState((prev) => ({ ...prev, inputText: nextText }));
  const setResult = (nextResult: VoiceIntakeState['result']) =>
    setIntakeState((prev) => ({ ...prev, result: nextResult }));
  const setEditableTitle = (val: string) =>
    setIntakeState((prev) => ({ ...prev, editableTitle: val }));
  const setEditableDesc = (val: string) =>
    setIntakeState((prev) => ({ ...prev, editableDesc: val }));
  const setEditableState = (val: string) =>
    setIntakeState((prev) => ({ ...prev, editableState: val }));
  const setEditableDistrict = (val: string) =>
    setIntakeState((prev) => ({ ...prev, editableDistrict: val }));
  const setEditableTehsil = (val: string) =>
    setIntakeState((prev) => ({ ...prev, editableTehsil: val }));
  const setEditableBlock = (val: string) =>
    setIntakeState((prev) => ({ ...prev, editableBlock: val }));
  const setEditableVillage = (val: string) =>
    setIntakeState((prev) => ({ ...prev, editableVillage: val }));
  const setRoutedResult = (val: VoiceIntakeState['routedResult']) =>
    setIntakeState((prev) => ({ ...prev, routedResult: val }));
  const setRouteError = (val: string | null) =>
    setIntakeState((prev) => ({ ...prev, routeError: val }));
  const setVoiceError = (val: string | null) =>
    setIntakeState((prev) => ({ ...prev, voiceError: val }));

  const resetComplaintSession = React.useCallback(() => {
    if (recordedAudioUrlRef.current) {
      URL.revokeObjectURL(recordedAudioUrlRef.current);
      recordedAudioUrlRef.current = null;
    }
    lastRecordedBlobRef.current = null;
    transcribingSessionRef.current = null;
    loadingSessionRef.current = null;
    const nextSessionId = sessionIdRef.current + 1;
    sessionIdRef.current = nextSessionId;
    setIntakeState((prev) => ({
      ...startNewComplaintSession(prev),
      sessionId: nextSessionId,
    }));
    onResetSession?.();
    return nextSessionId;
  }, []);

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const runBackendTranscription = async (
    blob: Blob,
    durationSecs: number,
    targetSessionId = sessionIdRef.current
  ) => {
    if (targetSessionId !== sessionIdRef.current) return;
    if (transcribingSessionRef.current === targetSessionId) return;

    transcribingSessionRef.current = targetSessionId;
    setIntakeState((prev) => applyTranscriptionStart(prev, targetSessionId));

    try {
      const res = await transcribeCitizenAudio(blob, language, durationSecs);
      if (targetSessionId !== sessionIdRef.current) return;
      setIntakeState((prev) => applyTranscriptionResult(prev, targetSessionId, res));
    } catch (err: any) {
      if (targetSessionId !== sessionIdRef.current) return;
      const hostHint =
        typeof window !== 'undefined' && window.location.hostname === '127.0.0.1'
          ? 'http://127.0.0.1:8000'
          : 'http://localhost:8000';
      const detail = err?.response?.data?.detail || err?.response?.data?.message;
      setIntakeState((prev) =>
        applyTranscriptionError(
          prev,
          targetSessionId,
          detail
            ? `Transcription error: ${detail}`
            : `Could not reach AI transcription service (${hostHint}). Retry transcription or type your complaint below.`
        )
      );
    } finally {
      if (transcribingSessionRef.current === targetSessionId) {
        transcribingSessionRef.current = null;
      }
    }
  };

  const startAudioMonitor = (stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let peakSeen = false;
      let active = true;
      const tick = () => {
        if (!active) return;
        analyser.getByteTimeDomainData(data);
        let maxDev = 0;
        for (let i = 0; i < data.length; i += 1) {
          const dev = Math.abs(data[i] - 128);
          if (dev > maxDev) maxDev = dev;
        }
        const pct = Math.min(100, Math.round((maxDev / 64) * 100));
        if (pct > 1) peakSeen = true;
        setMicLevel(pct);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      audioMonitorRef.current = {
        stop: () => {
          active = false;
          setMicLevel(0);
          ctx.close().catch(() => {});
        },
        hadSignal: () => peakSeen,
      };
    } catch {
      // AudioContext unavailable; skip level meter
    }
  };

  const startMediaRecorder = async () => {
    const newSessionId = resetComplaintSession();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (newSessionId !== sessionIdRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      startAudioMonitor(stream);
      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4',
      ];
      const supportedMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t))
          : undefined;
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      let capturedSeconds = 0;
      timerRef.current = window.setInterval(() => {
        capturedSeconds += 1;
        setIntakeState((prev) =>
          prev.sessionId === newSessionId
            ? { ...prev, recordingSeconds: capturedSeconds }
            : prev
        );
      }, 1000);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        audioMonitorRef.current?.stop();
        audioMonitorRef.current = null;
        stream.getTracks().forEach((t) => t.stop());

        const wasCancelled = cancelledSessionRef.current === newSessionId;
        if (wasCancelled) {
          cancelledSessionRef.current = null;
        }
        setIntakeState((prev) =>
          prev.sessionId === newSessionId ? { ...prev, recordingAudio: false } : prev
        );

        if (wasCancelled || newSessionId !== sessionIdRef.current) {
          return;
        }

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) {
          lastRecordedBlobRef.current = null;
          setIntakeState((prev) =>
            prev.sessionId === newSessionId
              ? {
                  ...prev,
                  recordedAudioUrl: null,
                  voiceError:
                    'No audio bytes were recorded. Please check your microphone permission in Chrome or Edge at http://127.0.0.1:5173/citizen/jan-aavashyakta and try again.',
                }
              : prev
          );
          return;
        }
        lastRecordedBlobRef.current = blob;
        const nextUrl = URL.createObjectURL(blob);
        recordedAudioUrlRef.current = nextUrl;
        setIntakeState((prev) =>
          prev.sessionId === newSessionId ? { ...prev, recordedAudioUrl: nextUrl } : prev
        );
        await runBackendTranscription(blob, capturedSeconds, newSessionId);
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIntakeState((prev) =>
        prev.sessionId === newSessionId
          ? {
              ...prev,
              recordingAudio: true,
              recordingSeconds: 0,
              voiceError: null,
              transcriptionSuccess: null,
            }
          : prev
      );
    } catch (err: any) {
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setVoiceError('Microphone permission denied. Allow microphone access in your browser bar and retry.');
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setVoiceError('No physical microphone device detected.');
      } else {
        setVoiceError('Microphone hardware unavailable or permission denied in browser settings.');
      }
    }
  };

  const handleCancelRecording = () => {
    if (!recordingAudio || !mediaRecorderRef.current) return;
    cancelledSessionRef.current = sessionIdRef.current;
    mediaRecorderRef.current.stop();
  };

  const handleVoiceToggle = async () => {
    setVoiceError(null);

    if (recordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceError('Audio recording is not supported in this browser.');
      return;
    }

    await startMediaRecorder();
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentText = inputText.trim();
    if (!currentText) return;
    const targetSessionId = sessionIdRef.current;
    if (loadingSessionRef.current === targetSessionId) return;

    loadingSessionRef.current = targetSessionId;
    setIntakeState((prev) => applyStructuredDraftStart(prev, targetSessionId));
    try {
      const res = await runCitizenAiIntake(currentText, language);
      if (targetSessionId !== sessionIdRef.current) return;
      setIntakeState((prev) => applyStructuredDraftResult(prev, targetSessionId, res));
      onDraftPrepared?.(res.draft);
    } catch {
      if (targetSessionId !== sessionIdRef.current) return;
      setIntakeState((prev) => applyStructuredDraftError(prev, targetSessionId));
    } finally {
      if (loadingSessionRef.current === targetSessionId) {
        loadingSessionRef.current = null;
      }
    }
  };

  const handleConfirm = () => {
    if (!result) return;
    const trimmedVillage = editableVillage.trim();
    onConfirmDraft({
      ...result.draft,
      title: editableTitle || result.draft.title,
      description: editableDesc || result.draft.description,
      state: editableState.trim() || undefined,
      district: editableDistrict.trim() || undefined,
      tehsil: editableTehsil.trim() || undefined,
      block: editableBlock.trim() || undefined,
      village: trimmedVillage || undefined,
      villageName: trimmedVillage || undefined,
      originalTranscript: result.draft.originalTranscript || inputText,
    });
    setResult(null);
  };

  const renderLocationStatusBadge = (
    status?: 'VERIFIED' | 'NEEDS_CONFIRMATION' | 'NOT_FOUND' | 'PENDING_VERIFICATION'
  ) => {
    const s = status || 'NOT_FOUND';
    const styles: Record<string, string> = {
      VERIFIED: 'bg-[#E6FAF7] text-[#0B6E68] border-[#99E6DC]',
      NEEDS_CONFIRMATION: 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]',
      PENDING_VERIFICATION: 'bg-[#EEF2F6] text-[#3B4F66] border-[#CBD5E1]',
      NOT_FOUND: 'bg-[#F3F6FA] text-[#6B7280] border-[#D8E2EC]',
    };
    const labels: Record<string, string> = {
      VERIFIED: 'Verified',
      NEEDS_CONFIRMATION: 'Needs Confirmation',
      PENDING_VERIFICATION: 'Pending Verification',
      NOT_FOUND: 'Not Found',
    };
    return (
      <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${styles[s] || styles.NOT_FOUND}`}>
        {labels[s] || 'Not Found'}
      </span>
    );
  };

  return (
    <div className="civic-panel-3d overflow-hidden">
      <div className="relative overflow-hidden bg-gradient-to-r from-[#0B1729] via-[#102A43] to-[#0F8B83] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="absolute inset-0 civic-grid-bg opacity-25 pointer-events-none" aria-hidden="true" />
        <div className="relative flex items-center gap-2.5 text-sm font-bold text-white">
          <span className="h-8 w-8 rounded-xl bg-[#14B8A6]/20 border border-[#5EEAD4]/40 flex items-center justify-center">
            <Sparkles className="h-4 w-4 text-[#5EEAD4]" />
          </span>
          <span>Multilingual AI Intake Assistant (Marathi / Hindi / English)</span>
        </div>
        <div className="relative flex items-center gap-1 p-1 rounded-xl bg-white/10 border border-white/15 backdrop-blur-md text-xs">
          {[
            { code: 'mr', label: 'मराठी' },
            { code: 'hi', label: 'हिन्दी' },
            { code: 'en', label: 'English' },
          ].map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setLanguage(l.code as 'mr' | 'hi' | 'en')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                language === l.code
                  ? 'bg-[#14B8A6] text-[#0B1729] shadow-sm'
                  : 'text-[#E6EDF5] hover:bg-white/10'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5 space-y-4">
      <form onSubmit={handleAnalyze} className="space-y-3 text-xs">
        <textarea
          rows={3}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={
            language === 'mr'
              ? 'तुमची मागणी किंवा निरीक्षण मराठीत लिहा किंवा बोला...'
              : language === 'hi'
              ? 'अपनी आवश्यकता या अवलोकन हिन्दी में लिखें या बोलें...'
              : 'Describe a village development need or ground observation in Marathi, Hindi, or English...'
          }
          className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-4 py-3 text-sm text-[#0B1729] placeholder-[#627D98] transition-colors"
        />
        {voiceError && <div className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl px-3 py-2">{voiceError}</div>}
        {transcriptionSuccess && (
          <div className="text-xs text-[#0B6E68] bg-[#E6FAF7] border border-[#99E6DC] rounded-xl px-3 py-2 font-medium">{transcriptionSuccess}</div>
        )}
        {transcribing && (
          <div className="text-xs text-[#0F8B83] font-semibold animate-pulse flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#14B8A6]" />
            <span>Transcribing voice complaint into {language.toUpperCase()}...</span>
          </div>
        )}
        {recordingAudio && (
          <div className="flex items-center gap-3 text-xs text-[#0B1729] bg-[#E6FAF7] border border-[#99E6DC] rounded-xl px-3.5 py-2.5">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#B91C1C] opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#B91C1C]" />
            </span>
            <span className="font-bold font-mono">Recording {formatDuration(recordingSeconds)}</span>
            <div className="h-2 flex-1 bg-white rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#0F8B83] to-[#14B8A6] transition-all duration-75"
                style={{ width: `${Math.max(4, micLevel)}%` }}
              />
            </div>
          </div>
        )}
        {recordedAudioUrl && (
          <div className="flex flex-wrap items-center gap-2.5 bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-2.5">
            <span className="text-[11px] font-bold text-[#0B6E68]">
              Recorded Audio{audioReferenceId ? ` (${audioReferenceId})` : ''}:
            </span>
            <audio controls src={recordedAudioUrl} className="h-8 flex-1 min-w-[160px]" />
            {lastRecordedBlobRef.current && (
              <button
                type="button"
                disabled={transcribing}
                onClick={() =>
                  lastRecordedBlobRef.current &&
                  runBackendTranscription(lastRecordedBlobRef.current, recordingSeconds)
                }
                className="px-3 py-1.5 rounded-lg border border-[#D8E2EC] bg-white text-[11px] font-semibold text-[#0B1729] hover:border-[#0F8B83] flex items-center gap-1 disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Retry Transcription</span>
              </button>
            )}
          </div>
        )}
        {originalTranscript && originalTranscript !== inputText.trim() && (
          <div className="text-[11px] text-[#486581]">
            Original Transcript preserved: &ldquo;{originalTranscript}&rdquo;
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleVoiceToggle}
            className={`px-4 py-2 rounded-xl font-semibold border flex items-center gap-1.5 transition-all ${
              recordingAudio
                ? 'bg-[#B91C1C] text-white border-[#B91C1C] shadow-sm'
                : 'bg-white text-[#0B1729] border-[#D8E2EC] hover:border-[#0F8B83]'
            }`}
          >
            {recordingAudio ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5 text-[#0F8B83]" />}
            <span>
              {recordingAudio
                ? `Stop Recording (${formatDuration(recordingSeconds)})`
                : 'Voice Input'}
            </span>
          </button>
          {recordingAudio && (
            <button
              type="button"
              onClick={handleCancelRecording}
              className="px-3.5 py-2 rounded-xl font-semibold border border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B] hover:bg-[#FEE2E2] flex items-center gap-1"
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel Recording</span>
            </button>
          )}
          <button
            type="submit"
            disabled={loading || recordingAudio || inputText.trim().length < 3}
            className="px-5 py-2 text-xs font-bold civic-btn-futuristic disabled:opacity-50"
          >
            {loading ? 'Structuring Draft...' : 'Prepare Structured Draft'}
          </button>
          {!recordingAudio && (inputText || result || recordedAudioUrl || voiceError || transcriptionSuccess || transcribing) && (
            <button
              type="button"
              onClick={resetComplaintSession}
              className="px-3.5 py-2 rounded-xl font-semibold border border-[#D8E2EC] bg-[#F3F6FA] text-[#486581] hover:text-[#0B1729] flex items-center gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Clear / New Complaint</span>
            </button>
          )}
        </div>
      </form>

      {/* Citizen Confirmation Gate */}
      {result && (
        <div className="bg-white border border-[#99E6DC] rounded-2xl p-5 space-y-4 text-xs shadow-civic3d">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#0B6E68]">
              Confirmation Gate — Review &amp; Edit Before Submitting
            </span>
            <button type="button" onClick={() => setResult(null)} className="text-[#486581]">
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-[11px] text-[#0F8B83]">{result.draft.responseMessage}</p>
          {result.validationStatus && result.validationStatus !== 'VALID' && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-2.5 text-[11px] text-[#991B1B] space-y-1">
              <div className="font-bold">
                AI Intake Validation: {result.validationStatus.replace(/_/g, ' ')}
              </div>
              <div>{result.validationReason}</div>
            </div>
          )}
          {(result.priorityLevel || result.isConfidential) && (
            <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-2 text-[11px] flex flex-wrap items-center gap-2">
              {result.priorityLevel && (
                <span>
                  <strong>Priority:</strong>{' '}
                  <span className="px-1.5 py-0.5 rounded font-bold border bg-white border-[#CBD5E1]">
                    {result.priorityLevel}
                  </span>
                </span>
              )}
              {result.isConfidential && (
                <span className="px-2 py-0.5 rounded font-bold bg-[#991B1B] text-white text-[10px]">
                  CONFIDENTIAL • RESTRICTED ACCESS
                </span>
              )}
              {result.priorityExplanation && (
                <span className="text-[#486581]">{result.priorityExplanation}</span>
              )}
            </div>
          )}
          {result.followUpQuestions && result.followUpQuestions.length > 0 && (
            <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-2.5 text-[11px] space-y-1">
              <div className="font-semibold text-[#0B6E68]">Follow-up Details Helpful for Officers:</div>
              <ul className="list-disc pl-4 text-[#486581] space-y-0.5">
                {result.followUpQuestions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-2.5">
            <div>
              <strong>Workflow:</strong> {result.draft.workflowType.replace(/_/g, ' ')}
            </div>
            <div>
              <strong>Category:</strong> {result.classification.category} (Conf: {Math.round(result.classification.confidence * 100)}%)
            </div>
            <div className="flex items-center gap-1.5">
              <strong>Urgency:</strong>
              <span
                className={`px-1.5 py-0.5 rounded font-semibold border text-[10px] ${
                  result.draft.urgency === 'HIGH'
                    ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                    : result.draft.urgency === 'MEDIUM'
                    ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                    : 'bg-[#F0FDF4] text-[#0F8B83] border-[#BBF7D0]'
                }`}
              >
                {result.draft.urgency}
              </span>
            </div>
            <div>
              <strong>Language:</strong> {result.draft.detectedLanguage.toUpperCase()} •{' '}
              <span className="text-[#486581]">Category Master Verified</span>
            </div>
          </div>

          <div className="space-y-2">
            <input
              value={editableTitle}
              onChange={(e) => setEditableTitle(e.target.value)}
              className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-2.5 py-1.5 font-semibold"
              aria-label="Draft title"
            />
            <textarea
              rows={2}
              value={editableDesc}
              onChange={(e) => setEditableDesc(e.target.value)}
              className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-2.5 py-1.5"
              aria-label="Draft description"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#486581]">Village</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.village ||
                      result.draft.locationVerification?.village
                  )}
                </div>
                <input
                  value={editableVillage}
                  onChange={(e) => setEditableVillage(e.target.value)}
                  placeholder="Village name"
                  className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-2.5 py-1.5 font-semibold"
                  aria-label="Village Name"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#486581]">Block</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.block ||
                      result.draft.locationVerification?.block
                  )}
                </div>
                <input
                  value={editableBlock}
                  onChange={(e) => setEditableBlock(e.target.value)}
                  placeholder="Block"
                  className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-2.5 py-1.5"
                  aria-label="Confirm block"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#486581]">Tehsil / Taluka</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.tehsil ||
                      result.draft.locationVerification?.tehsil
                  )}
                </div>
                <input
                  value={editableTehsil}
                  onChange={(e) => setEditableTehsil(e.target.value)}
                  placeholder="Tehsil / Taluka"
                  className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-2.5 py-1.5"
                  aria-label="Confirm tehsil"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#486581]">District</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.district ||
                      result.draft.locationVerification?.district
                  )}
                </div>
                <input
                  value={editableDistrict}
                  onChange={(e) => setEditableDistrict(e.target.value)}
                  placeholder="Confirm District"
                  className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-2.5 py-1.5"
                  aria-label="Confirm district"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#486581]">State</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.state ||
                      result.draft.locationVerification?.state
                  )}
                </div>
                <input
                  value={editableState}
                  onChange={(e) => setEditableState(e.target.value)}
                  placeholder="State"
                  className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-2.5 py-1.5"
                  aria-label="Confirm state"
                />
              </div>
            </div>
            {result.gisValidation?.matchingDistricts && result.gisValidation.matchingDistricts.length > 1 && (
              <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-lg p-2 text-[11px] text-[#92400E]">
                Duplicate village match found across districts ({result.gisValidation.matchingDistricts.join(', ')}). Please confirm the exact District above.
              </div>
            )}
            {(result.draft.villageAmbiguous || result.gisValidation?.villageAmbiguous) && (
              <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-lg p-2 text-[11px] text-[#92400E]">
                Multiple village names detected ({(result.draft.villageCandidates || result.gisValidation?.villageCandidates || []).join(', ')}). Please enter or confirm the exact Village Name above.
              </div>
            )}
            {!editableVillage.trim() && !(result.draft.villageAmbiguous || result.gisValidation?.villageAmbiguous) && (
              <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-lg p-2 text-[11px] text-[#92400E]">
                No village name was detected in your complaint. Please enter or confirm your Village Name above.
              </div>
            )}
          </div>

          {result.gisValidation && (
            <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-2.5 text-[11px] space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>GIS Validation:</strong> {result.gisValidation.jurisdictionStatus}
                </span>
                <span>
                  <strong>Dept Routing Candidate:</strong> {result.gisValidation.recommendedDepartmentCode}
                </span>
              </div>
              {result.gisValidation.uncertaintyReason && (
                <div className="text-[#92400E]">{result.gisValidation.uncertaintyReason}</div>
              )}
              {result.gisValidation.nearbyProjects && result.gisValidation.nearbyProjects.length > 0 && (
                <div className="text-[#0F8B83]">
                  <strong>Nearby Projects:</strong>{' '}
                  {result.gisValidation.nearbyProjects.map((p) => `${p.referenceId} (${p.matchReason})`).join(', ')}
                </div>
              )}
            </div>
          )}

          {result.draft.missingInformation.length > 0 && (
            <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-lg p-2 text-[11px] text-[#92400E] flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Missing details: {result.draft.missingInformation.join(', ')}</span>
            </div>
          )}

          {result.duplicateAnalysis.hasPotentialDuplicates && (
            <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-lg p-2 text-[11px] text-[#92400E]">
              <strong>Potential Related Records:</strong> {result.duplicateAnalysis.relatedReferences.join(', ')} —{' '}
              {result.duplicateAnalysis.similarityExplanation}
            </div>
          )}

          {/* Agentic Grievance Officer: RAG Case Memory, Policy Gate & SLA Prediction */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
            <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-2.5 space-y-1">
              <div className="font-bold text-[#0B1729] flex items-center justify-between gap-1">
                <span>Autonomous Execution &amp; Policy Gate</span>
                {result.policyEvaluation.activePolicyVersion && (
                  <span className="px-1.5 py-0.5 rounded bg-[#102A43] text-white text-[10px] font-bold">
                    {result.policyEvaluation.activePolicyVersion}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`px-1.5 py-0.5 rounded font-semibold border text-[10px] ${
                    result.policyEvaluation.humanReviewRequired || result.policyEvaluation.sensitiveCase
                      ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      : 'bg-[#F0FDF4] text-[#0F8B83] border-[#BBF7D0]'
                  }`}
                >
                  {result.policyEvaluation.humanReviewRequired
                    ? 'Human Review Gate Active'
                    : result.policyEvaluation.outcome.replace(/_/g, ' ')}
                </span>
                <span className="text-[10px] text-[#627D98]">
                  Confidence: {result.policyEvaluation.confidenceBand}
                </span>
              </div>
              {result.policyEvaluation.effectiveDepartmentId && (
                <div className="text-[10px] text-[#102A43] bg-white border border-[#D8E2EC] rounded p-1.5 space-y-0.5">
                  <div>
                    <strong>Route:</strong> {result.policyEvaluation.effectiveDepartmentId}{' '}
                    ({result.policyEvaluation.effectiveDepartmentName})
                  </div>
                  <div>
                    <strong>SLA:</strong> {result.policyEvaluation.effectiveSlaDays}d → due{' '}
                    <strong>{result.policyEvaluation.effectiveDueDate}</strong> •{' '}
                    <strong>Esc:</strong> {result.policyEvaluation.escalationHours || '24|12'}
                  </div>
                  <div>
                    <strong>Evidence:</strong> {result.policyEvaluation.evidenceMode || 'original_rules'} •{' '}
                    <strong>Rule:</strong> {result.policyEvaluation.ruleSource}
                  </div>
                  {result.policyEvaluation.missingFields && result.policyEvaluation.missingFields.length > 0 && (
                    <div className="text-[#92400E]">
                      <strong>Missing fields:</strong>{' '}
                      {result.policyEvaluation.missingFields.map((m) => m.fieldId).join(', ')}
                    </div>
                  )}
                </div>
              )}
              <div className="text-[#486581] leading-snug">{result.policyEvaluation.policyReason}</div>
            </div>

            <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-2.5 space-y-1">
              <div className="font-bold text-[#0B1729]">
                Vector RAG Memory • Past Precedents ({result.similarCases?.length || 0})
              </div>
              {result.similarCases && result.similarCases.length > 0 ? (
                <ul className="space-y-1 text-[#486581]">
                  {result.similarCases.slice(0, 2).map((sc) => (
                    <li key={sc.referenceId} className="leading-snug">
                      <span className="font-mono font-semibold text-[#0F8B83]">{sc.referenceId}</span>{' '}
                      ({Math.round(sc.similarityScore * 100)}%): {sc.title}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[#627D98]">
                  {result.ragCaseExplanation || 'No matching historical cases found in indexed case memory.'}
                </div>
              )}
            </div>

            <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-2.5 space-y-1">
              <div className="font-bold text-[#0B1729]">Proactive SLA Breach Alert</div>
              {result.slaPrediction ? (
                <div className="text-[#486581] space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded font-semibold border text-[10px] ${
                        result.slaPrediction.delayRisk === 'HIGH'
                          ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                          : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      }`}
                    >
                      {result.slaPrediction.delayRisk} BREACH RISK
                    </span>
                    <span>Est.: {result.slaPrediction.remainingHours}h</span>
                  </div>
                  <div className="leading-snug">{result.slaPrediction.explanation}</div>
                </div>
              ) : (
                <div className="text-[#627D98]">
                  Urgency: <strong>{result.draft.urgency}</strong>. Proactive SLA breach monitoring activates upon department routing.
                </div>
              )}
            </div>
          </div>

          {routeError && (
            <div className="bg-[#FEE2E2] border border-[#FCA5A5] rounded-lg p-2 text-[11px] text-[#991B1B]">
              {routeError}
            </div>
          )}

          {routedResult && (
            <div className="bg-[#E6FAF7] border border-[#99E6DC] rounded-lg p-3 text-[11px] text-[#0B6E68] space-y-1">
              <div className="font-bold">Grievance Submitted &amp; Routed</div>
              <div>
                <strong>Reference:</strong> {routedResult.grievanceReference} • <strong>Tracking Token:</strong>{' '}
                <code className="font-mono">{routedResult.trackingToken}</code>
              </div>
              <div>
                <strong>Status:</strong> {routedResult.status} • <strong>Department:</strong> {routedResult.departmentCode} (
                {routedResult.assignmentStatus})
              </div>
              <div>{routedResult.message}</div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={
                submittingRoute ||
                !editableDistrict.trim() ||
                (result.validationStatus !== undefined && result.validationStatus.startsWith('INVALID_'))
              }
              onClick={async () => {
                if (!result) return;
                setSubmittingRoute(true);
                setRouteError(null);
                try {
                  const res = await confirmVoiceIntakeAndRoute({
                    traceId: result.traceId,
                    citizenConfirmed: true,
                    title: editableTitle,
                    category: result.classification.category,
                    categoryId: result.classification.categoryId || result.draft.categoryId || undefined,
                    subcategory: result.classification.subcategory,
                    description: editableDesc,
                    district: editableDistrict.trim(),
                    block: editableBlock.trim() || undefined,
                    village: editableVillage.trim() || undefined,
                    urgency: result.draft.urgency,
                    detectedLanguage: result.draft.detectedLanguage,
                    audioReferenceId,
                    originalTranscript: originalTranscript || result.draft.originalTranscript || editableDesc,
                    confidence: result.classification.confidence,
                    sensitiveCase: result.policyEvaluation.sensitiveCase,
                    humanReviewRequired: result.policyEvaluation.humanReviewRequired,
                    policyOutcome: result.policyEvaluation.outcome,
                    policyReason: result.policyEvaluation.policyReason,
                    consentGiven: true,
                  });
                  setRoutedResult(res);
                } catch (err: any) {
                  setRouteError(err?.response?.data?.message || 'Unable to route grievance via backend governance API.');
                } finally {
                  setSubmittingRoute(false);
                }
              }}
              className="px-4 py-1.5 bg-[#0F8B83] hover:bg-[#0B6E68] text-white rounded-xl font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{submittingRoute ? 'Routing...' : 'Confirm & Route Grievance'}</span>
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="px-3 py-1.5 bg-[#E6FAF7] text-[#0B6E68] border border-[#99E6DC] rounded-xl font-semibold"
            >
              Populate Form Only
            </button>
            <button
              type="button"
              onClick={() => setResult(null)}
              className="px-3.5 py-2 bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl font-semibold text-[#486581] hover:text-[#0B1729]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
