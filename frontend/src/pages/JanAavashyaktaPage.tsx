import React, { useEffect, useState } from 'react';
import {
  FilePlus2,
  ListChecks,
  ThumbsUp,
  ShieldAlert,
  CheckCircle2,
  MapPin,
  Clock,
  AlertCircle,
} from 'lucide-react';
import {
  submitCitizenRequest,
  fetchPublicRequests,
  trackCitizenRequest,
  supportCitizenRequest,
  fetchPublicActiveIntakeSchema,
  PublicRequestItem,
  CitizenRequestCreationResponse,
  PublicActiveIntakeSchema,
  PublicIntakeField,
} from '../api/citizen';
import {
  CitizenIntakeDraft,
  SimulatedDepartmentNotificationItem,
  confirmCitizenResolution,
  fetchComplaintSimulatedNotifications,
  submitCitizenDispute,
} from '../api/agentic';
import { apiClient } from '../api/client';
import { CategoryWorld3DScene } from '../components/CategoryWorld3DScene';
import { CameraPhotoCapture, CapturedPhotoPayload } from '../components/CameraPhotoCapture';
import { MultilingualAiIntakePanel } from '../components/MultilingualAiIntakePanel';
import { DraftsAndOfflineQueuePanel } from '../components/DraftsAndOfflineQueuePanel';
import { detectSensitiveDataInFields } from '../utils/sensitiveDataGuard';
import {
  CitizenDraftDto,
  deleteMyDraft,
  fetchMyDrafts,
  saveMyDraft,
} from '../api/silentAndOffline';
import {
  LocalDraftRecord,
  PendingSubmissionRecord,
  deleteLocalDraft,
  generateClientSubmissionId,
  listLocalDrafts,
  listPendingSubmissions,
  removePendingSubmission,
  saveLocalDraft,
  savePendingSubmission,
} from '../utils/offlineQueue';
import { CitizenDashboardPanel } from './CitizenDashboardPage';
import {
  AdminLocationEntry,
  BUILTIN_ADMIN_LOCATIONS,
  getBlocksForDistrict,
  getDistrictsForState,
  getGramPanchayatsForSelection,
  getStates,
  getVillagesForSelection,
  mergeAdminLocations,
  normalizeLocationKey,
} from '../data/adminLocations';
import { JAN_AAVASHYAKTA_FORM_I18N, SupportedFormLang } from '../data/janAavashyaktaI18n';
import { localizeLocationName } from '../data/locationDevanagari';
import { SlaTimeline } from '../components/SlaTimeline';
import { getRecentSubmissions, saveRecentSubmission, RecentCitizenSubmission } from '../utils/recentSubmissions';

interface JanAavashyaktaPageProps {
  initialSection?: 'board' | 'submit' | 'track';
}

const DEVELOPMENT_CATEGORIES = [
  { value: 'EDUCATION', label: 'Education (Schools / Libraries)' },
  { value: 'HEALTH', label: 'Public Health & Family Welfare' },
  { value: 'DRINKING_WATER', label: 'Drinking Water & Sanitation' },
  { value: 'ROADS', label: 'Railways, Roads, Bridges & Pathways' },
  { value: 'COMMUNITY_BUILDINGS', label: 'Public / Community Buildings' },
  { value: 'COMMUNITY_INFRASTRUCTURE', label: 'Public Conveniences, Safety & Security' },
  { value: 'AGRICULTURE_WATER', label: 'Irrigation, Drainage & Flood Control' },
  { value: 'ENERGY', label: 'Energy Supply & Distribution' },
  { value: 'ENVIRONMENT', label: 'Environment, Forests & Natural Resources' },
  { value: 'SPORTS_RECREATION', label: 'Public Recreational Facilities, Sports & Parks' },
  { value: 'OTHER', label: 'Other Potentially Eligible Public Infrastructure' },
];

