import React, { useEffect, useState } from 'react';
import {
  FilePlus2,
  ListChecks,
  Search,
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
  PublicRequestItem,
  CitizenRequestCreationResponse,
} from '../api/citizen';
import {
  CitizenIntakeDraft,
  SimulatedDepartmentNotificationItem,
  confirmCitizenResolution,
  fetchComplaintSimulatedNotifications,
  submitCitizenDispute,
} from '../api/agentic';
import { apiClient } from '../api/client';
import { CameraPhotoCapture, CapturedPhotoPayload } from '../components/CameraPhotoCapture';
import { MultilingualAiIntakePanel } from '../components/MultilingualAiIntakePanel';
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
  const [section, setSection] = useState<'board' | 'submit' | 'track' | 'account'>(initialSection);

  useEffect(() => {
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

  // Tracking state
  const [trackRefId, setTrackRefId] = useState('');
  const [trackToken, setTrackToken] = useState('');
  const [trackedRequest, setTrackedRequest] = useState<PublicRequestItem | null>(null);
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

  const t = JAN_AAVASHYAKTA_FORM_I18N[formLang];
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setCreatedResult(null);
    setSubmitting(true);
    try {
      const result = await submitCitizenRequest({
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
      setConsentGiven(false);
    } catch (err: any) {
      setSubmitError(
        err?.response?.data?.message ||
          'Unable to submit request. Ensure the backend service is running and all required fields meet validation rules.'
      );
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
    <div className="space-y-6 animate-fade-up">
      {/* Dark Futuristic Header Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0B1729] text-white border border-[#14B8A6]/25 shadow-civic3d p-6 md:p-8 space-y-5">
        <div className="absolute inset-0 civic-grid-bg opacity-35 pointer-events-none" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="absolute -top-20 right-16 h-56 w-56 rounded-full bg-[#14B8A6]/20 blur-3xl pointer-events-none"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2DD4BF]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6]" />
              Citizen Development Request Board
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
              Jan Aavashyakta — <span className="text-[#5EEAD4]">जन आवश्यकता</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed">
              Submit and explore community development needs for your village or locality.
              Submissions are reviewed for completeness and eligibility—this is not an official government grievance portal or a guarantee of MPLADS funding.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md shrink-0">
            <button
              onClick={() => setSection('board')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                section === 'board'
                  ? 'bg-[#14B8A6] text-[#0B1729] shadow-tealGlow'
                  : 'text-[#E6EDF5] hover:bg-white/10'
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              <span>Public Request Board</span>
            </button>
            <button
              onClick={() => setSection('submit')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                section === 'submit'
                  ? 'bg-[#14B8A6] text-[#0B1729] shadow-tealGlow'
                  : 'text-[#E6EDF5] hover:bg-white/10'
              }`}
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>Submit Need</span>
            </button>
            <button
              onClick={() => setSection('track')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                section === 'track'
                  ? 'bg-[#14B8A6] text-[#0B1729] shadow-tealGlow'
                  : 'text-[#E6EDF5] hover:bg-white/10'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              <span>Track My Request</span>
            </button>
            <button
              onClick={() => setSection('account')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                section === 'account'
                  ? 'bg-white text-[#0B1729] shadow-sm'
                  : 'text-[#E6EDF5] hover:bg-white/10'
              }`}
            >
              <span>Citizen OTP Dashboard</span>
            </button>
          </div>
        </div>

        <div className="relative bg-[#FEF3C7]/15 border border-[#FCD34D]/35 rounded-xl p-3.5 text-xs text-[#FEF3C7] flex items-start gap-2.5 backdrop-blur-md">
          <ShieldAlert className="h-4 w-4 text-[#FCD34D] shrink-0 mt-0.5" />
          <span>
            <strong>Important Distinction:</strong> Accepting a citizen request for further consideration does <strong>not</strong> make it an approved or sanctioned MPLADS work. Official sanction requires MP recommendation and District Authority approval.
          </span>
        </div>
      </section>

      {/* SECTION 1: PUBLIC BOARD */}
      {section === 'board' && (
        <div className="space-y-5">
          <div className="civic-glass rounded-2xl p-4 flex flex-wrap gap-3 items-center justify-between">
            <div className="flex flex-wrap gap-3 items-center">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0B1729] focus:outline-none focus:border-[#0F8B83] focus:bg-white"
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
                className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-3.5 py-2 text-xs text-[#0B1729] placeholder-[#627D98] focus:outline-none focus:border-[#0F8B83] focus:bg-white"
              />
            </div>
            <div className="text-[11px] font-medium text-[#486581]">
              Showing only moderated &amp; approved-for-publication requests
            </div>
          </div>

          {boardError && (
            <div className="bg-[#FEF3C7]/70 border border-[#FCD34D] rounded-2xl p-4 text-xs text-[#92400E] flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 text-[#B45309] shrink-0" />
              <span>{boardError}</span>
            </div>
          )}

          {!boardLoading && !boardError && requests.length === 0 && (
            <div className="civic-panel-3d p-10 text-center text-sm text-[#486581]">
              No moderated public development requests found yet. Submit a new community need or check back after moderation.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {requests.map((req) => (
              <div key={req.id} className="civic-panel-3d p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-[#0B6E68] bg-[#E6FAF7] px-2.5 py-0.5 rounded-lg border border-[#99E6DC]">
                    {req.referenceId}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#F3F6FA] border border-[#D8E2EC] text-[#102A43]">
                    {req.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#0B1729] leading-snug">{req.title}</h3>
                <p className="text-xs sm:text-sm text-[#486581] leading-relaxed">{req.description}</p>
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#486581]">
                  <span className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#0F8B83]" />
                    {req.villageLocality}, {req.district}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#D97706]" />
                    {new Date(req.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div className="pt-3 border-t border-[#E6EDF5] flex items-center justify-between gap-2">
                  <button
                    onClick={() => handleSupport(req.referenceId)}
                    className="px-3.5 py-2 rounded-xl bg-[#E6FAF7] hover:bg-[#0F8B83] text-[#0B6E68] hover:text-white border border-[#99E6DC] text-xs font-bold flex items-center gap-1.5 transition-all"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    <span>Support ({req.supportCount})</span>
                  </button>
                  <span className="text-[11px] font-medium text-[#627D98]">
                    Category: {req.category.replace(/_/g, ' ')}
                  </span>
                </div>
                {supportMessages[req.referenceId] && (
                  <div className="text-[11px] text-[#0B6E68] bg-[#E6FAF7]/70 p-2.5 rounded-xl border border-[#99E6DC]">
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
          <form onSubmit={handleSubmit} className="civic-panel-3d p-6 md:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EDF5] pb-4">
            <h2 className="text-lg font-bold text-[#0B1729]">{t.formHeading}</h2>
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[#E6FAF7] text-[#0B6E68] border border-[#99E6DC]">
              {formLang === 'mr' ? 'मराठी' : formLang === 'hi' ? 'हिन्दी' : 'English'}
            </span>
          </div>

          {createdResult && (
            <div className="bg-[#E6FAF7] border border-[#99E6DC] rounded-2xl p-5 space-y-2 text-xs text-[#0B6E68]">
              <div className="flex items-center gap-2 font-bold text-sm">
                <CheckCircle2 className="h-4.5 w-4.5 text-[#0F8B83]" />
                <span>{t.successTitle}</span>
              </div>
              <div>
                <strong>{t.referenceIdLabel}</strong> <span className="font-mono font-bold">{createdResult.referenceId}</span>
              </div>
              <div>
                <strong>{t.trackingTokenLabel}</strong>{' '}
                <span className="font-mono bg-white px-2.5 py-1 rounded-lg border border-[#99E6DC]">{createdResult.trackingToken}</span>
              </div>
              <div className="text-[11px]">{createdResult.disclaimer}</div>
            </div>
          )}

          {submitError && (
            <div className="bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl p-3.5 text-xs text-[#991B1B]">
              {submitError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="md:col-span-2">
              <label className="block font-semibold text-[#0B1729] mb-1">{t.titleLabel}</label>
              <input
                required
                minLength={5}
                maxLength={300}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.titlePlaceholder}
                className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#0B1729] mb-1">{t.categoryLabel}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
              >
                {DEVELOPMENT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{t.categories[c.value] || c.label}</option>
                ))}
              </select>
              <span className="text-[10px] text-[#486581]">
                {t.categoryNote}
              </span>
            </div>

            <div>
              <label className="block font-semibold text-[#0B1729] mb-1">{t.stateLabel}</label>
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
                className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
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
                <label className="block font-semibold text-[#0B1729]">{t.districtLabel}</label>
                {manualDistrict && availableDistricts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualDistrict(false);
                      setDistrict('');
                    }}
                    className="text-[10px] text-[#0F8B83] hover:text-[#0B6E68] underline font-semibold"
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
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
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
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors disabled:opacity-60"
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
                <label className="block font-semibold text-[#0B1729]">{t.blockLabel}</label>
                {manualBlock && availableBlocks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualBlock(false);
                      setBlockTaluka('');
                    }}
                    className="text-[10px] text-[#0F8B83] hover:text-[#0B6E68] underline font-semibold"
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
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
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
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors disabled:opacity-60"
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
                <label className="block font-semibold text-[#0B1729]">{t.gramPanchayatLabel}</label>
                {manualGramPanchayat && availableGramPanchayats.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualGramPanchayat(false);
                      setGramPanchayat('');
                    }}
                    className="text-[10px] text-[#0F8B83] hover:text-[#0B6E68] underline font-semibold"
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
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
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
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors disabled:opacity-60"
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
                <label className="block font-semibold text-[#0B1729]">{t.villageLabel}</label>
                {manualVillage && availableVillages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualVillage(false);
                      setVillageLocality('');
                    }}
                    className="text-[10px] text-[#0F8B83] hover:text-[#0B6E68] underline font-semibold"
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
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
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
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors disabled:opacity-60"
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
              <label className="block font-semibold text-[#0B1729] mb-1">{t.descriptionLabel}</label>
              <textarea
                required
                minLength={15}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.descriptionPlaceholder}
                className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-[#0B1729] mb-1">{t.reasonLabel}</label>
              <textarea
                required
                minLength={10}
                rows={2}
                value={reasonForNeed}
                onChange={(e) => setReasonForNeed(e.target.value)}
                placeholder={t.reasonPlaceholder}
                className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#0B1729] mb-1">
                {t.peopleAffectedLabel}
              </label>
              <input
                type="number"
                min={1}
                value={peopleAffected}
                onChange={(e) => setPeopleAffected(e.target.value)}
                className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-[#0B1729] mb-1">{t.latitudeLabel}</label>
                <input
                  type="number"
                  step="any"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#0B1729] mb-1">{t.longitudeLabel}</label>
                <input
                  type="number"
                  step="any"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#0B1729] mb-1">
                {t.nameLabel}
              </label>
              <input
                value={citizenName}
                onChange={(e) => setCitizenName(e.target.value)}
                className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#0B1729] mb-1">
                {t.contactLabel}
              </label>
              <input
                value={citizenContact}
                onChange={(e) => setCitizenContact(e.target.value)}
                className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-[#0B1729] transition-colors"
              />
            </div>
          </div>

          <CameraPhotoCapture value={photoEvidence} onChange={setPhotoEvidence} />

          {photoUploadNotice && (
            <div className="text-xs text-[#0F8B83] font-semibold">{photoUploadNotice}</div>
          )}

          <label className="flex items-start gap-2 text-xs text-[#0B1729] bg-[#F3F6FA] p-3 rounded-lg border border-[#D8E2EC]">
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

          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-3 text-base font-semibold civic-btn-futuristic disabled:opacity-50"
          >
            {submitting ? t.submittingBtn : t.submitBtn}
          </button>
        </form>
        </div>
      )}

      {/* SECTION 3: TRACK MY REQUEST */}
      {section === 'track' && (
        <div className="civic-panel-3d p-6 md:p-7 space-y-6">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0F8B83]">
              Live Case Status
            </div>
            <h2 className="text-xl font-bold text-[#0B1729]">Track my complaint</h2>
          </div>
          <form onSubmit={handleTrack} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              required
              value={trackRefId}
              onChange={(e) => setTrackRefId(e.target.value)}
              placeholder="Reference ID (e.g. JA-2026-...)"
              className="civic-input px-3.5 py-2.5 font-mono text-sm rounded-xl bg-[#F3F6FA] focus:bg-white"
            />
            <input
              required
              value={trackToken}
              onChange={(e) => setTrackToken(e.target.value)}
              placeholder="Private tracking token"
              className="civic-input px-3.5 py-2.5 font-mono text-sm rounded-xl bg-[#F3F6FA] focus:bg-white"
            />
            <button
              type="submit"
              disabled={trackingLoading}
              className="px-5 py-2.5 text-sm font-semibold civic-btn-futuristic disabled:opacity-50"
            >
              {trackingLoading ? 'Checking...' : 'Check status'}
            </button>
          </form>

          {trackError && (
            <div className="bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl p-3.5 text-sm text-[#991B1B]">
              {trackError}
            </div>
          )}

          {trackedRequest && (
            <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-2xl p-5 md:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-base text-[#0B1729]">{trackedRequest.referenceId}</span>
                <span className="px-3 py-1 rounded-full bg-[#0B1729] text-[#5EEAD4] text-xs font-bold uppercase tracking-wider">
                  {trackedRequest.status.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="font-bold text-lg text-[#0B1729]">{trackedRequest.title}</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                <div className="rounded-xl bg-white border border-[#D8E2EC] p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#627D98]">Category</div>
                  <div className="font-semibold text-[#0B1729] mt-0.5">
                    {trackedRequest.categoryId || 'Pending classification'}
                    {trackedRequest.subcategory ? ` • ${trackedRequest.subcategory}` : ''}
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-[#D8E2EC] p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#627D98]">Handled by</div>
                  <div className="font-semibold text-[#0B1729] mt-0.5">
                    {trackedRequest.assignedDepartmentCode || 'Pending department routing'}
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-[#D8E2EC] p-3.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#627D98]">Response deadline</div>
                  <div className="font-semibold text-[#0B1729] mt-0.5">
                    {trackedRequest.responseDeadlineAt ? new Date(trackedRequest.responseDeadlineAt).toLocaleString() : 'Not set'}
                  </div>
                </div>
              </div>
              {trackedRequest.confidential && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FEF3C7] border border-[#FCD34D] text-xs font-bold text-[#92400E]">
                  Identity protected • confidential review
                </div>
              )}

              {trackedRequest.history && trackedRequest.history.length > 0 && (
                <div className="pt-4 border-t border-[#D8E2EC] space-y-4">
                  <div className="text-base font-bold text-[#0B1729]">Complaint timeline</div>
                  <ol className="relative space-y-4 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-gradient-to-b before:from-[#14B8A6] before:via-[#0F8B83] before:to-[#D8E2EC]">
                    {trackedRequest.history.map((h, idx) => (
                      <li key={idx} className="relative pl-9">
                        <span
                          className={`absolute left-0 top-1 h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white ring-4 ring-[#F3F6FA] ${
                            idx === 0
                              ? 'bg-[#14B8A6] shadow-tealGlow'
                              : 'bg-[#0B1729]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="rounded-xl bg-white border border-[#D8E2EC] p-4 shadow-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-[#0B1729]">
                              {h.newStatus.replace(/_/g, ' ')}
                            </span>
                            <span className="text-[11px] font-mono text-[#627D98]">
                              {new Date(h.changedAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-sm text-[#334E68] mt-1">{h.reason}</div>
                          <div className="text-xs text-[#627D98] mt-1.5">
                            Handled by: <strong className="text-[#0B1729]">{trackedRequest.assignedDepartmentCode || 'Review officer'}</strong>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Simulated Department Notification Log (Demo Only) */}
              {simNotifications.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-[#D8E2EC]">
                  <div className="font-bold text-sm text-[#0B1729]">
                    Department Notification Log <span className="text-xs font-normal text-[#627D98]">(Simulated Demo Dispatch)</span>
                  </div>
                  {simNotifications.map((n) => (
                    <div key={n.id} className="text-xs text-[#334E68] flex flex-wrap justify-between gap-2 bg-white border border-[#D8E2EC] px-3.5 py-2.5 rounded-xl">
                      <span>
                        <strong className="text-[#0F8B83]">{n.eventType}</strong> → {n.departmentName || n.departmentCode} ({n.mockWebhookId || 'MOCK'}) — {n.payloadSummary}
                      </span>
                      <span className="text-[#627D98] font-mono">{new Date(n.createdAt).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Citizen Resolution Confirmation */}
              <div className="pt-3 border-t border-[#D8E2EC] space-y-2.5">
                <div className="font-bold text-sm text-[#0B1729]">Confirm Resolution</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={confirmFeedback}
                    onChange={(e) => setConfirmFeedback(e.target.value)}
                    placeholder="Optional feedback note if issue is resolved..."
                    className="flex-1 bg-white border border-[#D8E2EC] rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-[#0F8B83]"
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
                    className="px-4 py-2 bg-[#0F8B83] hover:bg-[#0B6E68] text-white rounded-xl text-xs font-bold transition-colors"
                  >
                    Confirm Resolution
                  </button>
                </div>
                {confirmMsg && <div className="text-xs text-[#0B6E68] font-semibold">{confirmMsg}</div>}
              </div>

              {/* Citizen Dispute & Automatic Reopening */}
              <div className="pt-3 border-t border-[#D8E2EC] space-y-2.5">
                <div className="font-bold text-sm text-[#0B1729]">Dispute Resolution / Request Reopening</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={disputeReason}
                    onChange={(e) => setDisputeReason(e.target.value)}
                    placeholder="Explain why you dispute this status or resolution (min 10 chars)..."
                    className="flex-1 bg-white border border-[#D8E2EC] rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-[#B91C1C]"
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
                    className="px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    Dispute &amp; Reopen
                  </button>
                </div>
                {disputeMsg && <div className="text-xs text-[#0B6E68] font-semibold">{disputeMsg}</div>}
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
