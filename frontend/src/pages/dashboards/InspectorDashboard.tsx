import React, { useEffect, useState } from 'react';
import {
  Compass,
  MapPin,
  ClipboardList,
  CheckSquare,
  UploadCloud,
  Lock,
  Navigation,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { useActiveUser } from '../../hooks/useActiveUser';
import { apiClient } from '../../api/client';
import { compareAssignmentEvidence, EvidenceAssessmentItem } from '../../api/evidence';
import { CameraPhotoCapture, CapturedPhotoPayload } from '../../components/CameraPhotoCapture';
import { BUILTIN_ADMIN_LOCATIONS, getDistrictsForState, getStates } from '../../data/adminLocations';
import {
  getOfflineDrafts,
  saveOfflineDraft,
  updateDraftStatus,
  OfflineInspectionDraft,
} from '../../utils/offlineStorage';

interface InspectorDashboardProps {
  onNavigateToMap: () => void;
}

interface BackendAssignment {
  id: string;
  targetType: string;
  targetId: string;
  workCodeOrRef: string;
  category: string;
  departmentCode: string | null;
  inspectorActorRef: string | null;
  district: string;
  state: string;
  blockTehsil: string | null;
  villageTown: string | null;
  priority: string;
  status: string;
  routingReason: string;
}

interface AssignmentComplaintDetails {
  assignmentId: string;
  referenceId: string;
  title: string;
  category: string;
  departmentCode: string | null;
  priority: string;
  status: string;
  district: string;
  blockTaluka: string | null;
  villageLocality: string;
  latitude: number | null;
  longitude: number | null;
  description: string;
  reasonForNeed: string;
  aiVerificationSummary: string | null;
  duplicateGroupCode: string | null;
  evidenceRefs: string[];
}

interface DistrictWorkItem {
  requestId: string;
  referenceId: string;
  title: string;
  category: string;
  state: string;
  district: string;
  villageLocality: string;
  status: string;
  assignedDepartmentCode?: string | null;
  assignmentId?: string | null;
  inspectorActorRef?: string | null;
  assignmentStatus: string;
}

export const InspectorDashboard: React.FC<InspectorDashboardProps> = ({ onNavigateToMap }) => {
  const user = useActiveUser();
  const [assignments, setAssignments] = useState<BackendAssignment[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedAssignment, setSelectedAssignment] = useState<string | null>(null);
  const [fieldStage, setFieldStage] = useState('ROOF_SLAB');
  const [fieldProgress, setFieldProgress] = useState('45');
  const [fieldNotes, setFieldNotes] = useState('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lon: number; acc: number } | null>(null);
  const [inspectorPhoto, setInspectorPhoto] = useState<CapturedPhotoPayload | null>(null);
  const [evidenceAssessment, setEvidenceAssessment] = useState<EvidenceAssessmentItem | null>(null);
  const [drafts, setDrafts] = useState<OfflineInspectionDraft[]>(() => getOfflineDrafts());
  const [aiAssist, setAiAssist] = useState<{
    inspectionSummary: string;
    claimedVsObservedDiscrepancy: boolean;
    discrepancySeverity: string;
    missingEvidenceChecklist: string[];
    disclaimer: string;
  } | null>(null);
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [complaintDetails, setComplaintDetails] = useState<AssignmentComplaintDetails | null>(null);
  const [filterState, setFilterState] = useState<string>(() => user.state || 'Maharashtra');
  const [filterDistrict, setFilterDistrict] = useState<string>(() => user.district || 'Nanded');
  const [districtWork, setDistrictWork] = useState<DistrictWorkItem[]>([]);
  const [districtLoading, setDistrictLoading] = useState<boolean>(false);

  const availableStates = getStates(BUILTIN_ADMIN_LOCATIONS);
  const availableDistricts = filterState ? getDistrictsForState(BUILTIN_ADMIN_LOCATIONS, filterState) : [];

  const loadDistrictWork = async (st: string, dist: string) => {
    setDistrictLoading(true);
    try {
      const res = await apiClient.get<DistrictWorkItem[]>('/routing/district-work', {
        params: {
          state: st || undefined,
          district: dist || undefined,
        },
      });
      setDistrictWork(res.data || []);
    } catch {
      setDistrictWork([]);
    } finally {
      setDistrictLoading(false);
    }
  };

  const handleClaimAndInspect = async (item: DistrictWorkItem) => {
    setLoadError(null);
    setSubmitError(null);
    try {
      const res = await apiClient.post<BackendAssignment>(`/routing/district-work/${item.requestId}/claim`);
      await loadAssignments();
      setSelectedAssignment(res.data.id);
      await loadDistrictWork(filterState, filterDistrict);
    } catch (err: any) {
      setSubmitError(err?.response?.data?.message || 'Unable to claim this district complaint for inspection.');
    }
  };

  const loadAssignments = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiClient.get<BackendAssignment[]>('/routing/my-assignments');
      const list = res.data || [];
      setAssignments(list);
      if (list.length > 0 && !list.some((a) => a.id === selectedAssignment)) {
        setSelectedAssignment(list[0].id);
      }
    } catch (err: any) {
      setAssignments([]);
      setLoadError(
        err?.response?.status === 403 || err?.response?.status === 401
          ? 'Access denied: Field Inspector authorization required.'
          : err?.response?.data?.message || 'Unable to load assigned inspections from backend.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssignments();
    window.addEventListener('nirikshan_user_changed', loadAssignments);
    return () => window.removeEventListener('nirikshan_user_changed', loadAssignments);
  }, []);

  useEffect(() => {
    setFilterState(user.state || 'Maharashtra');
    setFilterDistrict(user.district || 'Nanded');
  }, [user.id, user.state, user.district]);

  useEffect(() => {
    void loadDistrictWork(filterState, filterDistrict);
  }, [filterState, filterDistrict]);

  const activeSite = assignments.find((a) => a.id === selectedAssignment) || assignments[0] || null;

  useEffect(() => {
    if (!activeSite) {
      setComplaintDetails(null);
      return;
    }
    if (activeSite.targetType === 'REQUEST' || activeSite.targetType === 'CITIZEN_REQUEST') {
      apiClient
        .get<AssignmentComplaintDetails>(`/routing/my-assignments/${activeSite.id}/details`)
        .then((res) => setComplaintDetails(res.data))
        .catch(() => setComplaintDetails(null));
    } else {
      setComplaintDetails(null);
    }
  }, [activeSite?.id]);

  const handleCaptureGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setGpsCoords({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        acc: Math.round(pos.coords.accuracy),
      });
    });
  };

  const handleRunAiAssistant = async () => {
    if (!activeSite) return;
    const reportedPct = 65;
    const observedPct = Number(fieldProgress) || 0;
    try {
      const res = await apiClient.post('/inspections/ai-assist', {
        workCode: activeSite.workCodeOrRef || activeSite.targetId,
        projectTitle: `${activeSite.category} (${activeSite.district})`,
        workCategory: activeSite.category,
        reportedProgressPct: reportedPct,
        observedProgressPct: observedPct,
        observedStage: fieldStage,
        hasExif: gpsCoords !== null,
        photoCount: gpsCoords ? 1 : 0,
      });
      setAiAssist(res.data);
    } catch {
      const gap = Math.abs(reportedPct - observedPct);
      setAiAssist({
        inspectionSummary: `Inspection summary for ${activeSite.workCodeOrRef || activeSite.targetId}: Reported ${reportedPct}% vs Observed ${observedPct}% at stage ${fieldStage}.`,
        claimedVsObservedDiscrepancy: gap > 20,
        discrepancySeverity: gap > 35 ? 'HIGH' : gap > 20 ? 'MODERATE' : 'NONE',
        missingEvidenceChecklist: gpsCoords
          ? ['Ensure site board photo is attached']
          : ['EXIF GPS metadata unavailable', 'Capture at least one on-site photo'],
        disclaimer: 'AI inspection summary highlights potential discrepancies for human review. It is not independent completion proof.',
      });
    }
  };

  const submitComplaintWithOutcome = async (
    resolutionOutcome: 'FIELD_COMPLETED' | 'ESCALATE_TO_REVIEWER'
  ) => {
    if (!activeSite) return;
    setSubmittedNote(null);
    setSubmitError(null);
    try {
      // Upload photo evidence FIRST so backend evidence checks see the uploaded photo
      let uploadedPhotoName: string | null = inspectorPhoto?.file?.name ?? null;
      if (inspectorPhoto?.file) {
        const fd = new FormData();
        fd.append('file', inspectorPhoto.file);
        if (gpsCoords?.lat != null) fd.append('latitude', String(gpsCoords.lat));
        if (gpsCoords?.lon != null) fd.append('longitude', String(gpsCoords.lon));
        if (gpsCoords?.acc != null) fd.append('gpsAccuracyMeters', String(gpsCoords.acc));
        fd.append('capturedAt', inspectorPhoto.capturedAt || new Date().toISOString());
        const upRes = await apiClient.post<{ fileName?: string }>(
          `/routing/my-assignments/${activeSite.id}/verification-photo`,
          fd,
          { headers: { 'Content-Type': 'multipart/form-data' } }
        );
        uploadedPhotoName = upRes.data?.fileName || uploadedPhotoName;
        setInspectorPhoto(null);
      }

      await apiClient.post(`/routing/my-assignments/${activeSite.id}/submit-verification`, {
        observations:
          fieldNotes ||
          (resolutionOutcome === 'FIELD_COMPLETED'
            ? 'Field work completed; submitted for District Reviewer approval and citizen confirmation.'
            : 'Issue not resolved in field; escalated to District Reviewer.'),
        latitude: gpsCoords?.lat ?? null,
        longitude: gpsCoords?.lon ?? null,
        photoName: uploadedPhotoName,
        resolutionOutcome,
      });

      if (uploadedPhotoName) {
        try {
          const cmp = await compareAssignmentEvidence(activeSite.id);
          setEvidenceAssessment(cmp);
        } catch {
          // Non-blocking
        }
      }
      setSubmittedNote(
        resolutionOutcome === 'FIELD_COMPLETED'
          ? `Field work completed for ${activeSite.workCodeOrRef}. Sent to District Reviewer approval and citizen confirmation before final closure.`
          : `Complaint ${activeSite.workCodeOrRef} escalated to District Reviewer (UNDER_REVIEW).`
      );
      loadAssignments();
    } catch (err: any) {
      const status = err?.response?.status;
      const backendMsg = err?.response?.data?.message;
      if (status === 403 || status === 401) {
        setSubmitError(
          backendMsg ||
            'Access denied: Ensure you are signed in as the assigned Field Inspector for this complaint\'s district and department.'
        );
      } else if (status === 409) {
        setSubmitError(
          backendMsg ||
            'Completion blocked: Upload supporting site evidence and finish all dependent department tasks first.'
        );
      } else {
        setSubmitError(backendMsg || 'Failed to submit complaint verification update.');
      }
    }
  };

  const handleInspectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSite) return;
    setSubmittedNote(null);
    setSubmitError(null);

    if (activeSite.targetType === 'REQUEST' || activeSite.targetType === 'CITIZEN_REQUEST') {
      await submitComplaintWithOutcome('ESCALATE_TO_REVIEWER');
      return;
    }

    const payload = {
      projectId: activeSite.targetId,
      stageObserved: fieldStage,
      physicalProgressPct: Number(fieldProgress) || 0,
      summaryRemarks: fieldNotes || 'Field observation recorded',
      gpsLatitude: gpsCoords?.lat,
      gpsLongitude: gpsCoords?.lon,
      gpsAccuracyMeters: gpsCoords?.acc,
      clientCapturedAt: new Date().toISOString(),
      offlineDraftId: `insp-${activeSite.targetId}-${Date.now()}`,
    };

    try {
      const res = await apiClient.post('/inspections/submit', payload);
      setSubmittedNote(
        `Inspection ${res.data.inspectionId} persisted (${res.data.status}) and queued for District Reviewer approval.`
      );
      loadAssignments();
    } catch (err: any) {
      if (err?.response?.status === 403 || err?.response?.status === 401) {
        setSubmitError(err?.response?.data?.message || 'Forbidden: You are not assigned to this project.');
        return;
      }
      const saved = saveOfflineDraft({
        projectId: activeSite.targetId,
        workCode: activeSite.workCodeOrRef || activeSite.targetId,
        stageObserved: fieldStage,
        physicalProgressPct: Number(fieldProgress) || 0,
        remarks: fieldNotes || 'Field observation recorded',
        gpsLatitude: gpsCoords?.lat,
        gpsLongitude: gpsCoords?.lon,
        gpsAccuracyMeters: gpsCoords?.acc,
      });
      setDrafts(getOfflineDrafts());
      setSubmittedNote(`Backend unreachable; saved offline inspection draft ${saved.draftId} for sync.`);
    }
  };

  const handleSyncDraft = async (draft: OfflineInspectionDraft) => {
    if (draft.syncStatus === 'SYNCED') return;
    try {
      await apiClient.post('/inspections/submit', {
        projectId: draft.projectId,
        stageObserved: draft.stageObserved,
        physicalProgressPct: draft.physicalProgressPct,
        summaryRemarks: draft.remarks,
        gpsLatitude: draft.gpsLatitude,
        gpsLongitude: draft.gpsLongitude,
        gpsAccuracyMeters: draft.gpsAccuracyMeters,
        clientCapturedAt: draft.clientCapturedAt,
        offlineDraftId: draft.idempotencyKey,
      });
      updateDraftStatus(draft.draftId, 'SYNCED');
    } catch (err: any) {
      updateDraftStatus(
        draft.draftId,
        'SYNC_FAILED',
        err?.response?.data?.message || 'Backend offline; draft preserved locally for retry.'
      );
    }
    setDrafts(getOfflineDrafts());
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Mobile-First Field Header */}
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="h-10 w-10 rounded-lg bg-[#EFF5FD] border border-[#C8DCF7] flex items-center justify-center flex-shrink-0">
              <Compass className="h-5 w-5 text-[#0755B8]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#17365D]">Field Inspector Console</h2>
              <p className="text-xs text-[#64748B]">
                {user.district || 'Assigned District'}, {user.state || 'State'} • Site Verification &amp; Geotagged Evidence
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadAssignments}
              className="flex items-center gap-1 bg-[#F8FAFC] hover:bg-[#EFF5FD] text-[#17365D] border border-[#DCE3EC] font-semibold text-xs px-2.5 py-2 rounded-md transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onNavigateToMap}
              className="flex items-center gap-1.5 bg-[#0755B8] hover:bg-[#064596] text-white font-semibold text-xs px-3.5 py-2 rounded-md transition flex-shrink-0"
            >
              <Navigation className="h-3.5 w-3.5" />
              <span>Open Map</span>
            </button>
          </div>
        </div>
      </div>

      {/* RBAC Notice matching backend ProjectSecurityService */}
      <div className="bg-[#EFF5FD] border border-[#C8DCF7] rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-[#17365D]">
        <Lock className="h-4 w-4 text-[#0755B8] mt-0.5 flex-shrink-0" />
        <div>
          <strong>Field Isolation Policy Active:</strong> To preserve objective physical verification,
          AI Verification-Priority Scores, portfolio analytics, and contractor histories are hidden from Field Inspectors.
        </div>
      </div>

      {loadError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-4 flex items-center justify-between gap-3 text-xs text-[#991B1B]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            onClick={loadAssignments}
            className="px-3 py-1 bg-white border border-[#FECACA] rounded-md font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {/* State & District Worklist Filter */}
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#17365D]">
              District Complaints &amp; Field Works ({districtWork.length})
            </h3>
            <p className="text-xs text-[#64748B]">
              Select any State &amp; District to view active complaints and inspect/submit field verification directly.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <select
              value={filterState}
              onChange={(e) => {
                setFilterState(e.target.value);
                setFilterDistrict('');
              }}
              className="bg-[#FAF8F5] border border-[#DCE3EC] rounded px-2.5 py-1.5 text-[#17365D]"
              aria-label="Filter by State"
            >
              <option value="">All States</option>
              {availableStates.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              value={filterDistrict}
              onChange={(e) => setFilterDistrict(e.target.value)}
              className="bg-[#FAF8F5] border border-[#DCE3EC] rounded px-2.5 py-1.5 text-[#17365D]"
              aria-label="Filter by District"
            >
              <option value="">All Districts</option>
              {availableDistricts.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
              {filterDistrict && !availableDistricts.includes(filterDistrict) && (
                <option value={filterDistrict}>{filterDistrict}</option>
              )}
            </select>
            <button
              type="button"
              onClick={() => loadDistrictWork(filterState, filterDistrict)}
              className="px-2.5 py-1.5 border border-[#DCE3EC] rounded bg-white hover:bg-[#F8FAFC] text-[#17365D] font-semibold"
            >
              {districtLoading ? 'Loading...' : 'Refresh'}
            </button>
          </div>
        </div>
        {districtWork.length === 0 ? (
          <div className="text-xs text-[#64748B]">
            No complaints found in {filterDistrict || 'selected district'} ({filterState || 'All States'}).
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] border border-[#DCE3EC] rounded-md max-h-64 overflow-y-auto">
            {districtWork.map((item) => (
              <div key={item.requestId} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#0755B8]">{item.referenceId}</span>
                    <span className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#334155] font-medium">
                      {item.category}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#B45309] font-medium">
                      {item.status}
                    </span>
                  </div>
                  <div className="font-semibold text-[#17365D] mt-0.5">{item.title}</div>
                  <div className="text-[11px] text-[#64748B]">
                    {item.villageLocality}, {item.district}, {item.state}
                    {item.inspectorActorRef ? ` • Assigned: ${item.inspectorActorRef}` : ' • Ready for inspection'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleClaimAndInspect(item)}
                  className="px-3 py-1.5 rounded bg-[#0F6E6A] hover:bg-[#0B5754] text-white font-semibold shrink-0"
                >
                  Inspect &amp; Submit Photo
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Assigned Site Visit Cards */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5 px-1">
          <MapPin className="h-3.5 w-3.5 text-[#0755B8]" />
          <span>Assigned Site Visits ({assignments.length})</span>
        </h3>

        {!loading && !loadError && assignments.length === 0 && (
          <div className="bg-white border border-[#DCE3EC] rounded-lg p-6 text-center text-xs text-[#64748B]">
            No active site inspections are currently assigned to your account.
          </div>
        )}

        {assignments.map((site, idx) => {
          const isSelected = activeSite?.id === site.id;
          return (
            <div
              key={site.id}
              onClick={() => setSelectedAssignment(site.id)}
              className={`p-4 rounded-lg border transition cursor-pointer ${
                isSelected
                  ? 'bg-[#EFF5FD] border-[#0755B8] shadow-sm'
                  : 'bg-white border-[#DCE3EC] hover:border-[#93C5FD]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[#0755B8] font-bold">
                    {site.workCodeOrRef || site.targetId}
                  </span>
                  {idx === 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#0755B8] text-white">
                      NEXT TASK
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]">
                  {site.status} • {site.priority} • {site.category}
                </span>
              </div>
              <div className="text-sm font-semibold text-[#17365D]">
                {site.departmentCode || site.category} Inspection ({site.targetType})
              </div>
              <div className="text-xs text-[#64748B] mt-1">
                {[site.villageTown, site.blockTehsil, site.district, site.state].filter(Boolean).join(', ')}
              </div>
              <div className="text-[11px] text-[#475569] mt-1.5">{site.routingReason}</div>
            </div>
          );
        })}
      </div>

      {/* Field Inspection & Evidence Submission */}
      {activeSite && (
        <form
          onSubmit={handleInspectionSubmit}
          className="bg-white border border-[#DCE3EC] rounded-lg p-4 sm:p-5 space-y-4 shadow-sm"
        >
          {(activeSite.targetType === 'REQUEST' || activeSite.targetType === 'CITIZEN_REQUEST') && (
            <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-md p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#17365D]">
                  Assigned Citizen Complaint: {complaintDetails?.referenceId || activeSite.workCodeOrRef}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiClient.get<AssignmentComplaintDetails>(
                        `/routing/my-assignments/${activeSite.id}/details`
                      );
                      setComplaintDetails(res.data);
                    } catch {
                      // ignore
                    }
                  }}
                  className="text-[11px] font-semibold text-[#0755B8] hover:underline"
                >
                  Load Complaint Details &amp; Evidence
                </button>
              </div>
              {complaintDetails && (
                <div className="space-y-1.5 text-xs text-[#334155]">
                  <div><strong>Title:</strong> {complaintDetails.title}</div>
                  <div><strong>Description:</strong> {complaintDetails.description}</div>
                  <div>
                    <strong>Location:</strong>{' '}
                    {[complaintDetails.villageLocality, complaintDetails.blockTaluka, complaintDetails.district]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                  {complaintDetails.aiVerificationSummary && (
                    <div className="bg-blue-50 border border-blue-200 rounded px-2.5 py-1.5 text-[11px] text-[#0755B8]">
                      <strong>AI Verification Summary:</strong> {complaintDetails.aiVerificationSummary}
                    </div>
                  )}
                  {complaintDetails.duplicateGroupCode && (
                    <div className="text-[11px] text-purple-800 font-semibold">
                      Duplicate Group: {complaintDetails.duplicateGroupCode}
                    </div>
                  )}
                  {complaintDetails.evidenceRefs.length > 0 && (
                    <div className="text-[11px] text-[#475569]">
                      <strong>Citizen Evidence:</strong> {complaintDetails.evidenceRefs.join(', ')}
                    </div>
                  )}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.post(`/routing/my-assignments/${activeSite.id}/start-verification`);
                        setSubmittedNote(`Started field verification for ${complaintDetails.referenceId} (FIELD_VERIFICATION_IN_PROGRESS).`);
                        loadAssignments();
                      }}
                      className="px-3 py-1 bg-[#0755B8] hover:bg-[#064596] text-white rounded text-[11px] font-semibold"
                    >
                      Mark Field Verification In Progress
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="flex items-center justify-between border-b border-[#DCE3EC] pb-3">
            <h3 className="text-sm font-bold text-[#17365D] flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-[#0755B8]" />
              <span>Site Observation &amp; Evidence Submission</span>
            </h3>
            <span className="text-[10px] font-mono text-[#0755B8] bg-[#EFF5FD] px-2 py-0.5 rounded border border-[#C8DCF7]">
              {activeSite.workCodeOrRef || activeSite.targetId}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Observed Construction Stage</label>
              <select
                value={fieldStage}
                onChange={(e) => setFieldStage(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-[#CBD5E1] rounded-md px-3 py-2.5 text-xs text-[#17365D] focus:bg-white focus:border-[#0755B8] focus:outline-none transition-colors"
              >
                <option value="EXCAVATION">Site Clearing / Excavation</option>
                <option value="FOUNDATION">Foundation / Plinth</option>
                <option value="SUPERSTRUCTURE">Superstructure / Masonry</option>
                <option value="ROOF_SLAB">Roof Slab / Structural Completion</option>
                <option value="FINISHING">Finishing &amp; Commissioning</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Estimated Physical Progress (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={fieldProgress}
                onChange={(e) => setFieldProgress(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-[#CBD5E1] rounded-md px-3 py-2.5 text-xs text-[#17365D] focus:bg-white focus:border-[#0755B8] focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#475569] mb-1">Inspector Field Remarks</label>
            <textarea
              rows={3}
              value={fieldNotes}
              onChange={(e) => setFieldNotes(e.target.value)}
              placeholder="Record physical measurements, site conditions, and MB verification notes..."
              className="w-full bg-[#F8FAFC] border border-[#CBD5E1] rounded-md px-3 py-2 text-xs text-[#17365D] placeholder-[#94A3B8] focus:bg-white focus:border-[#0755B8] focus:outline-none transition-colors"
            />
          </div>

          <CameraPhotoCapture
            value={inspectorPhoto}
            onChange={(next) => {
              setInspectorPhoto(next);
              if (next?.latitude != null && next?.longitude != null) {
                setGpsCoords({
                  lat: next.latitude,
                  lon: next.longitude,
                  acc: next.gpsAccuracyMeters ?? 15,
                });
              }
            }}
            label="Site Inspection Photo Evidence (Camera or File Upload)"
          />

          <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-[#64748B]">
              {gpsCoords
                ? `Captured GPS: ${gpsCoords.lat.toFixed(5)}, ${gpsCoords.lon.toFixed(5)} (±${gpsCoords.acc}m)`
                : 'GPS metadata optional — capture device coordinates if on site.'}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCaptureGps}
                className="px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-md text-[11px] font-semibold text-[#0755B8] hover:bg-[#EFF5FD] transition-colors"
              >
                Capture Device GPS
              </button>
              <button
                type="button"
                onClick={handleRunAiAssistant}
                className="px-3 py-1.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-md text-[11px] font-semibold text-[#B45309] hover:bg-[#FEF3C7] transition-colors"
              >
                Run AI Inspection Assistant
              </button>
            </div>
          </div>

          {evidenceAssessment && (
            <div className="bg-[#F7F9F8] border border-[#D9E2E3] rounded-[8px] p-4 space-y-2 text-xs text-[#102A43]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">Before / After Evidence Comparison ({evidenceAssessment.overallStatus})</span>
                <span className="text-[#486581]">Reviewer: {evidenceAssessment.reviewerDecision}</span>
              </div>
              <div>{evidenceAssessment.visualChangeSummary}</div>
              <div>{evidenceAssessment.explanation}</div>
              {evidenceAssessment.matchedChecks.length > 0 && (
                <div className="text-[#0F6E6A]">Matched: {evidenceAssessment.matchedChecks.join(' | ')}</div>
              )}
              {evidenceAssessment.concernChecks.length > 0 && (
                <div className="text-[#B91C1C]">Concerns: {evidenceAssessment.concernChecks.join(' | ')}</div>
              )}
              {evidenceAssessment.missingMetadata.length > 0 && (
                <div className="text-[#B45309]">Missing/uncertain: {evidenceAssessment.missingMetadata.join(' | ')}</div>
              )}
            </div>
          )}

          {aiAssist && (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-md p-3 text-xs space-y-1.5 text-[#92400E]">
              <div className="font-bold">
                AI Inspection Assistant • Discrepancy: {aiAssist.discrepancySeverity}
              </div>
              <div>{aiAssist.inspectionSummary}</div>
              {aiAssist.missingEvidenceChecklist.length > 0 && (
                <div>Missing Checklist: {aiAssist.missingEvidenceChecklist.join(' • ')}</div>
              )}
              <div className="text-[10px]">{aiAssist.disclaimer}</div>
            </div>
          )}

          {submitError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-md p-3 text-xs text-[#991B1B]">
              {submitError}
            </div>
          )}

          {submittedNote && (
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-md p-3 text-xs text-[#166534] flex items-start gap-2">
              <CheckSquare className="h-4 w-4 text-[#15803D] mt-0.5 flex-shrink-0" />
              <span>{submittedNote}</span>
            </div>
          )}

          {activeSite.targetType === 'REQUEST' || activeSite.targetType === 'CITIZEN_REQUEST' ? (
            <div className="space-y-2">
              <div className="text-[11px] text-[#475569] bg-[#F8FAFC] border border-[#DCE3EC] rounded px-3 py-2">
                <strong>Workflow rule:</strong> Field Inspectors mark <strong>field work completed</strong> (requires site photo evidence &amp; completed department dependencies). Final administrative grievance closure requires <strong>District Reviewer approval</strong> and <strong>citizen confirmation</strong>.
              </div>
              {activeSite.status !== 'COMPLETED' &&
                complaintDetails?.status !== 'CLOSED' &&
                complaintDetails?.status !== 'REJECTED' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => void submitComplaintWithOutcome('FIELD_COMPLETED')}
                      className="w-full py-3 px-4 rounded-md bg-[#0F6E6A] hover:bg-[#0B5754] text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-sm"
                    >
                      <CheckSquare className="h-4 w-4" />
                      <span>Mark Field Work Completed (Send for Approval)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void submitComplaintWithOutcome('ESCALATE_TO_REVIEWER')}
                      className="w-full py-3 px-4 rounded-md bg-[#0755B8] hover:bg-[#064596] text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-sm"
                    >
                      <UploadCloud className="h-4 w-4" />
                      <span>Not Solved — Submit to District Reviewer</span>
                    </button>
                  </div>
                )}
            </div>
          ) : (
            <button
              type="submit"
              className="w-full py-3 rounded-md bg-[#0755B8] hover:bg-[#064596] text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-sm"
            >
              <UploadCloud className="h-4 w-4" />
              <span>Submit Field Inspection to District Reviewer</span>
            </button>
          )}
        </form>
      )}

      {/* Offline Sync Queue */}
      {drafts.length > 0 && (
        <div className="bg-white border border-[#DCE3EC] rounded-lg p-4 space-y-2 text-xs shadow-sm">
          <div className="font-bold text-[#17365D]">Offline Inspection Queue ({drafts.length})</div>
          {drafts.slice(0, 5).map((d) => (
            <div key={d.draftId} className="flex items-center justify-between bg-[#F8FAFC] p-2.5 rounded-md border border-[#DCE3EC]">
              <div>
                <div className="font-mono font-bold text-[#0755B8]">{d.workCode} • {d.stageObserved} ({d.physicalProgressPct}%)</div>
                <div className="text-[10px] text-[#64748B]">Status: {d.syncStatus} {d.errorMessage ? `• ${d.errorMessage}` : ''}</div>
              </div>
              {d.syncStatus !== 'SYNCED' && (
                <button
                  type="button"
                  onClick={() => handleSyncDraft(d)}
                  className="px-2.5 py-1 bg-[#0755B8] hover:bg-[#064596] text-white rounded font-semibold text-[11px]"
                >
                  Sync Now
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