export const JanAavashyaktaPage: React.FC<JanAavashyaktaPageProps> = ({ initialSection = 'board' }) => {
  const [section, setSection] = useState<'board' | 'submit' | 'track' | 'account'>(() => {
    try {
      const initSec = sessionStorage.getItem('nirikshan_initial_section');
      if (initSec === 'track' || initSec === 'submit' || initSec === 'board' || initSec === 'account') {
        return initSec;
      }
      if (sessionStorage.getItem('nirikshan_voice_world_draft') || sessionStorage.getItem('nirikshan_preselected_category')) {
        return 'submit';
      }
    } catch {
      // ignore
    }
    return initialSection;
  });

  useEffect(() => {
    try {
      const initSec = sessionStorage.getItem('nirikshan_initial_section');
      if (initSec === 'track' || initSec === 'submit' || initSec === 'board' || initSec === 'account') {
        sessionStorage.removeItem('nirikshan_initial_section');
        setSection(initSec);
        return;
      }
      if (sessionStorage.getItem('nirikshan_voice_world_draft') || sessionStorage.getItem('nirikshan_preselected_category')) {
        setSection('submit');
        return;
      }
    } catch {
      // ignore
    }
    setSection(initialSection);
  }, [initialSection]);

  // Public board state
  const [requests, setRequests] = useState<PublicRequestItem[]>([]);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [districtFilter, setDistrictFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [supportMessages, setSupportMessages] = useState<Record<string, string>>({});

  // Submit form state
  const [formLang, setFormLang] = useState<SupportedFormLang>('en');
  const [adminLocations, setAdminLocations] = useState<AdminLocationEntry[]>(BUILTIN_ADMIN_LOCATIONS);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('DRINKING_WATER');
  const [contextualDetail, setContextualDetail] = useState('');
  const [stateName, setStateName] = useState('');
  const [district, setDistrict] = useState('');
  const [blockTaluka, setBlockTaluka] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [villageLocality, setVillageLocality] = useState('');
  const [manualDistrict, setManualDistrict] = useState(false);
  const [manualBlock, setManualBlock] = useState(false);
  const [manualGramPanchayat, setManualGramPanchayat] = useState(false);
  const [manualVillage, setManualVillage] = useState(false);
  const [description, setDescription] = useState('');
  const [reasonForNeed, setReasonForNeed] = useState('');
  const [peopleAffected, setPeopleAffected] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [citizenName, setCitizenName] = useState('');
  const [citizenContact, setCitizenContact] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<CitizenRequestCreationResponse | null>(null);
  const [photoEvidence, setPhotoEvidence] = useState<CapturedPhotoPayload | null>(null);
  const [photoUploadNotice, setPhotoUploadNotice] = useState<string | null>(null);

  // Extension 05: Drafts & Offline/Poor Connectivity Queue
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [activeDraftId, setActiveDraftId] = useState<string>(() => `draft-${Date.now()}`);
  const [clientSubmissionId, setClientSubmissionId] = useState<string>(() => generateClientSubmissionId());
  const [localDrafts, setLocalDrafts] = useState<LocalDraftRecord[]>([]);
  const [serverDrafts, setServerDrafts] = useState<CitizenDraftDto[]>([]);
  const [pendingSubmissions, setPendingSubmissions] = useState<PendingSubmissionRecord[]>([]);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [draftSaveNotice, setDraftSaveNotice] = useState<string | null>(null);

  // Active live policy intake schema (V1/V2/V3/V4)
  const [activeIntakeSchema, setActiveIntakeSchema] = useState<PublicActiveIntakeSchema | null>(null);
  const [intakeSchemaLoading, setIntakeSchemaLoading] = useState(true);
  const [intakeSchemaError, setIntakeSchemaError] = useState<string | null>(null);
  const [selectedPolicyCategoryId, setSelectedPolicyCategoryId] = useState('');
  const [dynamicAnswers, setDynamicAnswers] = useState<Record<string, string>>({});

  // Tracking state
  const [trackRefId, setTrackRefId] = useState('');
  const [trackToken, setTrackToken] = useState('');
  const [trackedRequest, setTrackedRequest] = useState<PublicRequestItem | null>(null);
  const [missingPolicyFields, setMissingPolicyFields] = useState<PublicIntakeField[]>([]);
  const [missingAnswers, setMissingAnswers] = useState<Record<string, string>>({});
  const [missingFieldMsg, setMissingFieldMsg] = useState<string | null>(null);
  const [missingSubmitting, setMissingSubmitting] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeMsg, setDisputeMsg] = useState<string | null>(null);
  const [confirmFeedback, setConfirmFeedback] = useState('');
  const [confirmMsg, setConfirmMsg] = useState<string | null>(null);
  const [simNotifications, setSimNotifications] = useState<SimulatedDepartmentNotificationItem[]>([]);

  const loadBoard = async () => {
    setBoardLoading(true);
    setBoardError(null);
    try {
      const res = await fetchPublicRequests({
        district: districtFilter || undefined,
        category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
      });
      setRequests(res.content || []);
    } catch {
      setBoardError('Backend API is offline or unreachable. Connect the NIRIKSHAN backend service to view live moderated citizen requests.');
      setRequests([]);
    } finally {
      setBoardLoading(false);
    }
  };

  useEffect(() => {
    if (section === 'board') {
      loadBoard();
    }
  }, [section, districtFilter, categoryFilter]);

  useEffect(() => {
    let active = true;
    apiClient
      .get<Array<{ state?: string; district?: string; blockTehsil?: string; tehsil?: string; villageTown?: string }>>(
        '/public/locations/master'
      )
      .then((res) => {
        if (!active || !Array.isArray(res.data)) return;
        const imported: AdminLocationEntry[] = res.data.map((row) => ({
          state: row.state || '',
          district: row.district || '',
          blockTehsil: row.blockTehsil || row.tehsil || '',
          villageTown: row.villageTown || '',
        }));
        setAdminLocations(mergeAdminLocations(imported));
      })
      .catch(() => {
        // Fallback to built-in administrative hierarchy when backend master list is empty/offline
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setIntakeSchemaLoading(true);
    setIntakeSchemaError(null);
    fetchPublicActiveIntakeSchema()
      .then((schema) => {
        if (!active) return;
        setActiveIntakeSchema(schema);
      })
      .catch(() => {
        if (!active) return;
        setIntakeSchemaError('Live category intake questions are temporarily unavailable; standard intake remains active.');
      })
      .finally(() => {
        if (active) setIntakeSchemaLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedPolicyCategory =
    activeIntakeSchema?.categories.find((c) => c.categoryId === selectedPolicyCategoryId) || null;

  const fieldDefinitionsMap: Record<string, PublicIntakeField> = (activeIntakeSchema?.fields || []).reduce(
    (acc, field) => {
      acc[field.fieldId] = field;
      return acc;
    },
    {} as Record<string, PublicIntakeField>
  );

  const requiredDynamicFields: PublicIntakeField[] = (selectedPolicyCategory?.requiredFields || [])
    .map((fid) => fieldDefinitionsMap[fid])
    .filter((f): f is PublicIntakeField => Boolean(f));

  const validateAndBuildAnswersJson = (): { json?: string; error?: string } => {
    if (!selectedPolicyCategory || requiredDynamicFields.length === 0) {
      return {};
    }
    const typed: Record<string, string | number | boolean> = {};
    for (const field of requiredDynamicFields) {
      const raw = (dynamicAnswers[field.fieldId] ?? '').trim();
      if (!raw) {
        return { error: `Please answer the required question: "${field.prompt}".` };
      }
      const ftype = (field.type || 'text').toLowerCase();
      if (ftype === 'text') {
        typed[field.fieldId] = raw;
      } else if (ftype === 'boolean') {
        if (raw !== 'true' && raw !== 'false') {
          return { error: `Please select Yes or No for "${field.prompt}".` };
        }
        typed[field.fieldId] = raw === 'true';
      } else if (ftype === 'integer') {
        if (!/^-?\d+$/.test(raw)) {
          return { error: `"${field.prompt}" must be a whole number.` };
        }
        const num = Number(raw);
        if (field.constraint && field.constraint.includes('..')) {
          const [minStr, maxStr] = field.constraint.split('..');
          const min = Number(minStr);
          const max = Number(maxStr);
          if (num < min || num > max) {
            return { error: `"${field.prompt}" must be between ${min} and ${max}.` };
          }
        }
        typed[field.fieldId] = num;
      } else if (ftype === 'enum') {
        const choices = (field.constraint || '').split('|').map((s) => s.trim()).filter(Boolean);
        if (choices.length > 0 && !choices.includes(raw)) {
          return { error: `Please choose a valid option for "${field.prompt}".` };
        }
        typed[field.fieldId] = raw;
      }
    }
    return { json: JSON.stringify(typed) };
  };

  const t = JAN_AAVASHYAKTA_FORM_I18N[formLang];

  // Auto-apply voice-to-3D-world draft or preselected category from Citizen3DExperience
  useEffect(() => {
    try {
      const rawDraft = sessionStorage.getItem('nirikshan_voice_world_draft');
      const rawCat = sessionStorage.getItem('nirikshan_preselected_category');
      if (rawDraft) {
        sessionStorage.removeItem('nirikshan_voice_world_draft');
        sessionStorage.removeItem('nirikshan_preselected_category');
        const parsed = JSON.parse(rawDraft) as CitizenIntakeDraft;
        setSection('submit');
        applyDraftToForm(parsed);
      } else if (rawCat) {
        sessionStorage.removeItem('nirikshan_preselected_category');
        setSection('submit');
        setCategory(rawCat);
      }
    } catch {
      // ignore
    }
  }, []);
  const availableStates = getStates(adminLocations);
  const availableDistricts = getDistrictsForState(adminLocations, stateName);
  const availableBlocks = getBlocksForDistrict(adminLocations, stateName, district);
  const availableGramPanchayats = getGramPanchayatsForSelection(adminLocations, stateName, district, blockTaluka);
  const availableVillages = getVillagesForSelection(adminLocations, stateName, district, blockTaluka);

  const applyDraftToForm = (draft: CitizenIntakeDraft) => {
    const nextState = (draft.state || '').trim();
    const nextDistrict = (draft.district || '').trim();
    const nextBlock = (draft.block || draft.tehsil || '').trim();
    const nextVillage = (draft.villageName || draft.village || '').trim();

    setTitle(draft.title || '');
    if (draft.category) setCategory(draft.category);
    if (draft.categoryId && activeIntakeSchema?.categories.some((c) => c.categoryId === draft.categoryId)) {
      setSelectedPolicyCategoryId(draft.categoryId);
      setDynamicAnswers({});
    }
    setDescription(draft.description || '');
    if (!reasonForNeed.trim() && draft.description) {
      setReasonForNeed(draft.description);
    }

    const resolvedState =
      nextState ||
      (nextDistrict
        ? adminLocations.find((l) => normalizeLocationKey(l.district) === normalizeLocationKey(nextDistrict))?.state || ''
        : '');

    const distOptions = getDistrictsForState(adminLocations, resolvedState);
    const matchedDistrict = distOptions.find((d) => normalizeLocationKey(d) === normalizeLocationKey(nextDistrict));
    const finalDistrict = matchedDistrict || nextDistrict;

    const blockOptions = getBlocksForDistrict(adminLocations, resolvedState, finalDistrict);
    const matchedBlock = blockOptions.find((b) => normalizeLocationKey(b) === normalizeLocationKey(nextBlock));
    const finalBlock = matchedBlock || nextBlock;

    const villageOptions = getVillagesForSelection(adminLocations, resolvedState, finalDistrict, finalBlock);
    const matchedVillage = villageOptions.find((v) => normalizeLocationKey(v) === normalizeLocationKey(nextVillage));
    const finalVillage = matchedVillage || nextVillage;

    setStateName(resolvedState);
    setDistrict(finalDistrict);
    setBlockTaluka(finalBlock);
    setGramPanchayat('');
    setVillageLocality(finalVillage);

    setManualDistrict(Boolean(finalDistrict && !matchedDistrict));
    setManualBlock(Boolean(finalBlock && !matchedBlock));
    setManualGramPanchayat(false);
    setManualVillage(Boolean(finalVillage && !matchedVillage));

    setPeopleAffected(draft.estimatedPeopleAffected ? String(draft.estimatedPeopleAffected) : '');
  };

  const refreshDraftsAndQueue = async () => {
    const [loc, pend] = await Promise.all([listLocalDrafts(), listPendingSubmissions()]);
    setLocalDrafts(loc);
    setPendingSubmissions(pend);
    const citizenToken = sessionStorage.getItem('nirikshan_citizen_token');
    if (citizenToken && (typeof navigator === 'undefined' || navigator.onLine)) {
      try {
        const srv = await fetchMyDrafts(citizenToken);
        setServerDrafts(srv);
      } catch {
        // Offline or expired session; local IndexedDB drafts remain available.
      }
    }
  };

  const retryPendingSubmission = async (record: PendingSubmissionRecord) => {
    setRetryingId(record.id);
    const retrying: PendingSubmissionRecord = {
      ...record,
      status: 'RETRYING',
      updatedAt: new Date().toISOString(),
    };
    await savePendingSubmission(retrying);
    setPendingSubmissions(await listPendingSubmissions());
    try {
      const res = await submitCitizenRequest(record.payload);
      const completed: PendingSubmissionRecord = {
        ...record,
        status: 'SUBMITTED',
        referenceId: res.referenceId,
        trackingToken: res.trackingToken,
        result: res,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
      await savePendingSubmission(completed);
      if (res.trackingToken && res.trackingToken !== 'IDEMPOTENT_REPLAY') {
        saveRecentSubmission({
          referenceId: res.referenceId,
          trackingToken: res.trackingToken,
          title: record.payload.title,
          submittedAt: new Date().toISOString(),
        });
      }
      setCreatedResult(res);
      setPendingSubmissions(await listPendingSubmissions());
    } catch (err: any) {
      const isNetworkFailure = !err?.response || err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED';
      const failed: PendingSubmissionRecord = {
        ...record,
        status: isNetworkFailure ? 'PENDING_SUBMISSION' : 'SUBMISSION_FAILED',
        retryCount: record.retryCount + 1,
        lastError: isNetworkFailure
          ? 'Network still unreachable; queued safely for automatic retry.'
          : err?.response?.data?.message || 'Submission rejected by server validation.',
        updatedAt: new Date().toISOString(),
      };
      await savePendingSubmission(failed);
      setPendingSubmissions(await listPendingSubmissions());
    } finally {
      setRetryingId(null);
    }
  };

  useEffect(() => {
    void refreshDraftsAndQueue();
    const handleOnline = async () => {
      setIsOnline(true);
      const pending = await listPendingSubmissions();
      for (const item of pending) {
        if (item.status === 'PENDING_SUBMISSION' || item.status === 'SUBMISSION_FAILED') {
          await retryPendingSubmission(item);
        }
      }
      await refreshDraftsAndQueue();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!title.trim() && !description.trim() && !villageLocality.trim()) return;
    const timer = window.setTimeout(() => {
      const draft: LocalDraftRecord = {
        id: activeDraftId,
        title,
        category,
        categoryId: selectedPolicyCategoryId || undefined,
        state: stateName,
        district,
        blockTaluka,
        gramPanchayat,
        villageLocality,
        description,
        reasonForNeed,
        estimatedPeopleAffected: peopleAffected,
        latitude,
        longitude,
        answersJson: Object.keys(dynamicAnswers).length > 0 ? JSON.stringify(dynamicAnswers) : undefined,
        attachmentMeta: photoEvidence
          ? { name: photoEvidence.file.name, size: photoEvidence.file.size, type: photoEvidence.file.type }
          : null,
        draftStatus: 'DRAFT',
        clientSubmissionId,
        lastSavedAt: new Date().toISOString(),
      };
      void saveLocalDraft(draft).then(async () => {
        setLocalDrafts(await listLocalDrafts());
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    activeDraftId,
    title,
    category,
    selectedPolicyCategoryId,
    stateName,
    district,
    blockTaluka,
    gramPanchayat,
    villageLocality,
    description,
    reasonForNeed,
    peopleAffected,
    latitude,
    longitude,
    dynamicAnswers,
    photoEvidence,
    clientSubmissionId,
  ]);

  const handleSaveDraftExplicit = async () => {
    const draft: LocalDraftRecord = {
      id: activeDraftId,
      title,
      category,
      categoryId: selectedPolicyCategoryId || undefined,
      state: stateName,
      district,
      blockTaluka,
      gramPanchayat,
      villageLocality,
      description,
      reasonForNeed,
      estimatedPeopleAffected: peopleAffected,
      latitude,
      longitude,
      answersJson: Object.keys(dynamicAnswers).length > 0 ? JSON.stringify(dynamicAnswers) : undefined,
      attachmentMeta: photoEvidence
        ? { name: photoEvidence.file.name, size: photoEvidence.file.size, type: photoEvidence.file.type }
        : null,
      draftStatus: 'DRAFT',
      clientSubmissionId,
      lastSavedAt: new Date().toISOString(),
    };
    await saveLocalDraft(draft);
    const citizenToken = sessionStorage.getItem('nirikshan_citizen_token');
    if (citizenToken && isOnline) {
      try {
        await saveMyDraft(citizenToken, {
          title: title || undefined,
          category,
          categoryId: selectedPolicyCategoryId || undefined,
          state: stateName || undefined,
          district: district || undefined,
          blockTaluka: blockTaluka || undefined,
          gramPanchayat: gramPanchayat || undefined,
          villageLocality: villageLocality || undefined,
          description: description || undefined,
          reasonForNeed: reasonForNeed || undefined,
          estimatedPeopleAffected: peopleAffected ? Number(peopleAffected) : undefined,
          latitude: latitude ? Number(latitude) : undefined,
          longitude: longitude ? Number(longitude) : undefined,
          answersJson: draft.answersJson,
          attachmentMetaJson: draft.attachmentMeta ? JSON.stringify(draft.attachmentMeta) : undefined,
          draftStatus: 'DRAFT',
          clientSubmissionId,
        });
      } catch {
        // Local IndexedDB draft already saved
      }
    }
    await refreshDraftsAndQueue();
    setDraftSaveNotice('Draft saved safely. You can leave and resume anytime.');
  };

  const applyLocalDraft = (d: LocalDraftRecord) => {
    setActiveDraftId(d.id);
    setClientSubmissionId(d.clientSubmissionId || generateClientSubmissionId());
    setTitle(d.title || '');
    if (d.category) setCategory(d.category);
    if (d.categoryId) setSelectedPolicyCategoryId(d.categoryId);
    setStateName(d.state || '');
    setDistrict(d.district || '');
    setBlockTaluka(d.blockTaluka || '');
    setGramPanchayat(d.gramPanchayat || '');
    setVillageLocality(d.villageLocality || '');
    setDescription(d.description || '');
    setReasonForNeed(d.reasonForNeed || '');
    setPeopleAffected(d.estimatedPeopleAffected || '');
    setLatitude(d.latitude || '');
    setLongitude(d.longitude || '');
    if (d.answersJson) {
      try {
        setDynamicAnswers(JSON.parse(d.answersJson));
      } catch {
        setDynamicAnswers({});
      }
    }
    setDraftSaveNotice('Draft restored. Continue editing or submit when ready.');
  };

  const applyServerDraft = (d: CitizenDraftDto) => {
    setClientSubmissionId(d.clientSubmissionId || generateClientSubmissionId());
    setTitle(d.title || '');
    if (d.category) setCategory(d.category);
    if (d.categoryId) setSelectedPolicyCategoryId(d.categoryId);
    setStateName(d.state || '');
    setDistrict(d.district || '');
    setBlockTaluka(d.blockTaluka || '');
    setGramPanchayat(d.gramPanchayat || '');
    setVillageLocality(d.villageLocality || '');
    setDescription(d.description || '');
    setReasonForNeed(d.reasonForNeed || '');
    setPeopleAffected(d.estimatedPeopleAffected ? String(d.estimatedPeopleAffected) : '');
    setLatitude(d.latitude != null ? String(d.latitude) : '');
    setLongitude(d.longitude != null ? String(d.longitude) : '');
    if (d.answersJson) {
      try {
        setDynamicAnswers(JSON.parse(d.answersJson));
      } catch {
        setDynamicAnswers({});
      }
    }
    setDraftSaveNotice('Account draft restored.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setCreatedResult(null);

    const sensitiveFound = detectSensitiveDataInFields([title, description, reasonForNeed, contextualDetail]);
    if (sensitiveFound.length > 0) {
      setSubmitError(
        `Sensitive personal/confidential data captured (${sensitiveFound.join(', ')}). Request NOT submitted. Please remove Aadhaar, PAN, bank/card details, OTP/password, or phone/email from public complaint fields (use Private Contact below for contact info).`
      );
      return;
    }

    const validatedAnswers = validateAndBuildAnswersJson();
    if (validatedAnswers.error) {
      setSubmitError(validatedAnswers.error);
      return;
    }

    const stableKey = clientSubmissionId || generateClientSubmissionId();
    const requestPayload = {
      title,
      category,
      state: stateName,
      district,
      blockTaluka: blockTaluka || undefined,
      gramPanchayat: gramPanchayat || undefined,
      villageLocality,
      description,
      reasonForNeed,
      estimatedPeopleAffected: peopleAffected ? Number(peopleAffected) : undefined,
      latitude: latitude ? Number(latitude) : undefined,
      longitude: longitude ? Number(longitude) : undefined,
      citizenNamePrivate: citizenName || undefined,
      citizenContactPrivate: citizenContact || undefined,
      consentGiven,
      categoryId: selectedPolicyCategory?.categoryId || undefined,
      subcategory: selectedPolicyCategory?.subcategory || undefined,
      answersJson: validatedAnswers.json,
      clientSubmissionId: stableKey,
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await savePendingSubmission({
        id: stableKey,
        clientSubmissionId: stableKey,
        payload: requestPayload,
        status: 'PENDING_SUBMISSION',
        retryCount: 0,
        lastError: 'You are currently offline. Waiting for internet connection to submit.',
        attachmentMeta: photoEvidence
          ? { name: photoEvidence.file.name, size: photoEvidence.file.size, type: photoEvidence.file.type }
          : null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await refreshDraftsAndQueue();
      setDraftSaveNotice('Connection offline: report saved in Pending Submissions and will retry automatically with the same Submission ID.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitCitizenRequest(requestPayload);
      saveRecentSubmission({
        referenceId: result.referenceId,
        trackingToken: result.trackingToken,
        title: requestPayload.title,
        submittedAt: new Date().toISOString(),
      });
      setCreatedResult(result);
      setPhotoUploadNotice(null);
      if (photoEvidence) {
        try {
          const fd = new FormData();
          fd.append('file', photoEvidence.file);
          if (photoEvidence.latitude != null) fd.append('latitude', String(photoEvidence.latitude));
          if (photoEvidence.longitude != null) fd.append('longitude', String(photoEvidence.longitude));
          if (photoEvidence.gpsAccuracyMeters != null) fd.append('gpsAccuracyMeters', String(photoEvidence.gpsAccuracyMeters));
          fd.append('capturedAt', photoEvidence.capturedAt);
          await apiClient.post(`/public/citizen/requests/${result.referenceId}/photos`, fd, {
            headers: {
              'Content-Type': 'multipart/form-data',
              'X-Citizen-Tracking-Token': result.trackingToken,
            },
          });
          setPhotoUploadNotice('Site photo evidence uploaded and saved securely.');
          setPhotoEvidence(null);
        } catch {
          setPhotoUploadNotice('Complaint submitted, but photo upload failed. Please retry upload.');
        }
      }
      setTitle('');
      setDescription('');
      setReasonForNeed('');
      setPeopleAffected('');
      setDynamicAnswers({});
      setConsentGiven(false);
      await deleteLocalDraft(activeDraftId);
      setActiveDraftId(`draft-${Date.now()}`);
      setClientSubmissionId(generateClientSubmissionId());
      await refreshDraftsAndQueue();
    } catch (err: any) {
      const isNetworkFailure = !err?.response || err.code === 'ERR_NETWORK' || err.code === 'ECONNABORTED';
      if (isNetworkFailure) {
        const stableKey = clientSubmissionId || generateClientSubmissionId();
        await savePendingSubmission({
          id: stableKey,
          clientSubmissionId: stableKey,
          payload: {
            title,
            category,
            state: stateName,
            district,
            blockTaluka: blockTaluka || undefined,
            gramPanchayat: gramPanchayat || undefined,
            villageLocality,
            description,
            reasonForNeed,
            estimatedPeopleAffected: peopleAffected ? Number(peopleAffected) : undefined,
            latitude: latitude ? Number(latitude) : undefined,
            longitude: longitude ? Number(longitude) : undefined,
            citizenNamePrivate: citizenName || undefined,
            citizenContactPrivate: citizenContact || undefined,
            consentGiven,
            categoryId: selectedPolicyCategory?.categoryId || undefined,
            subcategory: selectedPolicyCategory?.subcategory || undefined,
            answersJson: validatedAnswers.json,
            clientSubmissionId: stableKey,
          },
          status: 'PENDING_SUBMISSION',
          retryCount: 1,
          lastError: 'Connection lost during submission. Queued safely for automatic retry with the same Submission ID.',
          attachmentMeta: photoEvidence
            ? { name: photoEvidence.file.name, size: photoEvidence.file.size, type: photoEvidence.file.type }
            : null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        await refreshDraftsAndQueue();
        setDraftSaveNotice('Connection interrupted: submission is PENDING / WAITING FOR CONNECTION and will retry safely without creating duplicates.');
      } else {
        setSubmitError(
          err?.response?.data?.message ||
            'Unable to submit request. Ensure the backend service is running and all required fields meet validation rules.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSupport = async (referenceId: string) => {
    try {
      const localKey =
        localStorage.getItem('nirikshan_supporter_key') ||
        (() => {
          const generated = `cit-${Math.random().toString(36).slice(2)}-${Date.now()}`;
          localStorage.setItem('nirikshan_supporter_key', generated);
          return generated;
        })();
      const res = await supportCitizenRequest(referenceId, localKey);
      setRequests((prev) =>
        prev.map((r) => (r.referenceId === referenceId ? { ...r, supportCount: res.supportCount } : r))
      );
      setSupportMessages((prev) => ({ ...prev, [referenceId]: res.note }));
    } catch {
      setSupportMessages((prev) => ({
        ...prev,
        [referenceId]: 'Could not record support. Please ensure backend service is running.',
      }));
    }
  };

  const refreshTracked = async (refId: string, token: string) => {
    const item = await trackCitizenRequest(refId, token);
    setTrackedRequest(item);
    try {
      const headers: Record<string, string> = {};
      if (token) headers['X-Tracking-Token'] = token;
      const mfRes = await apiClient.get<{
        missingFields?: Array<{
          fieldId: string;
          prompt: string;
          fieldType?: string;
          type?: string;
          constraintExpr?: string | null;
          constraint?: string | null;
        }>;
      }>(
        `/public/requests/${encodeURIComponent(refId)}/missing-fields`,
        { headers }
      );
      setMissingPolicyFields(
        (mfRes.data?.missingFields || []).map((f) => ({
          fieldId: f.fieldId,
          prompt: f.prompt,
          type: (f.fieldType || f.type || 'text').toLowerCase(),
          constraint: f.constraintExpr ?? f.constraint ?? undefined,
        }))
      );
      setMissingAnswers({});
    } catch {
      setMissingPolicyFields([]);
    }
    try {
      const notifs = await fetchComplaintSimulatedNotifications(refId);
      setSimNotifications(notifs);
    } catch {
      setSimNotifications([]);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTrackedRequest(null);
    setSimNotifications([]);
    setConfirmMsg(null);
    setDisputeMsg(null);
    setTrackingLoading(true);
    try {
      await refreshTracked(trackRefId.trim(), trackToken.trim());
    } catch (err: any) {
      setTrackError(
        err?.response?.data?.message ||
          'Request not found or tracking token invalid. Please verify both your Reference ID and Tracking Token.'
      );
    } finally {
      setTrackingLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-lg p-6 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#315B48]">
              Citizen Development Request Board
            </div>
            <h1 className="text-2xl font-extrabold text-[#343A35]">
              Jan Aavashyakta — जन आवश्यकता
            </h1>
            <p className="text-xs text-[#5B635D] max-w-2xl mt-1">
              Submit and explore community development needs for your village or locality.
              Submissions are reviewed for completeness and eligibility—this is not an official government grievance portal or a guarantee of MPLADS funding.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setSection('board')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition ${
                section === 'board'
                  ? 'bg-[#315B48] text-white border-[#315B48]'
                  : 'bg-[#FAF8F5] text-[#343A35] border-[#E5E1D7]'
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              <span>Public Request Board</span>
            </button>
            <button
              onClick={() => setSection('submit')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition ${
                section === 'submit'
                  ? 'bg-[#315B48] text-white border-[#315B48]'
                  : 'bg-[#FAF8F5] text-[#343A35] border-[#E5E1D7]'
              }`}
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>Submit Need</span>
            </button>
            <button
              onClick={() => setSection('account')}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition ${
                section === 'account'
                  ? 'bg-[#0755B8] text-white border-[#0755B8]'
                  : 'bg-[#FAF8F5] text-[#343A35] border-[#E5E1D7]'
              }`}
            >
              <span>Citizen OTP Dashboard</span>
            </button>
          </div>
        </div>

        <div className="bg-[#FAF4E8] border border-[#EAD7BC] rounded-xl p-3 text-[11px] text-[#875B1E] flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 text-[#C18B45] shrink-0 mt-0.5" />
          <span>
            <strong>Important Distinction:</strong> Accepting a citizen request for further consideration does <strong>not</strong> make it an approved or sanctioned MPLADS work. Official sanction requires MP recommendation and District Authority approval.
          </span>
        </div>
      </div>

      {/* SECTION 1: PUBLIC BOARD */}
      {section === 'board' && (
        <div className="space-y-4">
          <div className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-xl p-4 flex flex-wrap gap-3 items-center justify-between">
            <div className="flex flex-wrap gap-3 items-center">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-1.5 text-xs font-medium text-[#343A35]"
              >
                <option value="ALL">All Categories</option>
                {DEVELOPMENT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
              <input
                type="text"
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                placeholder="Filter by district..."
                className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-1.5 text-xs text-[#343A35]"
              />
            </div>
            <div className="text-[11px] text-[#5B635D]">
              Showing only moderated &amp; approved-for-publication requests
            </div>
          </div>

          {boardError && (
            <div className="bg-[#FAF4E8] border border-[#EAD7BC] rounded-xl p-4 text-xs text-[#875B1E] flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-[#C18B45] shrink-0" />
              <span>{boardError}</span>
            </div>
          )}

          {!boardLoading && !boardError && requests.length === 0 && (
            <div className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-xl p-8 text-center text-xs text-[#5B635D]">
              No moderated public development requests found yet. Submit a new community need or check back after moderation.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {requests.map((req) => (
              <div key={req.id} className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-xl p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-[#315B48] bg-[#E8EFEA] px-2 py-0.5 rounded border border-[#BCD2C4]">
                    {req.referenceId}
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#E5E1D7] text-[#343A35]">
                    {req.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-[#343A35]">{req.title}</h3>
                <p className="text-xs text-[#5B635D] leading-relaxed">{req.description}</p>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5B635D]">
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#315B48]" />
                    {req.villageLocality}, {req.district}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#C18B45]" />
                    {new Date(req.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#E5E1D7] flex items-center justify-between gap-2">
                  <button
                    onClick={() => handleSupport(req.referenceId)}
                    className="px-3 py-1.5 rounded-lg bg-[#E8EFEA] hover:bg-[#D5E3DA] text-[#264839] text-xs font-semibold flex items-center gap-1.5 transition"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    <span>Support ({req.supportCount})</span>
                  </button>
                  <span className="text-[10px] text-[#5B635D]">
                    Category: {req.category.replace(/_/g, ' ')}
                  </span>
                </div>
                {supportMessages[req.referenceId] && (
                  <div className="text-[10px] text-[#5B635D] bg-[#FAF8F5] p-2 rounded border border-[#E5E1D7]">
                    {supportMessages[req.referenceId]}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 2: SUBMIT REQUEST */}
      {section === 'submit' && (
        <div className="space-y-4">
          <MultilingualAiIntakePanel
            district={district}
            language={formLang}
            onLanguageChange={setFormLang}
            onDraftPrepared={applyDraftToForm}
            onConfirmDraft={applyDraftToForm}
            onResetSession={() => {
              setTitle('');
              setCategory('DRINKING_WATER');
              setStateName('');
              setDistrict('');
              setBlockTaluka('');
              setGramPanchayat('');
              setVillageLocality('');
              setManualDistrict(false);
              setManualBlock(false);
              setManualVillage(false);
              setDescription('');
              setReasonForNeed('');
              setPeopleAffected('');
            }}
          />
          <form onSubmit={handleSubmit} className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-lg p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#343A35]">{t.formHeading}</h2>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EFF5FD] text-[#0755B8] border border-[#C8DCF7]">
              {formLang === 'mr' ? 'मराठी' : formLang === 'hi' ? 'हिन्दी' : 'English'}
            </span>
          </div>

          {createdResult && (
            <div className="bg-[#E8EFEA] border border-[#BCD2C4] rounded-xl p-4 space-y-2 text-xs text-[#264839]">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="h-4 w-4 text-[#315B48]" />
                <span>{t.successTitle}</span>
              </div>
              <div>
                <strong>{t.referenceIdLabel}</strong> <span className="font-mono">{createdResult.referenceId}</span>
              </div>
              <div>
                <strong>{t.trackingTokenLabel}</strong>{' '}
                <span className="font-mono bg-white px-2 py-0.5 rounded border border-[#BCD2C4]">{createdResult.trackingToken}</span>
              </div>
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setTrackRefId(createdResult.referenceId);
                    setTrackToken(createdResult.trackingToken);
                    setSection('track');
                    setTrackError(null);
                    setTrackingLoading(true);
                    try {
                      await refreshTracked(createdResult.referenceId, createdResult.trackingToken);
                    } catch {
                      setTrackError('Could not load live status right now. Retry from Track tab.');
                    } finally {
                      setTrackingLoading(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-md bg-[#0F6E6A] hover:bg-[#0B5754] text-white font-semibold text-xs"
                >
                  View Live Status &amp; SLA Timeline (No Token Needed)
                </button>
              </div>
              <div className="text-[11px]">{createdResult.disclaimer}</div>
            </div>
          )}

          {submitError && (
            <div className="bg-[#F9ECE8] border border-[#E2C5BD] rounded-xl p-3 text-xs text-[#874532]">
              {submitError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="md:col-span-2">
              <label className="block font-semibold text-[#343A35] mb-1">{t.titleLabel}</label>
              <input
                required
                minLength={5}
                maxLength={300}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.titlePlaceholder}
                className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#343A35] mb-1">{t.categoryLabel}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
              >
                {DEVELOPMENT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{t.categories[c.value] || c.label}</option>
                ))}
              </select>
              <span className="text-[10px] text-[#5B635D]">
                {t.categoryNote}
              </span>
            </div>

            <div className="md:col-span-2">
              <CategoryWorld3DScene
                category={category}
                heightClass="h-44"
                interactiveLabel="Synced to Voice & Category"
              />
            </div>

            {/* Contextual Category World Field */}
            {(() => {
              const cKey = category.toUpperCase();
              let label = 'Custom Issue Title (Never force a wrong category)';
              let placeholder = 'Enter exact local issue title';
              let notice: string | null = null;
              if (cKey.includes('EDU')) {
                label = 'Institution Name (Every child deserves a better education)';
                placeholder = 'e.g., ZP High School, Taroda';
              } else if (cKey.includes('WATER') && !cKey.includes('LOGGING')) {
                label = 'Locality & Supply Details (Every drop matters)';
                placeholder = 'e.g., Pipeline pressure, days without supply, ward/street';
              } else if (cKey.includes('HEALTH')) {
                label = 'Hospital / PHC Name';
                placeholder = 'e.g., Primary Health Centre / District Hospital';
                notice = 'Medical emergency? Call 112 immediately for ambulance & emergency response.';
              } else if (cKey.includes('SAFETY') || cKey.includes('WOMEN')) {
                label = 'Confidential Safe Contact / Location Note';
                placeholder = 'Safe contact note or dark spot location (masked in public views)';
                notice = 'Emergency Women & Citizen Helplines: Dial 112 (Emergency) or 181 (Women Helpline).';
              } else if (cKey.includes('ROAD')) {
                label = 'Severity Level';
                placeholder = 'e.g., Moderate pothole / Severe road collapse / Traffic blocked';
              } else if (cKey.includes('SANITAT') || cKey.includes('GARBAGE')) {
                label = 'Sanitation Issue Type';
                placeholder = 'e.g., Uncollected garbage / Blocked public toilet / Overflowing bin';
              } else if (cKey.includes('ENERGY') || cKey.includes('ELECTR')) {
                label = 'Hazard Level';
                placeholder = 'e.g., Streetlight outage / Sparking pole / Exposed live wire';
              } else if (cKey.includes('ENV') || cKey.includes('DRAIN') || cKey.includes('AGRI')) {
                label = 'Environmental / Drainage Issue Type';
                placeholder = 'e.g., Stormwater drain blockage / Waterlogging / Tree hazard';
              } else if (cKey.includes('COMMUN') || cKey.includes('GOV')) {
                label = 'Office or Department / Facility Name';
                placeholder = 'e.g., Panchayat Bhavan / Tehsil Office / Public Hall';
              }
              return (
                <div className="md:col-span-2 bg-[#F6F8FC] border border-[#DCE4F2] rounded-lg p-3 space-y-2">
                  <label className="block text-xs font-semibold text-[#101B35]">{label}</label>
                  <input
                    type="text"
                    value={contextualDetail}
                    onChange={(e) => setContextualDetail(e.target.value)}
                    placeholder={placeholder}
                    className="w-full bg-white border border-[#DCE4F2] rounded-lg px-3 py-2 text-xs text-[#101B35]"
                  />
                  {notice && (
                    <div className="text-[11px] font-semibold text-[#B91C1C] bg-[#FEE2E2] border border-[#FECACA] rounded px-2.5 py-1.5">
                      {notice}
                    </div>
                  )}
                </div>
              );
            })()}

            {intakeSchemaLoading && (
              <div className="md:col-span-2 text-xs text-[#486581]">
                Loading active grievance category questions...
              </div>
            )}
            {intakeSchemaError && (
              <div className="md:col-span-2 text-xs text-[#B45309] bg-[#FEF3C7] border border-[#F59E0B]/30 rounded-[6px] px-3 py-2">
                {intakeSchemaError}
              </div>
            )}
            {!intakeSchemaLoading && activeIntakeSchema && activeIntakeSchema.categories.length > 0 && (
              <div className="md:col-span-2 space-y-3 bg-[#F7F9F8] border border-[#D9E2E3] rounded-[8px] p-4">
                <div>
                  <label className="block font-semibold text-[#102A43] mb-1">
                    Specific grievance subcategory (Active policy {activeIntakeSchema.policyVersionId})
                  </label>
                  <select
                    value={selectedPolicyCategoryId}
                    onChange={(e) => {
                      setSelectedPolicyCategoryId(e.target.value);
                      setDynamicAnswers({});
                    }}
                    className="w-full bg-white border border-[#D9E2E3] rounded-[6px] px-3 py-2 text-sm text-[#102A43]"
                  >
                    <option value="">General / let officer classify</option>
                    {activeIntakeSchema.categories.map((c) => (
                      <option key={c.categoryId} value={c.categoryId}>
                        {c.categoryId} — {c.categoryName}: {c.subcategory} (SLA {c.slaDays}d)
                      </option>
                    ))}
                  </select>
                </div>

                {selectedPolicyCategory && (selectedPolicyCategory.sensitive || selectedPolicyCategory.identityHiding) && (
                  <div className="bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] rounded-[6px] px-3 py-2 text-xs">
                    Protected category: your identity will be masked in public views and this complaint is routed strictly for human officer review.
                  </div>
                )}

                {selectedPolicyCategory && requiredDynamicFields.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {requiredDynamicFields.map((field) => {
                      const ftype = (field.type || 'text').toLowerCase();
                      const val = dynamicAnswers[field.fieldId] ?? '';
                      const choices = ftype === 'enum'
                        ? (field.constraint || '').split('|').map((s) => s.trim()).filter(Boolean)
                        : [];
                      const [minRange, maxRange] = ftype === 'integer' && field.constraint?.includes('..')
                        ? field.constraint.split('..')
                        : [undefined, undefined];

                      return (
                        <div key={field.fieldId}>
                          <label className="block text-xs font-semibold text-[#102A43] mb-1">
                            {field.prompt} *
                            {ftype === 'integer' && field.constraint && (
                              <span className="font-normal text-[#486581] ml-1">({field.constraint})</span>
                            )}
                          </label>
                          {ftype === 'boolean' ? (
                            <select
                              required
                              value={val}
                              onChange={(e) => setDynamicAnswers((prev) => ({ ...prev, [field.fieldId]: e.target.value }))}
                              className="w-full bg-white border border-[#D9E2E3] rounded-[6px] px-3 py-2 text-sm text-[#102A43]"
                            >
                              <option value="">Select Yes or No...</option>
                              <option value="true">Yes</option>
                              <option value="false">No</option>
                            </select>
                          ) : ftype === 'enum' ? (
                            <select
                              required
                              value={val}
                              onChange={(e) => setDynamicAnswers((prev) => ({ ...prev, [field.fieldId]: e.target.value }))}
                              className="w-full bg-white border border-[#D9E2E3] rounded-[6px] px-3 py-2 text-sm text-[#102A43]"
                            >
                              <option value="">Select an option...</option>
                              {choices.map((ch) => (
                                <option key={ch} value={ch}>{ch}</option>
                              ))}
                            </select>
                          ) : ftype === 'integer' ? (
                            <input
                              type="number"
                              step={1}
                              min={minRange}
                              max={maxRange}
                              required
                              value={val}
                              onChange={(e) => setDynamicAnswers((prev) => ({ ...prev, [field.fieldId]: e.target.value }))}
                              className="w-full bg-white border border-[#D9E2E3] rounded-[6px] px-3 py-2 text-sm text-[#102A43]"
                            />
                          ) : (
                            <input
                              type="text"
                              required
                              value={val}
                              onChange={(e) => setDynamicAnswers((prev) => ({ ...prev, [field.fieldId]: e.target.value }))}
                              className="w-full bg-white border border-[#D9E2E3] rounded-[6px] px-3 py-2 text-sm text-[#102A43]"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block font-semibold text-[#343A35] mb-1">{t.stateLabel}</label>
              <select
                required
                value={stateName}
                onChange={(e) => {
                  const nextState = e.target.value;
                  setStateName(nextState);
                  setDistrict('');
                  setBlockTaluka('');
                  setVillageLocality('');
                  setManualDistrict(false);
                  setManualBlock(false);
                  setManualVillage(false);
                }}
                className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
                aria-label={t.stateLabel}
              >
                <option value="">{t.selectStatePlaceholder}</option>
                {availableStates.map((st) => (
                  <option key={st} value={st}>{localizeLocationName(st, formLang)}</option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-[#343A35]">{t.districtLabel}</label>
                {manualDistrict && availableDistricts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualDistrict(false);
                      setDistrict('');
                    }}
                    className="text-[10px] text-[#0755B8] underline"
                  >
                    {t.backToDropdown}
                  </button>
                )}
              </div>
              {manualDistrict || (stateName && availableDistricts.length === 0) ? (
                <input
                  required
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder={t.selectDistrictPlaceholder}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
                />
              ) : (
                <select
                  required
                  disabled={!stateName}
                  value={district}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__CUSTOM__') {
                      setManualDistrict(true);
                      setDistrict('');
                      setBlockTaluka('');
                      setVillageLocality('');
                    } else {
                      setDistrict(val);
                      setBlockTaluka('');
                      setVillageLocality('');
                      setManualBlock(false);
                      setManualVillage(false);
                    }
                  }}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2 disabled:opacity-60"
                  aria-label={t.districtLabel}
                >
                  <option value="">{t.selectDistrictPlaceholder}</option>
                  {availableDistricts.map((d) => (
                    <option key={d} value={d}>{localizeLocationName(d, formLang)}</option>
                  ))}
                  {stateName && <option value="__CUSTOM__">{t.otherManualOption}</option>}
                </select>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-[#343A35]">{t.blockLabel}</label>
                {manualBlock && availableBlocks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualBlock(false);
                      setBlockTaluka('');
                    }}
                    className="text-[10px] text-[#0755B8] underline"
                  >
                    {t.backToDropdown}
                  </button>
                )}
              </div>
              {manualBlock || (district && availableBlocks.length === 0) ? (
                <input
                  value={blockTaluka}
                  onChange={(e) => setBlockTaluka(e.target.value)}
                  placeholder={t.selectBlockPlaceholder}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
                />
              ) : (
                <select
                  disabled={!district}
                  value={blockTaluka}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__CUSTOM__') {
                      setManualBlock(true);
                      setBlockTaluka('');
                      setGramPanchayat('');
                      setManualGramPanchayat(false);
                      setVillageLocality('');
                    } else {
                      setBlockTaluka(val);
                      setGramPanchayat('');
                      setManualGramPanchayat(false);
                      setVillageLocality('');
                      setManualVillage(false);
                    }
                  }}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2 disabled:opacity-60"
                  aria-label={t.blockLabel}
                >
                  <option value="">{t.selectBlockPlaceholder}</option>
                  {availableBlocks.map((b) => (
                    <option key={b} value={b}>{localizeLocationName(b, formLang)}</option>
                  ))}
                  {district && <option value="__CUSTOM__">{t.otherManualOption}</option>}
                </select>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-[#343A35]">{t.gramPanchayatLabel}</label>
                {manualGramPanchayat && availableGramPanchayats.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualGramPanchayat(false);
                      setGramPanchayat('');
                    }}
                    className="text-[10px] text-[#0755B8] underline"
                  >
                    {t.backToDropdown}
                  </button>
                )}
              </div>
              {manualGramPanchayat || (blockTaluka && availableGramPanchayats.length === 0) ? (
                <input
                  value={gramPanchayat}
                  onChange={(e) => setGramPanchayat(e.target.value)}
                  placeholder={`-- ${t.gramPanchayatLabel} --`}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
                />
              ) : (
                <select
                  disabled={!blockTaluka}
                  value={gramPanchayat}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__CUSTOM__') {
                      setManualGramPanchayat(true);
                      setGramPanchayat('');
                    } else {
                      setGramPanchayat(val);
                    }
                  }}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2 disabled:opacity-60"
                  aria-label={t.gramPanchayatLabel}
                >
                  <option value="">{`-- ${t.gramPanchayatLabel} --`}</option>
                  {availableGramPanchayats.map((gp) => (
                    <option key={gp} value={gp}>{localizeLocationName(gp, formLang)}</option>
                  ))}
                  {blockTaluka && <option value="__CUSTOM__">{t.otherManualOption}</option>}
                </select>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-semibold text-[#343A35]">{t.villageLabel}</label>
                {manualVillage && availableVillages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualVillage(false);
                      setVillageLocality('');
                    }}
                    className="text-[10px] text-[#0755B8] underline"
                  >
                    {t.backToDropdown}
                  </button>
                )}
              </div>
              {manualVillage || (district && availableVillages.length === 0) ? (
                <input
                  required
                  value={villageLocality}
                  onChange={(e) => setVillageLocality(e.target.value)}
                  placeholder={t.selectVillagePlaceholder}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
                />
              ) : (
                <select
                  required
                  disabled={!district}
                  value={villageLocality}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__CUSTOM__') {
                      setManualVillage(true);
                      setVillageLocality('');
                    } else {
                      setVillageLocality(val);
                      if (!blockTaluka && val) {
                        const match = adminLocations.find(
                          (l) =>
                            l.district.toLowerCase() === district.toLowerCase() &&
                            l.villageTown.toLowerCase() === val.toLowerCase()
                        );
                        if (match?.blockTehsil) setBlockTaluka(match.blockTehsil);
                      }
                    }
                  }}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2 disabled:opacity-60"
                  aria-label={t.villageLabel}
                >
                  <option value="">{t.selectVillagePlaceholder}</option>
                  {availableVillages.map((v) => (
                    <option key={v} value={v}>{localizeLocationName(v, formLang)}</option>
                  ))}
                  {district && <option value="__CUSTOM__">{t.otherManualOption}</option>}
                </select>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-[#343A35] mb-1">{t.descriptionLabel}</label>
              <textarea
                required
                minLength={15}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.descriptionPlaceholder}
                className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-[#343A35] mb-1">{t.reasonLabel}</label>
              <textarea
                required
                minLength={10}
                rows={2}
                value={reasonForNeed}
                onChange={(e) => setReasonForNeed(e.target.value)}
                placeholder={t.reasonPlaceholder}
                className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#343A35] mb-1">
                {t.peopleAffectedLabel}
              </label>
              <input
                type="number"
                min={1}
                value={peopleAffected}
                onChange={(e) => setPeopleAffected(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-[#343A35] mb-1">{t.latitudeLabel}</label>
                <input
                  type="number"
                  step="any"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#343A35] mb-1">{t.longitudeLabel}</label>
                <input
                  type="number"
                  step="any"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#343A35] mb-1">
                {t.nameLabel}
              </label>
              <input
                value={citizenName}
                onChange={(e) => setCitizenName(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#343A35] mb-1">
                {t.contactLabel}
              </label>
              <input
                value={citizenContact}
                onChange={(e) => setCitizenContact(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
              />
            </div>
          </div>

          {selectedPolicyCategory?.evidenceMode === 'before_after' && (
            <div className="bg-[#E6F4F3] border border-[#159D98]/40 text-[#0F6E6A] rounded-[6px] px-3 py-2 text-xs">
              Evidence requirement: This category uses before/after photo verification. Please attach a clear site photo below.
            </div>
          )}
          {selectedPolicyCategory?.evidenceMode === 'officer_note' && (
            <div className="bg-[#F7F9F8] border border-[#D9E2E3] text-[#334E68] rounded-[6px] px-3 py-2 text-xs">
              Evidence mode: Field officer work note verification applies to this category.
            </div>
          )}

          <CameraPhotoCapture value={photoEvidence} onChange={setPhotoEvidence} />

          {photoUploadNotice && (
            <div className="text-xs text-[#0755B8] font-semibold">{photoUploadNotice}</div>
          )}

          <label className="flex items-start gap-2 text-xs text-[#343A35] bg-[#FAF8F5] p-3 rounded-lg border border-[#E5E1D7]">
            <input
              type="checkbox"
              required
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              {t.consentText}
            </span>
          </label>

          {draftSaveNotice && (
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] rounded-[6px] px-3 py-2 text-xs">
              {draftSaveNotice}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-3 bg-[#0F6E6A] hover:bg-[#0B5754] text-white rounded-[6px] text-base font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? t.submittingBtn : t.submitBtn}
            </button>
            <button
              type="button"
              onClick={handleSaveDraftExplicit}
              className="px-4 py-3 border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-[#102A43] rounded-[6px] text-sm font-semibold"
            >
              Save Draft
            </button>
          </div>
        </form>

        <DraftsAndOfflineQueuePanel
          isOnline={isOnline}
          localDrafts={localDrafts}
          serverDrafts={serverDrafts}
          pendingSubmissions={pendingSubmissions}
          retryingId={retryingId}
          onResumeLocalDraft={applyLocalDraft}
          onDeleteLocalDraft={async (id) => {
            await deleteLocalDraft(id);
            await refreshDraftsAndQueue();
          }}
          onResumeServerDraft={applyServerDraft}
          onDeleteServerDraft={async (id) => {
            const tok = sessionStorage.getItem('nirikshan_citizen_token');
            if (tok) {
              await deleteMyDraft(tok, id);
              await refreshDraftsAndQueue();
            }
          }}
          onRetryPending={retryPendingSubmission}
          onRemovePending={async (id) => {
            await removePendingSubmission(id);
            await refreshDraftsAndQueue();
          }}
        />
        </div>
      )}

      {/* SECTION 3: TRACK MY REQUEST */}
      {section === 'track' && (
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-6 space-y-5">
          <h2 className="text-xl font-semibold text-[#102A43]">Track my complaint</h2>

          {/* Auto-tracked submissions saved securely in this browser — zero manual token typing */}
          {(() => {
            const recent: RecentCitizenSubmission[] = getRecentSubmissions();
            if (recent.length === 0) return null;
            return (
              <div className="bg-[#F7F9F8] border border-[#D9E2E3] rounded-[8px] p-4 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#0F6E6A]">
                  Your Submitted Complaints (Auto-Tracked — No Token Needed)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {recent.slice(0, 6).map((item) => (
                    <button
                      key={item.referenceId}
                      type="button"
                      onClick={async () => {
                        setTrackRefId(item.referenceId);
                        setTrackToken(item.trackingToken);
                        setTrackError(null);
                        setTrackingLoading(true);
                        try {
                          await refreshTracked(item.referenceId, item.trackingToken);
                        } catch (err: any) {
                          setTrackError(err?.response?.data?.message || 'Unable to load status right now.');
                        } finally {
                          setTrackingLoading(false);
                        }
                      }}
                      className="text-left bg-white border border-[#D9E2E3] hover:border-[#0F6E6A] rounded-[6px] p-3 transition"
                    >
                      <div className="font-mono text-xs font-bold text-[#0755B8]">{item.referenceId}</div>
                      <div className="text-sm font-medium text-[#102A43] truncate">{item.title || 'Submitted complaint'}</div>
                      <div className="text-[11px] text-[#486581]">
                        Submitted {new Date(item.submittedAt).toLocaleString()} • Click to view live status
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          {trackedRequest && (
            <SlaTimeline
              status={trackedRequest.status}
              createdAt={trackedRequest.createdAt}
              deadlineAt={(trackedRequest as any).responseDeadlineAt}
            />
          )}

          <form onSubmit={handleTrack} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              required
              value={trackRefId}
              onChange={(e) => setTrackRefId(e.target.value)}
              placeholder="Reference ID (e.g. JA-2026-...)"
              className="civic-input px-3 py-2.5 font-mono text-sm"
            />
            <input
              required
              value={trackToken}
              onChange={(e) => setTrackToken(e.target.value)}
              placeholder="Private tracking token"
              className="civic-input px-3 py-2.5 font-mono text-sm"
            />
            <button
              type="submit"
              disabled={trackingLoading}
              className="bg-[#0F6E6A] hover:bg-[#0B5754] text-white rounded-[6px] px-4 py-2.5 text-base font-semibold"
            >
              {trackingLoading ? 'Checking...' : 'Check status'}
            </button>
          </form>

          {trackError && (
            <div className="bg-[#FEE2E2] border border-[#B91C1C]/30 rounded-[6px] p-3.5 text-sm text-[#B91C1C]">
              {trackError}
            </div>
          )}

          {trackedRequest && (
            <div className="bg-[#F7F9F8] border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-base text-[#102A43]">{trackedRequest.referenceId}</span>
                <span className="px-2.5 py-1 rounded-[6px] bg-white border border-[#D9E2E3] text-[#0F6E6A] text-sm font-medium">
                  {trackedRequest.status.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="font-semibold text-lg text-[#102A43]">{trackedRequest.title}</div>
              <div className="rounded-[10px] bg-white border border-[#D9E2E3] p-4 text-sm space-y-1.5 text-[#334E68]">
                <div><strong className="text-[#102A43]">Category:</strong> {trackedRequest.categoryId || 'Pending classification'}{trackedRequest.subcategory ? ` • ${trackedRequest.subcategory}` : ''}</div>
                <div><strong className="text-[#102A43]">Handled by:</strong> {trackedRequest.assignedDepartmentCode || 'Pending department routing'}</div>
                <div><strong className="text-[#102A43]">Response deadline:</strong> {trackedRequest.responseDeadlineAt ? new Date(trackedRequest.responseDeadlineAt).toLocaleString() : 'Not set'}</div>
                {trackedRequest.confidential && <div className="font-semibold text-[#B45309]">Identity protected • confidential review</div>}
              </div>

              {(missingPolicyFields.length > 0 || missingFieldMsg) && (
                <div className="rounded-[10px] bg-[#FEF3C7]/40 border border-[#F59E0B]/40 p-4 space-y-3">
                  <div className="text-sm font-semibold text-[#92400E]">
                    Additional Policy Questions Required (Original Grievance Preserved)
                  </div>
                  {missingPolicyFields.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-xs text-[#78350F]">
                        Updated policy rules require only the missing details below. You do not need to re-submit your complaint.
                      </p>
                      {missingPolicyFields.map((f) => {
                        const ftype = (f.type || 'text').toLowerCase();
                        const choices =
                          ftype === 'enum' && f.constraint
                            ? f.constraint.split('|').map((s) => s.trim()).filter(Boolean)
                            : [];
                        const [minRange, maxRange] =
                          ftype === 'integer' && f.constraint?.includes('..')
                            ? f.constraint.split('..')
                            : [undefined, undefined];
                        return (
                          <div key={f.fieldId} className="space-y-1">
                            <label className="block text-xs font-semibold text-[#102A43]">
                              {f.prompt} <span className="text-[#B91C1C]">*</span>
                              {ftype === 'integer' && f.constraint && (
                                <span className="font-normal text-[#486581] ml-1">({f.constraint})</span>
                              )}
                            </label>
                            {ftype === 'boolean' ? (
                              <select
                                value={missingAnswers[f.fieldId] || ''}
                                onChange={(e) =>
                                  setMissingAnswers((prev) => ({ ...prev, [f.fieldId]: e.target.value }))
                                }
                                className="w-full civic-input px-3 py-1.5 text-sm bg-white"
                              >
                                <option value="">Select Yes or No...</option>
                                <option value="true">Yes</option>
                                <option value="false">No</option>
                              </select>
                            ) : ftype === 'enum' ? (
                              <select
                                value={missingAnswers[f.fieldId] || ''}
                                onChange={(e) =>
                                  setMissingAnswers((prev) => ({ ...prev, [f.fieldId]: e.target.value }))
                                }
                                className="w-full civic-input px-3 py-1.5 text-sm bg-white"
                              >
                                <option value="">Select an option...</option>
                                {choices.map((choice) => (
                                  <option key={choice} value={choice}>
                                    {choice}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={ftype === 'number' || ftype === 'integer' ? 'number' : 'text'}
                                step={ftype === 'integer' ? 1 : undefined}
                                min={minRange}
                                max={maxRange}
                                value={missingAnswers[f.fieldId] || ''}
                                onChange={(e) =>
                                  setMissingAnswers((prev) => ({ ...prev, [f.fieldId]: e.target.value }))
                                }
                                placeholder={f.constraint ? `Required (${f.constraint})` : `Enter ${f.prompt}`}
                                className="w-full civic-input px-3 py-1.5 text-sm bg-white"
                              />
                            )}
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        disabled={missingSubmitting}
                        onClick={async () => {
                          setMissingFieldMsg(null);
                          const typedPayload: Record<string, string | number | boolean> = {};
                          for (const f of missingPolicyFields) {
                            const raw = (missingAnswers[f.fieldId] ?? '').trim();
                            if (!raw) {
                              setMissingFieldMsg(`Please answer: "${f.prompt}".`);
                              return;
                            }
                            const ftype = (f.type || 'text').toLowerCase();
                            if (ftype === 'boolean') {
                              if (raw !== 'true' && raw !== 'false') {
                                setMissingFieldMsg(`Please select Yes or No for "${f.prompt}".`);
                                return;
                              }
                              typedPayload[f.fieldId] = raw === 'true';
                            } else if (ftype === 'integer') {
                              if (!/^-?\d+$/.test(raw)) {
                                setMissingFieldMsg(`"${f.prompt}" must be a whole number.`);
                                return;
                              }
                              typedPayload[f.fieldId] = Number(raw);
                            } else {
                              typedPayload[f.fieldId] = raw;
                            }
                          }
                          setMissingSubmitting(true);
                          try {
                            await apiClient.post(
                              `/public/requests/${encodeURIComponent(trackedRequest.referenceId)}/missing-fields`,
                              {
                                trackingToken: trackToken.trim(),
                                answersJson: JSON.stringify(typedPayload),
                              }
                            );
                            setMissingFieldMsg('Missing policy information saved under your original grievance.');
                            await refreshTracked(trackedRequest.referenceId, trackToken.trim());
                          } catch (err: any) {
                            setMissingFieldMsg(
                              err?.response?.data?.message ||
                                'Invalid or incomplete answers. Please check the required fields and try again.'
                            );
                          } finally {
                            setMissingSubmitting(false);
                          }
                        }}
                        className="px-3.5 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-xs font-semibold disabled:opacity-50"
                      >
                        {missingSubmitting ? 'Saving...' : 'Submit Missing Information'}
                      </button>
                    </div>
                  )}
                  {missingFieldMsg && (
                    <div className="text-xs font-medium text-[#102A43]">{missingFieldMsg}</div>
                  )}
                </div>
              )}

              {trackedRequest.history && trackedRequest.history.length > 0 && (
                <div className="pt-3 border-t border-[#D9E2E3] space-y-3">
                  <div className="text-base font-semibold text-[#102A43]">Complaint timeline</div>
                  <ol className="relative border-l-2 border-[#D9E2E3] ml-2 pl-5 space-y-4">
                    {trackedRequest.history.map((h, idx) => (
                      <li key={idx} className="relative">
                        <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#159D98] border-2 border-white" />
                        <div className="text-sm font-semibold text-[#102A43]">
                          {h.newStatus.replace(/_/g, ' ')}
                        </div>
                        <div className="text-sm text-[#334E68] mt-0.5">{h.reason}</div>
                        <div className="text-xs text-[#486581] mt-1">
                          {new Date(h.changedAt).toLocaleString()} • Handled by: {trackedRequest.assignedDepartmentCode || 'Review officer'}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Simulated Department Notification Log (Demo Only) */}
              {simNotifications.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-[#E5E1D7]">
                  <div className="font-semibold text-[#343A35]">
                    Department Notification Log <span className="text-[10px] font-normal text-[#5B635D]">(Simulated Demo Dispatch)</span>
                  </div>
                  {simNotifications.map((n) => (
                    <div key={n.id} className="text-[11px] text-[#5B635D] flex flex-wrap justify-between gap-2 bg-[#F8F6F0] px-2.5 py-1.5 rounded">
                      <span>
                        <strong>{n.eventType}</strong> → {n.departmentName || n.departmentCode} ({n.mockWebhookId || 'MOCK'}) — {n.payloadSummary}
                      </span>
                      <span>{new Date(n.createdAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Citizen Resolution Confirmation */}
              <div className="pt-3 border-t border-[#E5E1D7] space-y-2">
                <div className="font-semibold text-[#343A35]">Confirm Resolution</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={confirmFeedback}
                    onChange={(e) => setConfirmFeedback(e.target.value)}
                    placeholder="Optional feedback note if issue is resolved..."
                    className="flex-1 bg-white border border-[#E5E1D7] rounded-lg px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmMsg(null);
                      try {
                        const res = await confirmCitizenResolution(
                          trackedRequest.referenceId,
                          trackToken.trim(),
                          confirmFeedback.trim() || undefined
                        );
                        setConfirmMsg(res.message);
                        setConfirmFeedback('');
                        await refreshTracked(trackedRequest.referenceId, trackToken.trim());
                      } catch {
                        setConfirmMsg('Unable to confirm resolution. Ensure your reference ID and tracking token are valid.');
                      }
                    }}
                    className="px-3 py-1.5 bg-[#264839] text-white rounded-lg font-bold"
                  >
                    Confirm Resolution
                  </button>
                </div>
                {confirmMsg && <div className="text-[11px] text-[#264839] font-medium">{confirmMsg}</div>}
              </div>

              {/* Citizen Dispute & Automatic Reopening */}
              <div className="pt-3 border-t border-[#E5E1D7] space-y-2">
                <div className="font-semibold text-[#343A35]">Dispute Resolution / Request Reopening</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={disputeReason}
                    onChange={(e) => setDisputeReason(e.target.value)}
                    placeholder="Explain why you dispute this status or resolution (min 10 chars)..."
                    className="flex-1 bg-white border border-[#E5E1D7] rounded-lg px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setDisputeMsg(null);
                      try {
                        const res = await submitCitizenDispute('REQUEST', trackedRequest.referenceId, disputeReason, trackToken.trim());
                        setDisputeMsg(`Dispute ${res.disputeReferenceId} recorded; case reopened for authorized review.`);
                        setDisputeReason('');
                        await refreshTracked(trackedRequest.referenceId, trackToken.trim());
                      } catch {
                        setDisputeMsg('Unable to submit dispute. Ensure backend is running and reason is at least 10 characters.');
                      }
                    }}
                    disabled={disputeReason.trim().length < 10}
                    className="px-3 py-1.5 bg-[#A65D48] text-white rounded-lg font-bold disabled:opacity-50"
                  >
                    Dispute &amp; Reopen
                  </button>
                </div>
                {disputeMsg && <div className="text-[11px] text-[#264839] font-medium">{disputeMsg}</div>}
              </div>
            </div>
          )}
        </div>
      )}
      {/* SECTION 4: CITIZEN OTP ACCOUNT & DASHBOARD */}
      {section === 'account' && (
        <CitizenDashboardPanel onSubmitNew={() => setSection('submit')} />
      )}
    </div>
  );
};
