from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class CitizenIntakeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    preferredLanguage: Optional[str] = None
    state: Optional[str] = "Uttar Pradesh"
    district: Optional[str] = None
    relatedProjectCode: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    originalTranscript: Optional[str] = None
    existingRecords: List[Dict[str, Any]] = Field(default_factory=list)


class LocationFieldStatus(BaseModel):
    village: str = "NOT_FOUND"  # VERIFIED | NEEDS_CONFIRMATION | NOT_FOUND | PENDING_VERIFICATION
    block: str = "NOT_FOUND"
    tehsil: str = "NOT_FOUND"
    district: str = "NOT_FOUND"
    state: str = "NOT_FOUND"


class ExtractedCitizenDraft(BaseModel):
    workflowType: str  # JAN_AAVASHYAKTA | GROUND_OBSERVATION | EXISTING_PROJECT_COMPLAINT
    detectedLanguage: str  # mr | hi | en
    originalTranscript: Optional[str] = None
    normalizedText: Optional[str] = None
    title: str
    category: str
    categoryId: Optional[str] = None
    subcategory: str
    description: str
    locationText: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    tehsil: Optional[str] = None
    block: Optional[str] = None
    village: Optional[str] = None
    villageName: Optional[str] = None
    villageAmbiguous: bool = False
    villageCandidates: List[str] = Field(default_factory=list)
    locationEntities: List[str] = Field(default_factory=list)
    locationVerification: LocationFieldStatus = Field(default_factory=LocationFieldStatus)
    recommendedDepartmentCode: Optional[str] = None
    relatedProjectCode: Optional[str] = None
    urgency: str  # LOW | MEDIUM | HIGH
    estimatedPeopleAffected: Optional[int] = None
    missingInformation: List[str] = Field(default_factory=list)
    supportingEvidenceHints: List[str] = Field(default_factory=list)
    requiresConfirmation: bool = True
    responseMessage: str
    validationStatus: str = "VALID"  # VALID | INSUFFICIENT_INFORMATION | INVALID_SPAM | INVALID_TEST | INVALID_GIBBERISH | NEEDS_HUMAN_REVIEW
    validationReason: Optional[str] = None
    structuredPriority: str = "NORMAL"  # CRITICAL | HIGH | NORMAL | LOW
    priorityExplanation: Optional[str] = None
    isConfidential: bool = False


class ClassificationOutput(BaseModel):
    category: str
    categoryId: Optional[str] = None
    subcategory: str
    responsibleDepartmentCandidate: str
    recommendedSupportingDepartments: List[str] = Field(default_factory=list)
    confidence: float
    explanation: str


class RagSimilarCase(BaseModel):
    referenceId: str
    title: str
    category: str
    district: Optional[str] = None
    similarityScore: float
    vectorScore384d: Optional[float] = None
    embeddingDim: int = 384
    resolutionSummary: Optional[str] = None
    sourceType: str


class DuplicateGroupResult(BaseModel):
    hasPotentialDuplicates: bool
    rootIncidentReference: Optional[str] = None
    relatedReferences: List[str] = Field(default_factory=list)
    similarityExplanation: str
    retainsIndividualRecords: bool = True


class PolicyEvaluationRequest(BaseModel):
    workflowType: str
    category: str
    categoryId: Optional[str] = None
    subcategory: Optional[str] = None
    text: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    evidenceCompleteness: float = Field(default=0.5, ge=0.0, le=1.0)
    requestedAction: str = "ROUTE_FOR_REVIEW"
    highConfidenceThreshold: float = 0.85
    mediumConfidenceThreshold: float = 0.60


class PolicyEvaluationOutput(BaseModel):
    sensitiveCase: bool
    identityProtected: bool
    confidenceBand: str  # HIGH | MEDIUM | LOW
    outcome: str  # ROUTINE_ELIGIBLE | REVIEWER_CONFIRMATION | MANDATORY_HUMAN_REVIEW
    humanReviewRequired: bool
    autoClosePermitted: bool
    autoRejectPermitted: bool
    policyReason: str
    isConfidential: bool = False


