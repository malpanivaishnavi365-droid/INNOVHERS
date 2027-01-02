import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  X,
  RotateCcw,
  Volume2,
  Pause,
  Play,
  Send,
  MessageSquare,
} from 'lucide-react';
import {
  runCitizenAiIntake,
  transcribeCitizenAudio,
  confirmVoiceIntakeAndRoute,
  runVoiceConversationTurn,
  synthesizeAssistantSpeech,
  CitizenIntakeDraft,
  VoiceConversationStage,
  VoiceConversationState,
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
import { detectSensitiveDataInText } from '../utils/sensitiveDataGuard';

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
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [submittingRoute, setSubmittingRoute] = useState(false);

  // Two-Way Conversational AI Voice Assistant state
  const [convMode, setConvMode] = useState<boolean>(true);
  const [convSessionId, setConvSessionId] = useState<string | null>(null);
  const [convStage, setConvStage] = useState<VoiceConversationStage>('INITIAL_COMPLAINT');
  const [convState, setConvState] = useState<VoiceConversationState | null>(null);
  const [convBusy, setConvBusy] = useState<boolean>(false);
  const [convReplyInput, setConvReplyInput] = useState<string>('');
  const [convMessages, setConvMessages] = useState<
    Array<{
      id: string;
      role: 'citizen' | 'assistant';
      text: string;
      audioUrl?: string | null;
      ttsStatus?: 'SYNTHESIZED' | 'TTS_FAILED';
      playbackStatus?: 'PLAYING' | 'PLAYED' | 'FAILED' | 'PAUSED' | 'PENDING';
      ttsError?: string | null;
    }>
  >([]);
  const assistantAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const [isAssistantSpeaking, setIsAssistantSpeaking] = useState<boolean>(false);
  const [isAssistantPaused, setIsAssistantPaused] = useState<boolean>(false);

  const isLoopbackDevice = (label: string) =>
    /stereo mix|what u hear|loopback|wave out|stereo-mix/i.test(label || '');

  const refreshAudioDevices = React.useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const allMics = devices.filter((d) => d.kind === 'audioinput');
      const physicalMics = allMics.filter((d) => !isLoopbackDevice(d.label));
      const orderedMics = physicalMics.length > 0 ? physicalMics : allMics;
      setAudioDevices(orderedMics);

      const currentDevice = allMics.find((d) => d.deviceId === selectedMicId);
      const currentIsLoopback = currentDevice ? isLoopbackDevice(currentDevice.label) : false;

      if (orderedMics.length > 0 && (!selectedMicId || !currentDevice || currentIsLoopback)) {
        const preferred =
          orderedMics.find((d) => d.deviceId === 'default' && !isLoopbackDevice(d.label)) ||
          orderedMics.find((d) => /microphone|mic|headset|array/i.test(d.label)) ||
          orderedMics[0];
        if (preferred) {
          setSelectedMicId(preferred.deviceId);
        }
      }
    } catch {
      // ignore
    }
  }, [selectedMicId]);

  React.useEffect(() => {
    refreshAudioDevices();
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md?.addEventListener) return;
    md.addEventListener('devicechange', refreshAudioDevices);
    return () => {
      md.removeEventListener('devicechange', refreshAudioDevices);
    };
  }, [refreshAudioDevices]);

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
  const speechRecognitionRef = React.useRef<any>(null);
  const speechTranscriptRef = React.useRef<string>('');
  const speechErrorRef = React.useRef<string | null>(null);
  const speechEndResolverRef = React.useRef<(() => void) | null>(null);

  const stopBrowserSpeechRecognition = React.useCallback((): Promise<void> => {
    const rec = speechRecognitionRef.current;
    speechRecognitionRef.current = null;
    if (!rec) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        speechEndResolverRef.current = null;
        resolve();
      };
      speechEndResolverRef.current = done;
      window.setTimeout(done, 650);
      try {
        rec.stop();
      } catch {
        done();
      }
    });
  }, []);

  const startBrowserSpeechRecognition = React.useCallback((langCode: 'mr' | 'hi' | 'en') => {
    speechTranscriptRef.current = '';
    speechErrorRef.current = null;
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      speechErrorRef.current = 'unsupported';
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = langCode === 'mr' ? 'mr-IN' : langCode === 'hi' ? 'hi-IN' : 'en-IN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event: any) => {
        let finalTranscript = '';
        let interimTranscript = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const piece = event.results[i]?.[0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalTranscript += piece + ' ';
          } else {
            interimTranscript += piece;
          }
        }
        const combined = `${finalTranscript}${interimTranscript}`.trim();
        if (combined) {
          speechTranscriptRef.current = combined;
          setIntakeState((prev) => ({ ...prev, inputText: combined }));
        }
      };
      rec.onend = () => {
        speechEndResolverRef.current?.();
      };
      rec.onerror = (ev: any) => {
        speechErrorRef.current = ev?.error || 'speech-error';
        speechEndResolverRef.current?.();
      };
      rec.start();
      speechRecognitionRef.current = rec;
    } catch {
      speechRecognitionRef.current = null;
      speechErrorRef.current = 'start-failed';
    }
  }, []);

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

  const stopAssistantVoice = React.useCallback(() => {
    if (assistantAudioRef.current) {
      assistantAudioRef.current.pause();
      assistantAudioRef.current.currentTime = 0;
    }
    setIsAssistantSpeaking(false);
    setIsAssistantPaused(false);
  }, []);

  const resetComplaintSession = React.useCallback(() => {
    stopAssistantVoice();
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
    setConvSessionId(null);
    setConvStage('INITIAL_COMPLAINT');
    setConvState(null);
    setConvMessages([]);
    setConvReplyInput('');
    onResetSession?.();
    return nextSessionId;
  }, [stopAssistantVoice]);

  const playAssistantAudio = React.useCallback(
    async (msgId: string, audioBase64?: string | null, mimeType?: string | null, existingUrl?: string | null) => {
      let audioUrl = existingUrl || null;
      if (!audioUrl && audioBase64) {
        try {
          const bin = atob(audioBase64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) {
            bytes[i] = bin.charCodeAt(i);
          }
          const blob = new Blob([bytes], { type: mimeType || 'audio/mpeg' });
          audioUrl = URL.createObjectURL(blob);
        } catch {
          setConvMessages((prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, playbackStatus: 'FAILED', ttsError: 'Invalid audio stream.' } : m))
          );
          return;
        }
      }
      if (!audioUrl) {
        setConvMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, playbackStatus: 'FAILED' } : m))
        );
        return;
      }

      stopAssistantVoice();
      const audioEl = assistantAudioRef.current || new Audio();
      assistantAudioRef.current = audioEl;
      audioEl.src = audioUrl;

      audioEl.onplay = () => {
        setIsAssistantSpeaking(true);
        setIsAssistantPaused(false);
        setConvMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, audioUrl, playbackStatus: 'PLAYING' } : m))
        );
      };
      audioEl.onpause = () => {
        if (!audioEl.ended) {
          setIsAssistantSpeaking(false);
          setIsAssistantPaused(true);
          setConvMessages((prev) =>
            prev.map((m) => (m.id === msgId ? { ...m, playbackStatus: 'PAUSED' } : m))
          );
        }
      };
      audioEl.onended = () => {
        setIsAssistantSpeaking(false);
        setIsAssistantPaused(false);
        setConvMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, playbackStatus: 'PLAYED' } : m))
        );
      };
      audioEl.onerror = () => {
        setIsAssistantSpeaking(false);
        setIsAssistantPaused(false);
        setConvMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, playbackStatus: 'FAILED', ttsError: 'Browser audio playback failed.' } : m))
        );
      };

      try {
        await audioEl.play();
      } catch {
        setIsAssistantSpeaking(false);
        setConvMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  audioUrl,
                  playbackStatus: 'FAILED',
                  ttsError: 'Auto-playback blocked by browser; click Replay Voice.',
                }
              : m
          )
        );
      }
    },
    [stopAssistantVoice]
  );

  const handleConversationTurn = React.useCallback(
    async (userText: string, overrideStage?: VoiceConversationStage) => {
      const trimmed = userText.trim();
      if (!trimmed && convStage === 'INITIAL_COMPLAINT') return;
      const activeStage = overrideStage || convStage;
      const citizenMsgId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (trimmed) {
        setConvMessages((prev) => [
          ...prev,
          { id: citizenMsgId, role: 'citizen', text: trimmed },
        ]);
      }
      setConvBusy(true);
      setVoiceError(null);
      setRouteError(null);

      try {
        const turnRes = await runVoiceConversationTurn({
          sessionId: convSessionId,
          stage: activeStage,
          userText: trimmed,
          preferredLanguage: language,
          state: convState,
        });

        setConvSessionId(turnRes.sessionId);
        setConvStage(turnRes.nextStage);
        setConvState(turnRes.state);

        // Synchronize structured draft with the Jan Aavashyakta form
        const syncedDraft: CitizenIntakeDraft = {
          workflowType: 'JAN_AAVASHYAKTA',
          detectedLanguage: (turnRes.state.detectedLanguage as 'mr' | 'hi' | 'en') || language,
          title: turnRes.state.title || 'Civic Development Request',
          category: turnRes.state.category || 'DRINKING_WATER',
          categoryId: turnRes.state.categoryId || null,
          subcategory: turnRes.state.subcategory || 'General',
          description: turnRes.state.description || turnRes.state.originalComplaint || trimmed,
          state: turnRes.state.state || null,
          district: turnRes.state.district || _district || null,
          block: turnRes.state.block || null,
          village: turnRes.state.village || null,
          recommendedDepartmentCode: turnRes.state.recommendedDepartmentCode || null,
          originalTranscript: turnRes.state.originalComplaint || trimmed,
          urgency: (turnRes.state.urgency as 'LOW' | 'MEDIUM' | 'HIGH') || 'MEDIUM',
          missingInformation: turnRes.missingFields || [],
          supportingEvidenceHints: turnRes.state.attachmentsNote ? [turnRes.state.attachmentsNote] : [],
          requiresConfirmation: true,
          responseMessage: turnRes.assistantText,
        };
        setIntakeState((prev) => ({
          ...prev,
          inputText: turnRes.state.originalComplaint || prev.inputText,
          editableTitle: syncedDraft.title,
          editableDesc: syncedDraft.description,
          editableState: syncedDraft.state || '',
          editableDistrict: syncedDraft.district || '',
          editableBlock: syncedDraft.block || '',
          editableVillage: syncedDraft.village || '',
          voiceError: turnRes.safetyNotice || prev.voiceError,
        }));
        onDraftPrepared?.(syncedDraft);

        const assistantMsgId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        setConvMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: 'assistant',
            text: turnRes.assistantText,
            ttsStatus: turnRes.ttsStatus,
            playbackStatus: turnRes.ttsStatus === 'SYNTHESIZED' ? 'PENDING' : 'FAILED',
            ttsError: turnRes.ttsError || null,
          },
        ]);

        if (turnRes.ttsStatus === 'SYNTHESIZED' && turnRes.audioBase64) {
          void playAssistantAudio(assistantMsgId, turnRes.audioBase64, turnRes.audioMimeType);
        }

        // Submit and route ONLY after explicit citizen final confirmation
        if (turnRes.readyToSubmit && turnRes.nextStage === 'READY_TO_SUBMIT') {
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setRouteError('You are offline. Your draft has been synced to the form below so you can save or auto-retry when back online.');
            return;
          }
          setSubmittingRoute(true);
          try {
            const routed = await confirmVoiceIntakeAndRoute({
              traceId: turnRes.traceId,
              citizenConfirmed: true,
              title: syncedDraft.title,
              category: syncedDraft.category,
              categoryId: syncedDraft.categoryId || undefined,
              subcategory: syncedDraft.subcategory || undefined,
              description: syncedDraft.description,
              district: syncedDraft.district || _district || 'Unverified',
              state: syncedDraft.state || undefined,
              block: syncedDraft.block || undefined,
              village: syncedDraft.village || undefined,
              urgency: syncedDraft.urgency,
              detectedLanguage: syncedDraft.detectedLanguage,
              audioReferenceId: audioReferenceId,
              originalTranscript: syncedDraft.originalTranscript,
              confidence: turnRes.state.confidence ?? 0.85,
              sensitiveCase: Boolean(turnRes.state.sensitiveCase),
              humanReviewRequired: Boolean(turnRes.state.humanReviewRequired),
              policyOutcome: turnRes.state.policyOutcome || 'HUMAN_REVIEW',
              policyReason: turnRes.state.policyReason || 'Explicit citizen voice confirmation received.',
              consentGiven: true,
            });
            setRoutedResult(routed);
          } catch (submitErr: any) {
            setRouteError(submitErr?.response?.data?.message || 'Unable to register complaint right now. Your structured details remain preserved below.');
          } finally {
            setSubmittingRoute(false);
          }
        }
      } catch (err: any) {
        setVoiceError(
          err?.response?.data?.detail ||
            err?.message ||
            'Conversational voice assistant service unavailable. You can still type or submit your complaint below.'
        );
      } finally {
        setConvBusy(false);
      }
    },
    [
      _district,
      audioReferenceId,
      convSessionId,
      convStage,
      convState,
      language,
      onDraftPrepared,
      playAssistantAudio,
    ]
  );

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
      if (res.status === 'TRANSCRIBED' && res.transcript) {
        setIntakeState((prev) => applyTranscriptionResult(prev, targetSessionId, res));
        if (convMode) {
          void handleConversationTurn(res.transcript);
        }
      } else if (speechTranscriptRef.current.trim()) {
        const browserText = speechTranscriptRef.current.trim();
        setIntakeState((prev) =>
          applyTranscriptionResult(prev, targetSessionId, {
            ...res,
            status: 'TRANSCRIBED',
            transcript: browserText,
            detectedLanguage: res.detectedLanguage || language,
            provider: 'browser-speech-fallback',
            usedFallback: true,
            message: `Transcribed via browser speech recognition (${language.toUpperCase()}).`,
          })
        );
        if (convMode) {
          void handleConversationTurn(browserText);
        }
      } else {
        setIntakeState((prev) => applyTranscriptionResult(prev, targetSessionId, res));
      }
    } catch (err: any) {
      if (targetSessionId !== sessionIdRef.current) return;
      const browserText = speechTranscriptRef.current.trim();
      if (browserText) {
        setIntakeState((prev) =>
          applyTranscriptionResult(prev, targetSessionId, {
            traceId: `browser-${Date.now()}`,
            status: 'TRANSCRIBED',
            transcript: browserText,
            detectedLanguage: language,
            audioReferenceId: `AUD-WEB-${Date.now().toString(36).toUpperCase()}`,
            mimeType: blob.type || 'audio/webm',
            byteLength: blob.size,
            provider: 'browser-speech-fallback',
            model: 'WebSpeechAPI',
            latencyMs: 0,
            usedFallback: true,
            message: `Transcribed via browser speech recognition (${language.toUpperCase()}).`,
          })
        );
        return;
      }
      const status = err?.response?.status;
      const detail = err?.response?.data?.detail || err?.response?.data?.message;
      const isTimeout = err?.code === 'ECONNABORTED';
      const isNetwork = !err?.response && !isTimeout;
      const errorMsg = detail
        ? `Transcription error: ${detail}`
        : isTimeout
        ? 'Audio was recorded, but transcription timed out. Click Retry Transcription or type your complaint below.'
        : isNetwork
        ? 'Network error while uploading audio for transcription. Check your connection and click Retry Transcription.'
        : status === 503
        ? 'Transcription service is temporarily unavailable (503). Click Retry Transcription or type below.'
        : status
        ? `Audio was recorded, but transcription service returned HTTP ${status}. Click Retry Transcription or type your complaint below.`
        : 'Audio was recorded, but automatic transcription failed. Click Retry Transcription or type your complaint below.';
      setIntakeState((prev) => applyTranscriptionError(prev, targetSessionId, errorMsg));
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
    stopAssistantVoice();
    const isContinuingConversation =
      convMode && convStage !== 'INITIAL_COMPLAINT' && convStage !== 'CANCELLED' && convStage !== 'READY_TO_SUBMIT';
    const newSessionId = isContinuingConversation ? sessionIdRef.current : resetComplaintSession();
    if (isContinuingConversation && recordedAudioUrlRef.current) {
      URL.revokeObjectURL(recordedAudioUrlRef.current);
      recordedAudioUrlRef.current = null;
    }
    try {
      const audioConstraint: MediaTrackConstraints | boolean = selectedMicId
        ? { deviceId: { exact: selectedMicId } }
        : true;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      refreshAudioDevices();
      if (newSessionId !== sessionIdRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      startAudioMonitor(stream);
      startBrowserSpeechRecognition(language);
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
        await stopBrowserSpeechRecognition();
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
                    'No audio bytes were recorded. Please check your microphone permission for this site in your browser address bar and try again.',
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
    const sensitiveFound = detectSensitiveDataInText(currentText);
    if (sensitiveFound.length > 0) {
      setVoiceError(
        `Sensitive personal/confidential data captured (${sensitiveFound.join(', ')}). Request will NOT be submitted. Please remove sensitive data before preparing a public complaint.`
      );
      return;
    }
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
      VERIFIED: 'bg-[#E8EFEA] text-[#264839] border-[#BCD2C4]',
      NEEDS_CONFIRMATION: 'bg-[#FAF4E8] text-[#875B1E] border-[#EAD7BC]',
      PENDING_VERIFICATION: 'bg-[#EEF2F6] text-[#3B4F66] border-[#CBD5E1]',
      NOT_FOUND: 'bg-[#F5F3ED] text-[#6B7280] border-[#E5E1D7]',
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
    <div className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#315B48]">
          <Sparkles className="h-4 w-4" />
          <span>Multilingual AI Intake Assistant (Marathi / Hindi / English)</span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setConvMode((v) => !v)}
            className={`px-2.5 py-1 rounded-lg font-semibold border flex items-center gap-1 ${
              convMode
                ? 'bg-[#EFF5FD] text-[#0755B8] border-[#BFDBFE]'
                : 'bg-white text-[#5B635D] border-[#E5E1D7]'
            }`}
            title="Toggle Two-Way Conversational AI Voice Assistant"
          >
            <Volume2 className="h-3 w-3" />
            <span>{convMode ? '2-Way AI Voice: ON' : '2-Way AI Voice: OFF'}</span>
          </button>
          {[
            { code: 'mr', label: 'मराठी' },
            { code: 'hi', label: 'हिन्दी' },
            { code: 'en', label: 'English' },
          ].map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setLanguage(l.code as 'mr' | 'hi' | 'en')}
              className={`px-2.5 py-1 rounded-lg font-semibold border ${
                language === l.code
                  ? 'bg-[#315B48] text-white border-[#315B48]'
                  : 'bg-white text-[#343A35] border-[#E5E1D7]'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleAnalyze} className="space-y-2.5 text-xs">
        <textarea
          rows={2}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={
            language === 'mr'
              ? 'तुमची मागणी किंवा निरीक्षण मराठीत लिहा किंवा बोला...'
              : language === 'hi'
              ? 'अपनी आवश्यकता या अवलोकन हिन्दी में लिखें या बोलें...'
              : 'Describe a village development need or ground observation in Marathi, Hindi, or English...'
          }
          className="w-full bg-white border border-[#E5E1D7] rounded-xl px-3 py-2 text-[#343A35]"
        />
        {voiceError && <div className="text-[11px] text-[#874532]">{voiceError}</div>}
        {transcriptionSuccess && (
          <div className="text-[11px] text-[#264839] font-medium">{transcriptionSuccess}</div>
        )}
        {transcribing && (
          <div className="text-[11px] text-[#315B48] font-semibold animate-pulse">
            Transcribing voice complaint into {language.toUpperCase()}...
          </div>
        )}
        {recordingAudio && (
          <div className="flex items-center gap-2 text-[11px] text-[#264839]">
            <span className="font-semibold">Recording {formatDuration(recordingSeconds)}</span>
            <div className="h-2 flex-1 bg-[#E5E1D7] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#315B48] transition-all duration-75"
                style={{ width: `${Math.max(4, micLevel)}%` }}
              />
            </div>
          </div>
        )}
        {recordedAudioUrl && (
          <div className="flex flex-wrap items-center gap-2 bg-white border border-[#E5E1D7] rounded-lg p-2">
            <span className="text-[11px] font-semibold text-[#315B48]">
              Recorded Audio{audioReferenceId ? ` (${audioReferenceId})` : ''}{recordingSeconds > 0 ? ` • ${formatDuration(recordingSeconds)}` : ''}:
            </span>
            <audio
              controls
              src={recordedAudioUrl}
              onLoadedMetadata={(e) => {
                const audioEl = e.currentTarget;
                if (audioEl.duration === Infinity || Number.isNaN(audioEl.duration)) {
                  audioEl.currentTime = 1e101;
                  const resetToStart = () => {
                    audioEl.currentTime = 0;
                    audioEl.removeEventListener('timeupdate', resetToStart);
                  };
                  audioEl.addEventListener('timeupdate', resetToStart);
                }
              }}
              className="h-7 flex-1 min-w-[160px]"
            />
            {lastRecordedBlobRef.current && (
              <button
                type="button"
                disabled={transcribing}
                onClick={() =>
                  lastRecordedBlobRef.current &&
                  runBackendTranscription(lastRecordedBlobRef.current, recordingSeconds)
                }
                className="px-2.5 py-1 rounded-md border border-[#E5E1D7] text-[11px] font-semibold text-[#343A35] hover:bg-[#F5F3ED] flex items-center gap-1 disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Retry Transcription</span>
              </button>
            )}
          </div>
        )}
        {originalTranscript && originalTranscript !== inputText.trim() && (
          <div className="text-[11px] text-[#5B635D]">
            Original Transcript preserved: &ldquo;{originalTranscript}&rdquo;
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleVoiceToggle}
            className={`px-3 py-1.5 rounded-lg font-semibold border flex items-center gap-1.5 ${
              recordingAudio
                ? 'bg-[#A65D48] text-white border-[#A65D48]'
                : 'bg-white text-[#343A35] border-[#E5E1D7]'
            }`}
          >
            {recordingAudio ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5 text-[#315B48]" />}
            <span>
              {recordingAudio
                ? `Stop Recording (${formatDuration(recordingSeconds)})`
                : 'Voice Input'}
            </span>
          </button>
          {!recordingAudio && audioDevices.length > 0 && (
            <select
              aria-label="Select microphone"
              value={selectedMicId}
              onChange={(e) => setSelectedMicId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5E1D7] bg-white text-[#343A35] text-[11px] max-w-[240px] truncate"
            >
              {audioDevices.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Microphone ${idx + 1}`}
                </option>
              ))}
            </select>
          )}
          {recordingAudio && (
            <button
              type="button"
              onClick={handleCancelRecording}
              className="px-3 py-1.5 rounded-lg font-semibold border border-[#E5E1D7] bg-white text-[#874532] hover:bg-[#F9ECE8] flex items-center gap-1"
            >
              <X className="h-3.5 w-3.5" />
              <span>Cancel Recording</span>
            </button>
          )}
          <button
            type="submit"
            disabled={loading || recordingAudio || inputText.trim().length < 3}
            className="px-4 py-1.5 bg-[#315B48] hover:bg-[#264839] text-white rounded-lg font-bold disabled:opacity-50"
          >
            {loading ? 'Structuring Draft...' : 'Prepare Structured Draft'}
          </button>
          {convMode && convMessages.length === 0 && inputText.trim().length >= 3 && (
            <button
              type="button"
              disabled={convBusy || recordingAudio}
              onClick={() => void handleConversationTurn(inputText, 'INITIAL_COMPLAINT')}
              className="px-3.5 py-1.5 bg-[#0755B8] hover:bg-[#064599] text-white rounded-lg font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>{convBusy ? 'Starting AI Voice...' : 'Start 2-Way Voice Assistant'}</span>
            </button>
          )}
          {!recordingAudio && (inputText || result || recordedAudioUrl || voiceError || transcriptionSuccess || transcribing || convMessages.length > 0) && (
            <button
              type="button"
              onClick={resetComplaintSession}
              className="px-3 py-1.5 rounded-lg font-semibold border border-[#E5E1D7] bg-white text-[#5B635D] hover:bg-[#F5F3ED] flex items-center gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Clear / New Complaint</span>
            </button>
          )}
        </div>
      </form>

      {/* Two-Way Conversational AI Voice Assistant */}
      {(convMessages.length > 0 || convBusy) && (
        <div className="bg-white border border-[#BFDBFE] rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E1D7] pb-2">
            <div className="flex items-center gap-2">
              <Volume2 className={`h-4 w-4 ${isAssistantSpeaking ? 'text-[#0F6E6A] animate-pulse' : 'text-[#0755B8]'}`} />
              <span className="font-bold text-[#102A43]">
                Conversational AI Voice Assistant
              </span>
              <span className="px-2 py-0.5 rounded bg-[#EFF5FD] text-[#0755B8] text-[10px] font-semibold">
                {convStage.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {isAssistantSpeaking && (
                <button
                  type="button"
                  onClick={() => assistantAudioRef.current?.pause()}
                  className="px-2 py-1 rounded border border-[#E5E1D7] text-[11px] font-semibold flex items-center gap-1 hover:bg-[#F5F3ED]"
                >
                  <Pause className="h-3 w-3" />
                  <span>Pause Voice</span>
                </button>
              )}
              {isAssistantPaused && (
                <button
                  type="button"
                  onClick={() => void assistantAudioRef.current?.play().catch(() => {})}
                  className="px-2 py-1 rounded border border-[#E5E1D7] text-[11px] font-semibold flex items-center gap-1 hover:bg-[#F5F3ED]"
                >
                  <Play className="h-3 w-3" />
                  <span>Resume Voice</span>
                </button>
              )}
              {(isAssistantSpeaking || isAssistantPaused) && (
                <button
                  type="button"
                  onClick={stopAssistantVoice}
                  className="px-2 py-1 rounded border border-[#E5E1D7] text-[11px] font-semibold text-[#874532] hover:bg-[#F9ECE8]"
                >
                  Stop Voice
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {convMessages.map((msg) => (
              <div
                key={msg.id}
                className={`p-2.5 rounded-lg border ${
                  msg.role === 'assistant'
                    ? 'bg-[#F7F9F8] border-[#D9E2E3] text-[#102A43]'
                    : 'bg-[#F0FDF4] border-[#BBF7D0] text-[#14532D] ml-6'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-bold text-[10px] uppercase tracking-wider">
                    {msg.role === 'assistant' ? 'NIRIKSHAN AI Assistant' : 'Citizen'}
                  </span>
                  {msg.role === 'assistant' && (
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-semibold ${
                          msg.playbackStatus === 'FAILED' || msg.ttsStatus === 'TTS_FAILED'
                            ? 'text-[#B91C1C]'
                            : 'text-[#0F6E6A]'
                        }`}
                      >
                        {msg.playbackStatus === 'PLAYING'
                          ? 'Speaking...'
                          : msg.playbackStatus === 'PLAYED'
                          ? 'Spoken (AI Voice)'
                          : msg.playbackStatus === 'PAUSED'
                          ? 'Paused'
                          : msg.ttsError || 'Voice playback failed'}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (msg.audioUrl) {
                            void playAssistantAudio(msg.id, null, null, msg.audioUrl);
                          } else {
                            const tts = await synthesizeAssistantSpeech(msg.text, language);
                            if (tts.status === 'SYNTHESIZED' && tts.audioBase64) {
                              void playAssistantAudio(msg.id, tts.audioBase64, tts.mimeType);
                            }
                          }
                        }}
                        className="px-2 py-0.5 rounded border border-[#D9E2E3] bg-white text-[10px] font-semibold hover:bg-[#F5F3ED]"
                      >
                        Repeat Question
                      </button>
                    </div>
                  )}
                </div>
                <div className="text-xs leading-relaxed">{msg.text}</div>
              </div>
            ))}
            {convBusy && (
              <div className="text-[11px] text-[#0755B8] font-semibold animate-pulse">
                AI Assistant is understanding and generating spoken response...
              </div>
            )}
          </div>

          {convStage !== 'READY_TO_SUBMIT' && convStage !== 'CANCELLED' && (
            <div className="space-y-2 pt-1 border-t border-[#E5E1D7]">
              {(convStage === 'AWAIT_REGISTER_PERMISSION' || convStage === 'AWAIT_FINAL_CONFIRMATION') && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={convBusy || recordingAudio}
                    onClick={() => void handleConversationTurn('Yes, proceed')}
                    className="px-3 py-1.5 rounded-lg bg-[#0F6E6A] text-white font-semibold hover:bg-[#0B5754] disabled:opacity-50"
                  >
                    Yes, Proceed
                  </button>
                  <button
                    type="button"
                    disabled={convBusy || recordingAudio}
                    onClick={() => void handleConversationTurn('No, do not submit')}
                    className="px-3 py-1.5 rounded-lg border border-[#E5E1D7] bg-white text-[#874532] font-semibold hover:bg-[#F9ECE8] disabled:opacity-50"
                  >
                    No / Cancel or Correct
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2 items-center">
                <button
                  type="button"
                  disabled={convBusy}
                  onClick={handleVoiceToggle}
                  className={`px-3 py-1.5 rounded-lg font-semibold border flex items-center gap-1.5 ${
                    recordingAudio
                      ? 'bg-[#A65D48] text-white border-[#A65D48]'
                      : 'bg-[#315B48] text-white border-[#315B48]'
                  }`}
                >
                  {recordingAudio ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  <span>
                    {recordingAudio ? `Stop Answer (${formatDuration(recordingSeconds)})` : 'Speak Answer'}
                  </span>
                </button>
                <input
                  type="text"
                  value={convReplyInput}
                  onChange={(e) => setConvReplyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && convReplyInput.trim() && !convBusy) {
                      e.preventDefault();
                      const txt = convReplyInput;
                      setConvReplyInput('');
                      void handleConversationTurn(txt);
                    }
                  }}
                  placeholder="Or type your answer in English, Hindi, or Marathi..."
                  className="flex-1 min-w-[180px] bg-white border border-[#E5E1D7] rounded-lg px-3 py-1.5 text-xs text-[#102A43]"
                />
                <button
                  type="button"
                  disabled={convBusy || !convReplyInput.trim()}
                  onClick={() => {
                    const txt = convReplyInput;
                    setConvReplyInput('');
                    void handleConversationTurn(txt);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#0755B8] text-white font-semibold flex items-center gap-1 disabled:opacity-50"
                >
                  <Send className="h-3 w-3" />
                  <span>Reply</span>
                </button>
                <label className="px-2.5 py-1.5 rounded-lg border border-[#E5E1D7] bg-white text-[#343A35] font-semibold cursor-pointer hover:bg-[#F5F3ED] text-[11px]">
                  <span>Attach Photo/Doc</span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      void handleConversationTurn(`Attached file: ${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {submittingRoute && (
            <div className="text-[11px] text-[#0F6E6A] font-semibold">
              Registering and routing your confirmed complaint...
            </div>
          )}

          {routedResult && (
            <div className="bg-[#EEF4F0] border border-[#BCD2C4] rounded-lg p-3 space-y-1">
              <div className="font-bold text-[#264839] flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                <span>Complaint Registered &amp; Routed!</span>
              </div>
              <div className="text-xs text-[#102A43]">
                <strong>Reference ID:</strong> <span className="font-mono">{routedResult.grievanceReference}</span> •{' '}
                <strong>Department:</strong> {routedResult.departmentCode} •{' '}
                <strong>Status:</strong> {routedResult.status}
              </div>
              <div className="text-[11px] text-[#486581]">
                Tracking Token: <span className="font-mono">{routedResult.trackingToken}</span>
              </div>
            </div>
          )}

          {routeError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-2.5 text-[11px] text-[#B91C1C]">
              {routeError}
            </div>
          )}
        </div>
      )}

      {/* Citizen Confirmation Gate */}
      {result && (
        <div className="bg-white border border-[#BCD2C4] rounded-xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#264839]">
              Confirmation Gate — Review &amp; Edit Before Submitting
            </span>
            <button type="button" onClick={() => setResult(null)} className="text-[#5B635D]">
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-[11px] text-[#315B48]">{result.draft.responseMessage}</p>
          {result.validationStatus && result.validationStatus !== 'VALID' && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-2.5 text-[11px] text-[#991B1B] space-y-1">
              <div className="font-bold">
                AI Intake Validation: {result.validationStatus.replace(/_/g, ' ')}
              </div>
              <div>{result.validationReason}</div>
            </div>
          )}
          {(result.priorityLevel || result.isConfidential) && (
            <div className="bg-[#F8FAFC] border border-[#DCE3EC] rounded-lg p-2 text-[11px] flex flex-wrap items-center gap-2">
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
                <span className="text-[#475569]">{result.priorityExplanation}</span>
              )}
            </div>
          )}
          {result.followUpQuestions && result.followUpQuestions.length > 0 && (
            <div className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg p-2.5 text-[11px] space-y-1">
              <div className="font-semibold text-[#264839]">Follow-up Details Helpful for Officers:</div>
              <ul className="list-disc pl-4 text-[#5B635D] space-y-0.5">
                {result.followUpQuestions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg p-2.5">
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
                    : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                }`}
              >
                {result.draft.urgency}
              </span>
            </div>
            <div>
              <strong>Language:</strong> {result.draft.detectedLanguage.toUpperCase()} •{' '}
              <span className="text-[#5B635D]">Category Master Verified</span>
            </div>
          </div>

          <div className="space-y-2">
            <input
              value={editableTitle}
              onChange={(e) => setEditableTitle(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-2.5 py-1.5 font-semibold"
              aria-label="Draft title"
            />
            <textarea
              rows={2}
              value={editableDesc}
              onChange={(e) => setEditableDesc(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-2.5 py-1.5"
              aria-label="Draft description"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#5B635D]">Village</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.village ||
                      result.draft.locationVerification?.village
                  )}
                </div>
                <input
                  value={editableVillage}
                  onChange={(e) => setEditableVillage(e.target.value)}
                  placeholder="Village name"
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-2.5 py-1.5 font-semibold"
                  aria-label="Village Name"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#5B635D]">Block</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.block ||
                      result.draft.locationVerification?.block
                  )}
                </div>
                <input
                  value={editableBlock}
                  onChange={(e) => setEditableBlock(e.target.value)}
                  placeholder="Block"
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-2.5 py-1.5"
                  aria-label="Confirm block"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#5B635D]">Tehsil / Taluka</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.tehsil ||
                      result.draft.locationVerification?.tehsil
                  )}
                </div>
                <input
                  value={editableTehsil}
                  onChange={(e) => setEditableTehsil(e.target.value)}
                  placeholder="Tehsil / Taluka"
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-2.5 py-1.5"
                  aria-label="Confirm tehsil"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#5B635D]">District</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.district ||
                      result.draft.locationVerification?.district
                  )}
                </div>
                <input
                  value={editableDistrict}
                  onChange={(e) => setEditableDistrict(e.target.value)}
                  placeholder="Confirm District"
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-2.5 py-1.5"
                  aria-label="Confirm district"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[10px] font-semibold text-[#5B635D]">State</label>
                  {renderLocationStatusBadge(
                    result.gisValidation?.locationVerification?.state ||
                      result.draft.locationVerification?.state
                  )}
                </div>
                <input
                  value={editableState}
                  onChange={(e) => setEditableState(e.target.value)}
                  placeholder="State"
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-2.5 py-1.5"
                  aria-label="Confirm state"
                />
              </div>
            </div>
            {result.gisValidation?.matchingDistricts && result.gisValidation.matchingDistricts.length > 1 && (
              <div className="bg-[#FAF4E8] border border-[#EAD7BC] rounded-lg p-2 text-[11px] text-[#875B1E]">
                Duplicate village match found across districts ({result.gisValidation.matchingDistricts.join(', ')}). Please confirm the exact District above.
              </div>
            )}
            {(result.draft.villageAmbiguous || result.gisValidation?.villageAmbiguous) && (
              <div className="bg-[#FAF4E8] border border-[#EAD7BC] rounded-lg p-2 text-[11px] text-[#875B1E]">
                Multiple village names detected ({(result.draft.villageCandidates || result.gisValidation?.villageCandidates || []).join(', ')}). Please enter or confirm the exact Village Name above.
              </div>
            )}
            {!editableVillage.trim() && !(result.draft.villageAmbiguous || result.gisValidation?.villageAmbiguous) && (
              <div className="bg-[#FAF4E8] border border-[#EAD7BC] rounded-lg p-2 text-[11px] text-[#875B1E]">
                No village name was detected in your complaint. Please enter or confirm your Village Name above.
              </div>
            )}
          </div>

          {result.gisValidation && (
            <div className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg p-2.5 text-[11px] space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>GIS Validation:</strong> {result.gisValidation.jurisdictionStatus}
                </span>
                <span>
                  <strong>Dept Routing Candidate:</strong> {result.gisValidation.recommendedDepartmentCode}
                </span>
              </div>
              {result.gisValidation.uncertaintyReason && (
                <div className="text-[#875B1E]">{result.gisValidation.uncertaintyReason}</div>
              )}
              {result.gisValidation.nearbyProjects && result.gisValidation.nearbyProjects.length > 0 && (
                <div className="text-[#315B48]">
                  <strong>Nearby Projects:</strong>{' '}
                  {result.gisValidation.nearbyProjects.map((p) => `${p.referenceId} (${p.matchReason})`).join(', ')}
                </div>
              )}
            </div>
          )}

          {result.draft.missingInformation.length > 0 && (
            <div className="bg-[#FAF4E8] border border-[#EAD7BC] rounded-lg p-2 text-[11px] text-[#875B1E] flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Missing details: {result.draft.missingInformation.join(', ')}</span>
            </div>
          )}

          {result.duplicateAnalysis.hasPotentialDuplicates && (
            <div className="bg-[#FAF4E8] border border-[#EAD7BC] rounded-lg p-2 text-[11px] text-[#875B1E]">
              <strong>Potential Related Records:</strong> {result.duplicateAnalysis.relatedReferences.join(', ')} —{' '}
              {result.duplicateAnalysis.similarityExplanation}
            </div>
          )}

          {/* Agentic Grievance Officer: RAG Case Memory, Policy Gate & SLA Prediction */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
            <div className="bg-[#F8FAFC] border border-[#DCE3EC] rounded-lg p-2.5 space-y-1">
              <div className="font-bold text-[#17365D]">Autonomous Execution &amp; Policy Gate</div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`px-1.5 py-0.5 rounded font-semibold border text-[10px] ${
                    result.policyEvaluation.humanReviewRequired || result.policyEvaluation.sensitiveCase
                      ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                  }`}
                >
                  {result.policyEvaluation.humanReviewRequired
                    ? 'Human Review Gate Active'
                    : result.policyEvaluation.outcome.replace(/_/g, ' ')}
                </span>
                <span className="text-[10px] text-[#64748B]">
                  Confidence: {result.policyEvaluation.confidenceBand}
                </span>
              </div>
              <div className="text-[#475569] leading-snug">{result.policyEvaluation.policyReason}</div>
            </div>

            <div className="bg-[#F8FAFC] border border-[#DCE3EC] rounded-lg p-2.5 space-y-1">
              <div className="font-bold text-[#17365D]">
                Vector RAG Memory • Past Precedents ({result.similarCases?.length || 0})
              </div>
              {result.similarCases && result.similarCases.length > 0 ? (
                <ul className="space-y-1 text-[#475569]">
                  {result.similarCases.slice(0, 2).map((sc) => (
                    <li key={sc.referenceId} className="leading-snug">
                      <span className="font-mono font-semibold text-[#0755B8]">{sc.referenceId}</span>{' '}
                      ({Math.round(sc.similarityScore * 100)}%): {sc.title}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[#64748B]">
                  {result.ragCaseExplanation || 'No matching historical cases found in indexed case memory.'}
                </div>
              )}
            </div>

            <div className="bg-[#F8FAFC] border border-[#DCE3EC] rounded-lg p-2.5 space-y-1">
              <div className="font-bold text-[#17365D]">Proactive SLA Breach Alert</div>
              {result.slaPrediction ? (
                <div className="text-[#475569] space-y-0.5">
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
                <div className="text-[#64748B]">
                  Urgency: <strong>{result.draft.urgency}</strong>. Proactive SLA breach monitoring activates upon department routing.
                </div>
              )}
            </div>
          </div>

          {routeError && (
            <div className="bg-[#F9ECE8] border border-[#E2C5BD] rounded-lg p-2 text-[11px] text-[#874532]">
              {routeError}
            </div>
          )}

          {routedResult && (
            <div className="bg-[#E8EFEA] border border-[#BCD2C4] rounded-lg p-3 text-[11px] text-[#264839] space-y-1">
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
              className="px-4 py-1.5 bg-[#315B48] text-white rounded-lg font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{submittingRoute ? 'Routing...' : 'Confirm & Route Grievance'}</span>
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="px-3 py-1.5 bg-[#E8EFEA] text-[#264839] border border-[#BCD2C4] rounded-lg font-semibold"
            >
              Populate Form Only
            </button>
            <button
              type="button"
              onClick={() => setResult(null)}
              className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg font-semibold text-[#5B635D]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
