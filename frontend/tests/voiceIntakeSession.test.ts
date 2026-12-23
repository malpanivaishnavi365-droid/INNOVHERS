import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createInitialVoiceIntakeState,
  startNewComplaintSession,
  applyTranscriptionStart,
  applyTranscriptionResult,
  applyTranscriptionError,
  applyStructuredDraftStart,
  applyStructuredDraftResult,
} from '../src/components/voiceIntakeSession.ts';
import type { CitizenIntakeResult, AudioTranscriptionResult } from '../src/api/agentic.ts';

function makeDraftResult(overrides: Partial<CitizenIntakeResult['draft']> = {}): CitizenIntakeResult {
  return {
    traceId: 'trace-1',
    draft: {
      workflowType: 'JAN_AAVASHYAKTA',
      detectedLanguage: 'en',
      originalTranscript: 'Default transcript',
      title: 'Default title',
      category: 'DRINKING_WATER',
      subcategory: 'Pipeline',
      description: 'Default description',
      district: 'Ahilyanagar',
      tehsil: 'Rahata',
      block: 'Rahata',
      state: 'Maharashtra',
      village: 'Pimpalwadi',
      villageName: 'Pimpalwadi',
      urgency: 'HIGH',
      missingInformation: [],
      supportingEvidenceHints: [],
      requiresConfirmation: true,
      responseMessage: 'Review draft',
      ...overrides,
    },
    classification: {
      category: overrides.category || 'DRINKING_WATER',
      subcategory: 'Pipeline',
      confidence: 0.92,
      rationale: 'Keyword match',
    },
    gisValidation: {
      jurisdictionStatus: 'VERIFIED',
      verifiedDistrict: overrides.district,
      verifiedState: overrides.state,
      verifiedTehsil: overrides.tehsil,
      verifiedBlock: overrides.block,
      verifiedVillage: overrides.villageName,
      recommendedDepartmentCode: 'WATER',
      requiresLocationConfirmation: false,
      coordinatesProvided: false,
    },
    similarCases: [],
    duplicateAnalysis: {
      hasPotentialDuplicates: false,
      relatedReferences: [],
      similarityExplanation: '',
    },
    policyEvaluation: {
      outcome: 'AUTO_ELIGIBLE',
      sensitiveCase: false,
      humanReviewRequired: false,
      policyReason: 'Standard request',
      recommendedAction: 'ROUTE_TO_DEPARTMENT',
    },
    grievancePriorityScore: 70,
    grievancePriorityFactors: [],
    followUpQuestions: [],
  };
}

test('Voice complaint A followed by voice complaint B replaces state cleanly without merging', () => {
  let state = createInitialVoiceIntakeState('hi');

  // Start recording A
  state = startNewComplaintSession(state);
  const sessionA = state.sessionId;
  state = applyTranscriptionStart(state, sessionA);
  const transcriptA: AudioTranscriptionResult = {
    traceId: 't-a',
    status: 'TRANSCRIBED',
    transcript: 'Mere gaon Pimpalwadi mein paani ki problem hai.',
    detectedLanguage: 'hi',
    audioReferenceId: 'aud-a',
    mimeType: 'audio/webm',
    byteLength: 2048,
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    latencyMs: 120,
    usedFallback: false,
    message: 'OK',
  };
  state = applyTranscriptionResult(state, sessionA, transcriptA);
  assert.equal(state.inputText, 'Mere gaon Pimpalwadi mein paani ki problem hai.');

  state = applyStructuredDraftStart(state, sessionA);
  state = applyStructuredDraftResult(state, sessionA, makeDraftResult());
  assert.equal(state.editableVillage, 'Pimpalwadi');
  assert.equal(state.editableDistrict, 'Ahilyanagar');
  assert.equal(state.editableBlock, 'Rahata');
  assert.equal(state.editableTehsil, 'Rahata');
  assert.equal(state.editableState, 'Maharashtra');

  // Start recording B — must clear A completely before B arrives
  state = startNewComplaintSession(state);
  const sessionB = state.sessionId;
  assert.equal(state.inputText, '');
  assert.equal(state.result, null);
  assert.equal(state.editableVillage, '');
  assert.equal(state.editableDistrict, '');
  assert.equal(state.editableBlock, '');
  assert.equal(state.editableTehsil, '');
  assert.equal(state.editableState, '');
  assert.equal(state.editableTitle, '');
  assert.equal(state.editableDesc, '');
  assert.equal(state.audioReferenceId, null);
  assert.equal(state.originalTranscript, null);

  state = applyTranscriptionStart(state, sessionB);
  const transcriptB: AudioTranscriptionResult = {
    traceId: 't-b',
    status: 'TRANSCRIBED',
    transcript: 'Road construction ki zarurat hai Khandala village mein.',
    detectedLanguage: 'en',
    audioReferenceId: 'aud-b',
    mimeType: 'audio/webm',
    byteLength: 3000,
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    latencyMs: 110,
    usedFallback: false,
    message: 'OK',
  };
  state = applyTranscriptionResult(state, sessionB, transcriptB);
  // Must replace, never append to A
  assert.equal(state.inputText, 'Road construction ki zarurat hai Khandala village mein.');
  assert.equal(state.audioReferenceId, 'aud-b');

  state = applyStructuredDraftStart(state, sessionB);
  state = applyStructuredDraftResult(
    state,
    sessionB,
    makeDraftResult({
      title: 'Road construction in Khandala',
      category: 'ROADS_AND_CIVIL_WORKS',
      description: 'Road construction ki zarurat hai Khandala village mein.',
      district: 'Pune',
      block: 'Maval',
      village: 'Khandala',
      villageName: 'Khandala',
    })
  );
  assert.equal(state.editableVillage, 'Khandala');
  assert.equal(state.editableDistrict, 'Pune');
  assert.equal(state.editableBlock, 'Maval');
});