class InspectorAssistanceRequest(BaseModel):
    workCode: str
    projectTitle: str
    workCategory: str
    approvedDescription: Optional[str] = None
    reportedProgressPct: float = 0.0
    observedProgressPct: float = 0.0
    observedStage: str
    claimedStage: Optional[str] = None
    siteLatitude: Optional[float] = None
    siteLongitude: Optional[float] = None
    photoLatitude: Optional[float] = None
    photoLongitude: Optional[float] = None
    hasExif: bool = False
    isDuplicatePhotoHash: bool = False
    photoCount: int = 0
    previousInspectionNotes: List[str] = Field(default_factory=list)


class InspectorAssistanceOutput(BaseModel):
    inspectionSummary: str
    claimedVsObservedDiscrepancy: bool
    discrepancySeverity: str  # NONE | MODERATE | HIGH
    missingEvidenceChecklist: List[str]
    metadataDistinction: Dict[str, str]
    reviewerEscalationRecommended: bool
    disclaimer: str


class SlaPredictionRequest(BaseModel):
    referenceId: str
    ageHours: float
    slaDeadlineHours: float = 168.0
    departmentPendingCount: int = 0
    historicalMeanResolutionHours: Optional[float] = None
    historicalSampleCount: int = 0


class SlaPredictionOutput(BaseModel):
    referenceId: str
    remainingHours: float
    delayRisk: str  # LOW | MEDIUM | HIGH | UNAVAILABLE
    predictedBottleneck: Optional[str] = None
    recommendedEscalation: Optional[str] = None
    confidence: Optional[float] = None
    explanation: str


class NearbyProjectMatch(BaseModel):
    referenceId: str
    title: str
    category: str
    district: Optional[str] = None
    distanceMeters: Optional[float] = None
    matchReason: str


class GisValidationResult(BaseModel):
    jurisdictionStatus: str  # VERIFIED_HIERARCHY | PARTIAL_LOCATION | UNVERIFIED_UNCERTAIN
    verifiedDistrict: Optional[str] = None
    verifiedState: Optional[str] = None
    verifiedTehsil: Optional[str] = None
    verifiedBlock: Optional[str] = None
    verifiedVillage: Optional[str] = None
    villageAmbiguous: bool = False
    villageCandidates: List[str] = Field(default_factory=list)
    matchingDistricts: List[str] = Field(default_factory=list)
    locationEntities: List[str] = Field(default_factory=list)
    locationVerification: LocationFieldStatus = Field(default_factory=LocationFieldStatus)
    recommendedDepartmentCode: str
    requiresLocationConfirmation: bool = True
    uncertaintyReason: Optional[str] = None
    coordinatesProvided: bool = False
    nearbyProjects: List[NearbyProjectMatch] = Field(default_factory=list)


class CitizenIntakeOrchestrationResponse(BaseModel):
    traceId: str
    draft: ExtractedCitizenDraft
    classification: ClassificationOutput
    gisValidation: Optional[GisValidationResult] = None
    slaPrediction: Optional[SlaPredictionOutput] = None
    similarCases: List[RagSimilarCase]
    duplicateAnalysis: DuplicateGroupResult
    policyEvaluation: PolicyEvaluationOutput
    grievancePriorityScore: float
    grievancePriorityFactors: List[str]
    ragEmbeddingDim: int = 384
    ragIndexedCount: int = 0
    intakeEngineMode: str = "DETERMINISTIC_MULTILINGUAL"
    followUpQuestions: List[str] = Field(default_factory=list)
    officerSummary: Optional[str] = None
    ragCaseExplanation: Optional[str] = None
    policyExplanation: Optional[str] = None
    citizenNotification: Optional[str] = None
    llmMetadata: Optional[Dict[str, Any]] = None
    datasetStatus: Optional[Dict[str, Any]] = None
    validationStatus: str = "VALID"
    validationReason: Optional[str] = None
    priorityLevel: str = "NORMAL"
    priorityExplanation: Optional[str] = None
    isConfidential: bool = False