test('Voice complaint followed by manually typed complaint drops stale fields', () => {
  let state = createInitialVoiceIntakeState('en');
  state = startNewComplaintSession(state);
  const sessionA = state.sessionId;
  state = applyStructuredDraftResult(state, sessionA, makeDraftResult());
  assert.equal(state.editableVillage, 'Pimpalwadi');

  // Citizen clicks Clear / New Complaint and types a complaint without village/block
  state = startNewComplaintSession(state);
  const sessionManual = state.sessionId;
  state = { ...state, inputText: 'Street lights are not working near the bus stand.' };
  state = applyStructuredDraftStart(state, sessionManual);
  state = applyStructuredDraftResult(
    state,
    sessionManual,
    makeDraftResult({
      title: 'Street light repair',
      category: 'ELECTRICAL_INFRASTRUCTURE',
      description: 'Street lights are not working near the bus stand.',
      district: undefined,
      block: undefined,
      village: undefined,
      villageName: undefined,
    })
  );
  assert.equal(state.editableVillage, '');
  assert.equal(state.editableBlock, '');
  assert.equal(state.editableDistrict, '');
});

test('Multiple sentences in a single recording are preserved intact', () => {
  let state = createInitialVoiceIntakeState('en');
  state = startNewComplaintSession(state);
  const session = state.sessionId;
  const multiSentence =
    'Water pipeline is leaking in Pimpalwadi. People have no drinking water since Monday. Please repair it urgently.';
  state = applyTranscriptionStart(state, session);
  state = applyTranscriptionResult(state, session, {
    traceId: 't-multi',
    status: 'TRANSCRIBED',
    transcript: multiSentence,
    detectedLanguage: 'en',
    audioReferenceId: 'aud-multi',
    mimeType: 'audio/webm',
    byteLength: 4096,
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    latencyMs: 140,
    usedFallback: false,
    message: 'OK',
  });
  assert.equal(state.inputText, multiSentence);
  assert.equal(state.originalTranscript, multiSentence);
});

test('Cancelled recording leaves clean state without stale complaint', () => {
  let state = createInitialVoiceIntakeState('en');
  state = startNewComplaintSession(state);
  state = applyStructuredDraftResult(state, state.sessionId, makeDraftResult());
  assert.equal(state.editableVillage, 'Pimpalwadi');

  // New recording started (clears previous), then cancelled before transcription
  state = startNewComplaintSession(state);
  assert.equal(state.inputText, '');
  assert.equal(state.result, null);
  assert.equal(state.editableVillage, '');
  assert.equal(state.transcribing, false);
});

test('Failed transcription sets error safely and clears on next recording', () => {
  let state = createInitialVoiceIntakeState('mr');
  state = startNewComplaintSession(state);
  const s1 = state.sessionId;
  state = applyTranscriptionStart(state, s1);
  state = applyTranscriptionError(state, s1, 'Transcription service timeout');
  assert.equal(state.transcribing, false);
  assert.equal(state.voiceError, 'Transcription service timeout');
  assert.equal(state.inputText, '');

  // Next recording clears the previous error
  state = startNewComplaintSession(state);
  assert.equal(state.voiceError, null);
});

test('Slow transcription response arriving after a newer recording is ignored', () => {
  let state = createInitialVoiceIntakeState('en');

  // Recording A starts and triggers async transcription
  state = startNewComplaintSession(state);
  const sessionA = state.sessionId;
  state = applyTranscriptionStart(state, sessionA);

  // User starts Recording B before A's transcription returns
  state = startNewComplaintSession(state);
  const sessionB = state.sessionId;
  state = applyTranscriptionStart(state, sessionB);
  state = applyTranscriptionResult(state, sessionB, {
    traceId: 't-b',
    status: 'TRANSCRIBED',
    transcript: 'Complaint B in Khandala',
    detectedLanguage: 'en',
    audioReferenceId: 'aud-b',
    mimeType: 'audio/webm',
    byteLength: 1024,
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    latencyMs: 90,
    usedFallback: false,
    message: 'OK',
  });
  assert.equal(state.inputText, 'Complaint B in Khandala');

  // Now slow response from A arrives — must be ignored!
  state = applyTranscriptionResult(state, sessionA, {
    traceId: 't-a',
    status: 'TRANSCRIBED',
    transcript: 'Slow stale complaint A in Pimpalwadi',
    detectedLanguage: 'en',
    audioReferenceId: 'aud-a',
    mimeType: 'audio/webm',
    byteLength: 1024,
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    latencyMs: 5000,
    usedFallback: false,
    message: 'OK',
  });
  assert.equal(state.inputText, 'Complaint B in Khandala');
  assert.equal(state.audioReferenceId, 'aud-b');
});

test('Editing existing transcript preserves audioReferenceId and originalTranscript', () => {
  let state = createInitialVoiceIntakeState('en');
  state = startNewComplaintSession(state);
  const session = state.sessionId;
  state = applyTranscriptionResult(state, session, {
    traceId: 't-edit',
    status: 'TRANSCRIBED',
    transcript: 'Mere gaon Pimpalwadi mein paani ki problem hai.',
    detectedLanguage: 'hi',
    audioReferenceId: 'aud-edit',
    mimeType: 'audio/webm',
    byteLength: 1024,
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    latencyMs: 90,
    usedFallback: false,
    message: 'OK',
  });

  // Citizen edits transcript text
  state = {
    ...state,
    inputText: 'Mere gaon Pimpalwadi mein paani ki problem hai. Ward 3.',
  };
  assert.equal(state.audioReferenceId, 'aud-edit');
  assert.equal(
    state.originalTranscript,
    'Mere gaon Pimpalwadi mein paani ki problem hai.'
  );
});

test('Previous Varanasi state does not leak into a new Sambhajinagar complaint after Clear / New Complaint', () => {
  let state = createInitialVoiceIntakeState('hi');
  state = startNewComplaintSession(state);
  state = applyStructuredDraftResult(
    state,
    state.sessionId,
    makeDraftResult({
      title: 'Varanasi water issue',
      category: 'DRINKING_WATER',
      district: 'Varanasi',
      block: 'Pindra',
      tehsil: 'Pindra',
      state: 'Uttar Pradesh',
      village: 'Baragaon',
      villageName: 'Baragaon',
    })
  );
  assert.equal(state.editableDistrict, 'Varanasi');
  assert.equal(state.editableVillage, 'Baragaon');

  // Clear / New Complaint
  state = startNewComplaintSession(state);
  assert.equal(state.editableDistrict, '');
  assert.equal(state.editableVillage, '');
  assert.equal(state.editableBlock, '');
  assert.equal(state.editableTehsil, '');
  assert.equal(state.editableState, '');

  // New Sambhajinagar water complaint without village
  const nextSession = state.sessionId;
  state = {
    ...state,
    language: 'mr',
    inputText: 'Sambhaji Nagar madhe paanyachi kamtarta aahe.',
  };
  state = applyStructuredDraftResult(
    state,
    nextSession,
    makeDraftResult({
      title: 'Sambhaji Nagar water shortage',
      category: 'DRINKING_WATER',
      district: 'Sambhajinagar',
      block: undefined,
      tehsil: undefined,
      state: 'Maharashtra',
      village: undefined,
      villageName: undefined,
    })
  );
  assert.equal(state.result?.classification.category, 'DRINKING_WATER');
  assert.equal(state.editableDistrict, 'Sambhajinagar');
  assert.equal(state.editableState, 'Maharashtra');
  assert.equal(state.editableVillage, '');
  assert.equal(state.editableBlock, '');
  assert.equal(state.editableTehsil, '');
});