class AudioTranscriptionRequest(BaseModel):
    audioBase64: str = Field(..., min_length=1)
    mimeType: str = Field(default="audio/webm")
    preferredLanguage: Optional[str] = Field(default=None, pattern="^(mr|hi|en)$")
    filename: Optional[str] = None
    durationSeconds: Optional[float] = None


class AudioTranscriptionResponse(BaseModel):
    traceId: str
    status: str  # TRANSCRIBED | PROVIDER_UNAVAILABLE | TRANSCRIPTION_FAILED
    transcript: Optional[str] = None
    detectedLanguage: Optional[str] = None
    audioReferenceId: str
    mimeType: str
    byteLength: int
    provider: str
    model: str
    latencyMs: float
    usedFallback: bool = False
    message: str
    error: Optional[str] = None


class TextToSpeechRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    language: str = Field(default="en", pattern="^(mr|hi|en)$")


class TextToSpeechResponse(BaseModel):
    traceId: str
    status: str  # SYNTHESIZED | TTS_FAILED
    audioBase64: Optional[str] = None
    mimeType: Optional[str] = None
    byteLength: int = 0
    provider: str
    voice: Optional[str] = None
    latencyMs: float = 0.0
    error: Optional[str] = None


class VoiceConversationState(BaseModel):
    title: str = ""
    category: str = ""
    categoryId: Optional[str] = None
    subcategory: Optional[str] = None
    description: str = ""
    originalComplaint: str = ""
    summary: str = ""
    village: Optional[str] = None
    block: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None
    exactLocation: Optional[str] = None
    durationSince: Optional[str] = None
    attachmentsNote: Optional[str] = None
    urgency: str = "MEDIUM"
    detectedLanguage: str = "en"
    recommendedDepartmentCode: Optional[str] = None
    traceId: Optional[str] = None
    audioReferenceId: Optional[str] = None
    currentQuestionField: Optional[str] = None
    askedFields: List[str] = Field(default_factory=list)
    confidence: float = 0.75
    sensitiveCase: bool = False
    humanReviewRequired: bool = True
    policyOutcome: str = "HUMAN_REVIEW"
    policyReason: str = "Pending officer review"


class VoiceConversationTurnRequest(BaseModel):
    sessionId: Optional[str] = None
    stage: str = Field(
        default="INITIAL_COMPLAINT",
        pattern="^(INITIAL_COMPLAINT|AWAIT_REGISTER_PERMISSION|COLLECTING_DETAILS|AWAIT_FINAL_CONFIRMATION|READY_TO_SUBMIT|CANCELLED)$",
    )
    userText: str = Field(default="", max_length=4000)
    preferredLanguage: str = Field(default="en", pattern="^(mr|hi|en)$")
    state: Optional[VoiceConversationState] = None


class VoiceConversationTurnResponse(BaseModel):
    sessionId: str
    traceId: str
    stage: str
    nextStage: str
    assistantText: str
    currentQuestionField: Optional[str] = None
    missingFields: List[str] = Field(default_factory=list)
    readyToSubmit: bool = False
    cancelled: bool = False
    intent: str = "INFO"  # YES | NO | UNCLEAR | CORRECTION | INFO
    state: VoiceConversationState
    ttsStatus: str  # SYNTHESIZED | TTS_FAILED
    audioBase64: Optional[str] = None
    audioMimeType: Optional[str] = None
    ttsProvider: str = "edge-tts-neural"
    ttsVoice: Optional[str] = None
    ttsError: Optional[str] = None
    safetyNotice: Optional[str] = None
