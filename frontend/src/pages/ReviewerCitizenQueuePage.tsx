import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Search, GitFork } from 'lucide-react';
import { apiClient } from '../api/client';
import { SlaTimeline } from '../components/SlaTimeline';
import {
  fetchReviewerRequests,
  submitReviewerRequestDecision,
  fetchReviewerObservations,
  fetchReviewerObservationAttachments,
  fetchReviewerObservationPhotoBlobUrl,
  submitReviewerObservationDecision,
  PublicRequestItem,
  ReviewerObservationItem,
  ObservationAttachmentDto,
} from '../api/citizen';
import {
  CoordinationSummary,
  executeDepartmentHandoff,
  fetchCoordinationSummary,
  registerDepartmentDependencies,
  updateDepartmentDependencyStatus,
} from '../api/coordination';
import {
  EvidenceAssessmentItem,
  fetchGovernmentPhotoBlobUrl,
  fetchRequestEvidenceAssessments,
  submitEvidenceReviewDecision,
} from '../api/evidence';
import { BUILTIN_ADMIN_LOCATIONS, getDistrictsForState, getStates } from '../data/adminLocations';
import {
  CitizenFollowupItem,
  createOfficerFollowup,
  fetchPendingAttentionFollowups,
  runFollowupMonitorCheck,
} from '../api/silentAndOffline';
import {
  EscalationTimelineDto,
  fetchHumanInterventionCases,
  fetchSimulatedClockDemo,
  runMissedDeadlineCheck,
} from '../api/escalations';

export const ReviewerCitizenQueuePage: React.FC = () => {
  const [tab, setTab] = useState<'requests' | 'observations'>('requests');
  const [requests, setRequests] = useState<PublicRequestItem[]>([]);
  const [observations, setObservations] = useState<ReviewerObservationItem[]>([]);
  const [obsPhotos, setObsPhotos] = useState<
    Record<string, Array<ObservationAttachmentDto & { previewUrl?: string }>>
  >({});
  const [obsActionNotes, setObsActionNotes] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [pendingFollowups, setPendingFollowups] = useState<CitizenFollowupItem[]>([]);
  const [followupBusy, setFollowupBusy] = useState(false);
  const [humanInterventionCases, setHumanInterventionCases] = useState<EscalationTimelineDto[]>([]);
  const [simClockDemo, setSimClockDemo] = useState<any | null>(null);
  const [escBusy, setEscBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [coordSummary, setCoordSummary] = useState<CoordinationSummary | null>(null);
  const [supportingPrereq, setSupportingPrereq] = useState('');
  const [handoffDept, setHandoffDept] = useState('ROADS_CIVIL');
  const [handoffReason, setHandoffReason] = useState('');
  const [supportingDept, setSupportingDept] = useState('WATER');
  const [evidenceRef, setEvidenceRef] = useState<string | null>(null);
  const [evidenceAssessments, setEvidenceAssessments] = useState<EvidenceAssessmentItem[]>([]);
  const [evidencePhotoUrls, setEvidencePhotoUrls] = useState<Record<string, string>>({});
  const coordPanelRef = useRef<HTMLElement | null>(null);
  const evidencePanelRef = useRef<HTMLElement | null>(null);

  const loadQueue = async () => {
    setLoading(true);
    setError(null);
    try {
      const [reqRes, obsRes] = await Promise.all([
        fetchReviewerRequests(),
        fetchReviewerObservations(),
      ]);
      setRequests(reqRes.content || []);
      const obsList = obsRes.content || [];
      setObservations(obsList);
      obsList.forEach(async (o) => {
        try {
          const atts = await fetchReviewerObservationAttachments(o.id);
          if (atts.length > 0) {
            const withUrls = await Promise.all(
              atts.map(async (att) => {
                try {
                  const isImg = /^(image\/|png|jpg|jpeg|webp|gif)/i.test(att.mimeType || '');
                  const previewUrl = isImg
                    ? await fetchReviewerObservationPhotoBlobUrl(o.id, att.id)
                    : undefined;
                  return { ...att, previewUrl };
                } catch {
                  return att;
                }
              })
            );
            setObsPhotos((prev) => ({ ...prev, [o.id]: withUrls }));
          }
        } catch {
          // ignore attachment fetch failure
        }
      });
      try {
        const fu = await fetchPendingAttentionFollowups();
        setPendingFollowups(fu);
      } catch {
        setPendingFollowups([]);
      }
      try {
        const hi = await fetchHumanInterventionCases();
        setHumanInterventionCases(hi);
      } catch {
        setHumanInterventionCases([]);
      }
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 403) {
        setError('Access denied: Your role or district does not permit viewing this queue.');
      } else if (status === 401) {
        setError('Session expired: Please sign in again via Officer sign in.');
      } else {
        setError(
          err?.response?.data?.message ||
            err?.message ||
            'Unable to load grievance queue. Check that the backend service is running.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
  }, []);

  const handleRequestAction = async (id: string, newStatus: string, moderationStatus: string) => {
    setFeedback(null);
    try {
      await submitReviewerRequestDecision(id, {
        newStatus,
        moderationStatus,
        reason: `Reviewer action: ${newStatus} (${moderationStatus})`,
      });
      setFeedback(`Updated complaint ${id} to ${newStatus}.`);
      loadQueue();
    } catch {
      setError('Failed to record decision.');
    }
  };

  const handleApproveResolutionForCitizen = async (referenceId: string) => {
    setError(null);
    setFeedback(null);
    try {
      await apiClient.post(`/citizen/requests/${referenceId}/reviewer-decision`, {
        decision: 'APPROVE_RESPONSE',
        governmentResponseText: 'Verified and approved by District Reviewer. Please confirm resolution in your Citizen Dashboard.',
        remarks: 'Approved via Officer Grievance Queue for citizen verification.',
      });
      setFeedback(`Approved resolution for ${referenceId}. It now appears in Citizen Portal → My Account → Pending Verification.`);
      loadQueue();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to approve resolution for citizen confirmation.');
    }
  };

  const handleObservationAction = async (
    obs: ReviewerObservationItem,
    status: string,
    moderationStatus: string
  ) => {
    setFeedback(null);
    setError(null);
    const note = (obsActionNotes[obs.id] || '').trim();
    if (status === 'ACTION_INITIATED' && note.length < 5) {
      setError('Please enter the inspection/field action taken (at least 5 characters) before initiating action.');
      return;
    }
    if (status === 'VERIFIED' && obs.status !== 'ACTION_INITIATED' && note.length < 5) {
      setError('Take action first (or enter verification/resolution action remarks) before verifying this observation.');
      return;
    }
    try {
      await submitReviewerObservationDecision(obs.id, {
        status,
        moderationStatus,
        reviewerNotePrivate: note || obs.reviewerNotePrivate || `Officer action recorded: ${status}`,
      });
      setFeedback(`Updated observation ${obs.referenceId} to ${status}.`);
      setObsActionNotes((prev) => ({ ...prev, [obs.id]: '' }));
      loadQueue();
    } catch {
      setError('Failed to record observation decision.');
    }
  };

  const handleOpenCoordination = async (referenceId: string) => {
    setError(null);
    try {
      const summary = await fetchCoordinationSummary(referenceId);
      setCoordSummary(summary);
      setTimeout(() => coordPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to load department coordination details.');
    }
  };

  const handleExecuteHandoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coordSummary) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await executeDepartmentHandoff(coordSummary.referenceId, {
        toDepartmentCode: handoffDept,
        reason: handoffReason,
      });
      if (res.loopDetected && res.status === 'LOOP_BLOCKED') {
        setError(res.message);
      } else {
        setFeedback(res.message);
      }
      setHandoffReason('');
      await handleOpenCoordination(coordSummary.referenceId);
      loadQueue();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Department hand-off failed.');
    }
  };

  const handleAddSupportingDept = async () => {
    if (!coordSummary) return;
    setError(null);
    setFeedback(null);
    try {
      const updated = await registerDepartmentDependencies(coordSummary.referenceId, {
        primaryDepartmentCode: coordSummary.primaryDepartmentCode || undefined,
        supportingDepartmentCodes: [supportingDept],
        reason: `Supporting coordination requested for ${supportingDept}`,
        prerequisiteDepartments: supportingPrereq ? { [supportingDept]: supportingPrereq } : undefined,
      });
      setCoordSummary(updated);
      setSupportingPrereq('');
      setFeedback(`Added supporting department ${supportingDept} to ${coordSummary.referenceId}.`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to add supporting department.');
    }
  };

  const handleUpdateDependencyStatus = async (departmentCode: string, status: string) => {
    if (!coordSummary) return;
    setError(null);
    setFeedback(null);
    try {
      const updated = await updateDepartmentDependencyStatus(coordSummary.referenceId, departmentCode, status);
      setCoordSummary(updated);
      setFeedback(`Updated ${departmentCode} task status to ${status}.`);
      loadQueue();
    } catch (err: any) {
      setError(err?.response?.data?.message || `Unable to update ${departmentCode} task to ${status}.`);
    }
  };

  const handleOpenEvidence = async (referenceId: string) => {
    setError(null);
    setEvidenceRef(referenceId);
    try {
      const list = await fetchRequestEvidenceAssessments(referenceId);
      setEvidenceAssessments(list);
      const urls: Record<string, string> = {};
      await Promise.all(
        list.flatMap((ev) => [ev.beforePhoto, ev.afterPhoto]).map(async (photo) => {
          if (photo?.id && !urls[photo.id]) {
            try {
              urls[photo.id] = await fetchGovernmentPhotoBlobUrl(referenceId, photo.id);
            } catch {
              // ignore preview failure
            }
          }
        })
      );
      setEvidencePhotoUrls(urls);
      setTimeout(() => evidencePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    } catch (err: any) {
      if (err?.response?.status === 403) {
        setError('Cross-district evidence access denied for your current reviewer jurisdiction. Switch to District Reviewer (Nanded) or Ministry Admin.');
      } else {
        setError(err?.response?.data?.message || 'Unable to load field evidence assessments.');
      }
    }
  };

  const handleEvidenceDecision = async (
    assessmentId: string,
    decision: 'APPROVED' | 'REJECTED' | 'ADDITIONAL_EVIDENCE_REQUESTED'
  ) => {
    setError(null);
    setFeedback(null);
    try {
      await submitEvidenceReviewDecision(assessmentId, decision, `Reviewer decision: ${decision}`);
      setFeedback(`Recorded evidence decision: ${decision}.`);
      if (evidenceRef) await handleOpenEvidence(evidenceRef);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to record evidence review decision.');
    }
  };

  const urgentRequests = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.status === 'HUMAN_REVIEW_REQUIRED' ||
          r.status === 'REOPENED' ||
          r.status === 'ESCALATED' ||
          r.status === 'UNDER_REVIEW'
      ),
    [requests]
  );

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      const matchesSearch =
        !q ||
        r.referenceId?.toLowerCase().includes(q) ||
        r.title?.toLowerCase().includes(q) ||
        r.district?.toLowerCase().includes(q) ||
        r.villageLocality?.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;
      const matchesState = stateFilter === 'ALL' || (r.state || '').toLowerCase() === stateFilter.toLowerCase();
      const matchesDistrict = districtFilter === 'ALL' || (r.district || '').toLowerCase() === districtFilter.toLowerCase();
      return matchesSearch && matchesStatus && matchesState && matchesDistrict;
    });
  }, [requests, search, statusFilter, stateFilter, districtFilter]);

  const duplicateMatchesById = useMemo(() => {
    const tokenize = (item: PublicRequestItem) => {
      const text = `${item.title || ''} ${item.description || ''} ${item.villageLocality || ''}`
        .toLowerCase()
        .replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ');
      return new Set(text.split(/\s+/).filter((w) => w.length >= 3));
    };
    const tokenMap = new Map<string, Set<string>>();
    requests.forEach((r) => tokenMap.set(r.id, tokenize(r)));

    const result: Record<string, string[]> = {};
    for (let i = 0; i < requests.length; i += 1) {
      const a = requests[i];
      const tokA = tokenMap.get(a.id) || new Set<string>();
      const matches: string[] = [];
      for (let j = 0; j < requests.length; j += 1) {
        if (i === j) continue;
        const b = requests[j];
        if ((a.district || '').toLowerCase() !== (b.district || '').toLowerCase()) continue;
        if ((a.category || '').toLowerCase() !== (b.category || '').toLowerCase()) continue;
        const normTitleA = (a.title || '').trim().toLowerCase();
        const normTitleB = (b.title || '').trim().toLowerCase();
        if (normTitleA && normTitleA === normTitleB) {
          matches.push(b.referenceId);
          continue;
        }
        const tokB = tokenMap.get(b.id) || new Set<string>();
        if (tokA.size === 0 || tokB.size === 0) continue;
        let overlap = 0;
        tokA.forEach((t) => {
          if (tokB.has(t)) overlap += 1;
        });
        const union = tokA.size + tokB.size - overlap;
        if (union > 0 && overlap / union >= 0.45) {
          matches.push(b.referenceId);
        }
      }
      if (matches.length > 0) {
        result[a.id] = matches;
      }
    }
    return result;
  }, [requests]);

  const stateOptions = useMemo(() => {
    const fromData = requests.map((r) => r.state).filter(Boolean) as string[];
    return Array.from(new Set([...getStates(BUILTIN_ADMIN_LOCATIONS), ...fromData])).sort();
  }, [requests]);

  const districtOptions = useMemo(() => {
    const fromData = requests
      .filter((r) => stateFilter === 'ALL' || (r.state || '').toLowerCase() === stateFilter.toLowerCase())
      .map((r) => r.district)
      .filter(Boolean) as string[];
    const fromMaster = stateFilter !== 'ALL' ? getDistrictsForState(BUILTIN_ADMIN_LOCATIONS, stateFilter) : [];
    return Array.from(new Set([...fromMaster, ...fromData])).sort();
  }, [requests, stateFilter]);

  return (
    <div className="space-y-8 text-[#102A43]">
      <div className="border-b border-[#D9E2E3] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#102A43]">Grievance queue</h1>
          <p className="text-base text-[#334E68] mt-1">
            Urgent and waiting complaints appear first, followed by the full searchable queue.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-4 py-2 rounded-[6px] text-sm font-medium ${
              tab === 'requests'
                ? 'bg-[#0F6E6A] text-white'
                : 'bg-white border border-[#D9E2E3] text-[#102A43]'
            }`}
          >
            Complaints ({requests.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('observations')}
            className={`px-4 py-2 rounded-[6px] text-sm font-medium ${
              tab === 'observations'
                ? 'bg-[#0F6E6A] text-white'
                : 'bg-white border border-[#D9E2E3] text-[#102A43]'
            }`}
          >
            Ground observations ({observations.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-white border border-[#B91C1C]/40 rounded-[10px] p-4 text-base text-[#B91C1C] flex items-center gap-2">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="bg-white border border-[#0F6E6A]/40 rounded-[10px] p-4 text-base text-[#0F6E6A] flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {tab === 'requests' ? (
        <div className="space-y-8">
          {/* Urgent & Human Review First */}
          <section className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D9E2E3] flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-[#102A43]">Urgent &amp; waiting for review</h2>
                <p className="text-sm text-[#486581]">Handle these items first</p>
              </div>
              <span className="px-2.5 py-1 rounded-[6px] bg-[#FEF3C7] text-[#B45309] text-sm font-medium">
                {urgentRequests.length} urgent
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-base text-[#486581]">Loading complaints...</div>
            ) : urgentRequests.length === 0 ? (
              <div className="p-6 text-base text-[#486581]">No urgent complaints waiting for review.</div>
            ) : (
              <div className="divide-y divide-[#D9E2E3]">
                {urgentRequests.slice(0, 6).map((r) => (
                  <div key={r.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-[#102A43]">{r.referenceId}</span>
                        <span className="px-2 py-0.5 rounded-[6px] bg-[#FEE2E2] text-[#B91C1C] text-xs font-medium">
                          {r.status}
                        </span>
                      </div>
                      <div className="text-base font-medium text-[#102A43]">{r.title}</div>
                      <div className="text-sm text-[#486581]">
                        {r.category} • {[r.villageLocality, r.district, r.state].filter(Boolean).join(', ')}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRequestAction(r.id, 'UNDER_VERIFICATION', 'APPROVED_PUBLIC')}
                        className="px-3.5 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-medium"
                      >
                        Approve &amp; verify
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApproveResolutionForCitizen(r.referenceId)}
                        className="px-3.5 py-2 rounded-[6px] bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium"
                      >
                        Approve resolution → Citizen
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestAction(r.id, 'CLARIFICATION_REQUIRED', 'CLARIFICATION_NEEDED')}
                        className="px-3.5 py-2 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-[#102A43] text-sm font-medium"
                      >
                        Ask citizen
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setError(null);
                          setFeedback(null);
                          try {
                            await createOfficerFollowup(
                              r.referenceId,
                              'Officer requested additional clarification/photo details from citizen.',
                              24,
                              72
                            );
                            setFeedback(`Follow-up request recorded for ${r.referenceId}.`);
                            await loadQueue();
                          } catch (err: any) {
                            setError(err?.response?.data?.message || 'Unable to create follow-up request.');
                          }
                        }}
                        className="px-3.5 py-2 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#B45309] text-sm font-medium"
                      >
                        Schedule follow-up
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Silent Citizens & Follow-Up Attention */}
          <section className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D9E2E3] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#102A43]">
                  Silent Citizens &amp; Follow-Up Attention ({pendingFollowups.length})
                </h2>
                <p className="text-sm text-[#486581]">
                  Silence never closes a grievance. Expired follow-ups remain open as CITIZEN_RESPONSE_PENDING.
                </p>
              </div>
              <button
                type="button"
                disabled={followupBusy}
                onClick={async () => {
                  setFollowupBusy(true);
                  setError(null);
                  try {
                    const res = await runFollowupMonitorCheck();
                    setFeedback(
                      `Follow-up monitor completed: ${res.remindersSent} reminder(s), ${res.markedSilentPending} marked CITIZEN_RESPONSE_PENDING, ${res.urgentEscalated} escalated.`
                    );
                    await loadQueue();
                  } catch (err: any) {
                    setError(err?.response?.data?.message || 'Unable to run follow-up monitor.');
                  } finally {
                    setFollowupBusy(false);
                  }
                }}
                className="px-3.5 py-2 rounded-[6px] bg-[#102A43] text-white text-sm font-medium disabled:opacity-50"
              >
                {followupBusy ? 'Checking...' : 'Run Reminder & Silence Check'}
              </button>
            </div>
            {pendingFollowups.length === 0 ? (
              <div className="p-5 text-sm text-[#486581]">
                No pending citizen follow-ups or silent urgent cases require attention right now.
              </div>
            ) : (
              <div className="divide-y divide-[#D9E2E3]">
                {pendingFollowups.slice(0, 8).map((f) => (
                  <div key={f.id} className="p-4 flex flex-col gap-1.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#102A43]">{f.referenceId}</span>
                        <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#B45309] text-xs font-medium">
                          {f.responseStatus}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#E8EEEF] text-[#102A43] text-xs">
                          Complaint: {f.complaintStatus}
                        </span>
                        {f.escalatedForAttention && (
                          <span className="px-2 py-0.5 rounded bg-[#FEE2E2] text-[#B91C1C] text-xs font-medium">
                            Human Attention Required
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-[#486581]">
                        Reminders sent: {f.reminderCount} • Deadline: {new Date(f.responseDeadlineAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-[#102A43]">{f.reason}</div>
                    {f.escalationReason && (
                      <div className="text-xs text-[#B91C1C]">Escalation reason: {f.escalationReason}</div>
                    )}
                    {f.citizenResponseText && (
                      <div className="text-xs text-[#15803D]">Latest citizen reply: {f.citizenResponseText}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Extension 07: Escalation Hierarchy & Human Intervention */}
          <section className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D9E2E3] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#102A43]">
                  Escalation Hierarchy &amp; Human Intervention ({humanInterventionCases.length})
                </h2>
                <p className="text-sm text-[#486581]">
                  Duty Officer → Supervisor → Senior Officer → HUMAN_INTERVENTION_REQUIRED. Preserves original grievance ID, age, and all deadlines.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={escBusy}
                  onClick={async () => {
                    setEscBusy(true);
                    setError(null);
                    try {
                      const res = await runMissedDeadlineCheck();
                      setFeedback(`Missed-deadline escalation check completed: ${res.escalatedCount} case(s) escalated.`);
                      await loadQueue();
                    } catch (err: any) {
                      setError(err?.response?.data?.message || 'Escalation check failed.');
                    } finally {
                      setEscBusy(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-[6px] bg-[#0F6E6A] text-white text-sm font-medium disabled:opacity-50"
                >
                  Run Missed-Deadline Check
                </button>
                <button
                  type="button"
                  disabled={escBusy}
                  onClick={async () => {
                    setEscBusy(true);
                    setError(null);
                    try {
                      const res = await fetchSimulatedClockDemo();
                      setSimClockDemo(res);
                    } catch (err: any) {
                      setError(err?.response?.data?.message || 'Unable to run simulated clock demo.');
                    } finally {
                      setEscBusy(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-[6px] border border-[#D9E2E3] bg-white text-[#102A43] text-sm font-medium"
                >
                  Run Simulated-Clock Demo
                </button>
              </div>
            </div>

            {simClockDemo && (
              <div className="p-4 bg-[#F7F9F8] border-b border-[#D9E2E3] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#102A43]">
                    SYNTHETIC_DEMO_DATA — Simulated Clock Escalation ({simClockDemo.grievanceId})
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#FEE2E2] text-[#B91C1C] font-semibold">
                    {simClockDemo.finalStatus}
                  </span>
                </div>
                <div className="divide-y divide-[#D9E2E3] bg-white border border-[#D9E2E3] rounded">
                  {(simClockDemo.timeline || []).map((st: any) => (
                    <div key={st.step} className="p-2.5 flex flex-wrap justify-between gap-2">
                      <div>
                        <strong>Step {st.step}:</strong> {st.event}
                        {st.previousLevel && ` (${st.previousLevel} → ${st.newLevel})`}
                        {st.newOwner && ` • Owner: ${st.newOwner}`}
                      </div>
                      <span className="font-mono text-[#486581]">{st.simulatedClock}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {humanInterventionCases.length === 0 ? (
              <div className="p-5 text-sm text-[#486581]">
                No grievances currently flagged for HUMAN_INTERVENTION_REQUIRED.
              </div>
            ) : (
              <div className="divide-y divide-[#D9E2E3]">
                {humanInterventionCases.map((c) => (
                  <div key={c.requestId} className="p-4 space-y-1.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#102A43]">{c.referenceId}</span>
                        <span className="px-2 py-0.5 rounded bg-[#FEE2E2] text-[#B91C1C] text-xs font-semibold">
                          {c.currentEscalationTier}
                        </span>
                        <span className="text-xs text-[#486581]">Owner: {c.currentOwnerRef || 'Unassigned'}</span>
                      </div>
                      <span className="text-xs text-[#486581]">
                        Created: {new Date(c.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {c.humanInterventionReason && (
                      <div className="text-xs text-[#B91C1C]">{c.humanInterventionReason}</div>
                    )}
                    {c.events.length > 0 && (
                      <div className="text-xs text-[#334E68] space-y-1 pt-1">
                        {c.events.map((ev) => (
                          <div key={ev.id} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded px-2.5 py-1.5 space-y-0.5">
                            <div>
                              • <strong>{ev.previousLevel} → {ev.newLevel}</strong> ({ev.triggerType}) • Notification: {ev.notificationStatus}
                              {ev.humanReviewStatus && ev.humanReviewStatus !== 'NOT_REQUIRED' && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#FEE2E2] text-[#B91C1C] font-semibold text-[10px]">
                                  {ev.humanReviewStatus}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#486581]">
                              Owner: {ev.previousOwner || 'Initial'} → {ev.newOwner}
                              {ev.previousDeadline && ` • Prev Deadline: ${new Date(ev.previousDeadline).toLocaleString()}`}
                              {ev.newDeadline && ` • New Deadline: ${new Date(ev.newDeadline).toLocaleString()}`}
                              {ev.triggeredAt && ` • At: ${new Date(ev.triggeredAt).toLocaleString()}`}
                            </div>
                            {ev.triggerReason && (
                              <div className="text-[11px] text-[#334E68]">{ev.triggerReason}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Full Table with Filters */}
          <section className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
            <div className="p-5 border-b border-[#D9E2E3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-[#102A43]">All complaints ({filteredRequests.length})</h2>
                {Object.keys(duplicateMatchesById).length > 0 && (
                  <span className="px-2.5 py-0.5 rounded bg-[#FEF3C7] text-[#B45309] text-xs font-semibold">
                    {Object.keys(duplicateMatchesById).length} Duplicate Complaint(s) Detected
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search className="h-4 w-4 text-[#486581] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search reference, title, area"
                    className="pl-9 pr-3 py-2 civic-input text-sm"
                  />
                </div>
                <select
                  value={stateFilter}
                  onChange={(e) => {
                    setStateFilter(e.target.value);
                    setDistrictFilter('ALL');
                  }}
                  className="civic-input px-3 py-2 text-sm"
                  aria-label="Filter by State"
                >
                  <option value="ALL">All states</option>
                  {stateOptions.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
                <select
                  value={districtFilter}
                  onChange={(e) => setDistrictFilter(e.target.value)}
                  className="civic-input px-3 py-2 text-sm"
                  aria-label="Filter by District"
                >
                  <option value="ALL">All districts</option>
                  {districtOptions.map((dist) => (
                    <option key={dist} value={dist}>{dist}</option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="civic-input px-3 py-2 text-sm"
                >
                  <option value="ALL">All statuses</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="HUMAN_REVIEW_REQUIRED">Human review required</option>
                  <option value="UNDER_VERIFICATION">Under verification</option>
                  <option value="UNDER_REVIEW">Under review</option>
                  <option value="AWAITING_CITIZEN_CONFIRMATION">Awaiting citizen confirmation</option>
                  <option value="REOPENED">Reopened</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="CLOSED">Closed</option>
                </select>
              </div>
            </div>

            {filteredRequests.length === 0 ? (
              <div className="p-6 text-base text-[#486581]">No complaints match your filter.</div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#D9E2E3] bg-[#F7F9F8] text-sm font-semibold text-[#334E68]">
                        <th className="py-3 px-4">Reference</th>
                        <th className="py-3 px-4">Complaint</th>
                        <th className="py-3 px-4">Location</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D9E2E3] text-base">
                      {filteredRequests.map((r) => (
                        <tr key={r.id} className="hover:bg-[#F7F9F8]">
                          <td className="py-3.5 px-4 font-mono text-sm font-medium">{r.referenceId}</td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-[#102A43]">{r.title}</div>
                            <div className="text-sm text-[#486581]">{r.category}</div>
                            {duplicateMatchesById[r.id] && (
                              <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] text-xs font-semibold">
                                Duplicate Complaint ({duplicateMatchesById[r.id].length} similar:{' '}
                                {duplicateMatchesById[r.id].slice(0, 2).join(', ')})
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-sm text-[#486581]">
                            {[r.villageLocality, r.district].filter(Boolean).join(', ')}
                          </td>
                          <td className="py-3.5 px-4 text-sm font-medium text-[#102A43] space-y-1">
                            <div>{r.status}</div>
                            <SlaTimeline
                              status={r.status}
                              createdAt={r.createdAt}
                              deadlineAt={r.responseDeadlineAt}
                              compact
                            />
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => handleRequestAction(r.id, 'UNDER_VERIFICATION', 'APPROVED_PUBLIC')}
                                className="px-3 py-1.5 rounded-[6px] bg-[#0F6E6A] text-white text-sm font-medium"
                              >
                                Approve
                              </button>
                              {r.status !== 'CLOSED' && r.status !== 'REJECTED' && (
                                <button
                                  type="button"
                                  onClick={() => void handleApproveResolutionForCitizen(r.referenceId)}
                                  className="px-3 py-1.5 rounded-[6px] bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium"
                                >
                                  Send Resolution → Citizen
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenCoordination(r.referenceId)}
                                className="px-3 py-1.5 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-[#102A43] text-sm font-medium inline-flex items-center gap-1"
                              >
                                <GitFork className="h-3.5 w-3.5" />
                                <span>Coordinate</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEvidence(r.referenceId)}
                                className="px-3 py-1.5 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-[#102A43] text-sm font-medium"
                              >
                                Evidence
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile list */}
                <div className="md:hidden divide-y divide-[#D9E2E3]">
                  {filteredRequests.map((r) => (
                    <div key={r.id} className="p-4 space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="font-mono font-semibold">{r.referenceId}</span>
                        <span className="text-[#486581]">{r.status}</span>
                      </div>
                      <div className="text-base font-medium text-[#102A43]">{r.title}</div>
                      <div className="text-sm text-[#486581]">
                        {[r.villageLocality, r.district].filter(Boolean).join(', ')}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {coordSummary && (
            <section ref={coordPanelRef} className="bg-white border border-[#159D98] rounded-[10px] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9E2E3] pb-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#102A43]">
                    Department coordination: {coordSummary.referenceId}
                  </h2>
                  <p className="text-sm text-[#486581]">
                    Primary: {coordSummary.primaryDepartmentCode || 'UNASSIGNED'} • Hops: {coordSummary.handoffCount}
                    {coordSummary.handoffLoopDetected && (
                      <span className="ml-2 font-semibold text-[#B91C1C]">
                        • Loop detected — ordinary transfers halted; escalated to Senior Escalation Authority (Ministry Admin / District Reviewer)
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCoordSummary(null)}
                  className="text-sm text-[#486581] hover:text-[#102A43]"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="text-sm font-semibold text-[#102A43]">Active department dependencies</div>
                  {coordSummary.dependencies.length === 0 ? (
                    <div className="text-sm text-[#486581]">No multi-department dependencies recorded yet.</div>
                  ) : (
                    <ul className="divide-y divide-[#D9E2E3] border border-[#D9E2E3] rounded-[6px] text-sm">
                      {coordSummary.dependencies.map((d) => (
                        <li key={d.id} className="p-2.5 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                              <strong>{d.departmentCode}</strong> ({d.dependencyRole}) — {d.dependencyReason}
                            </span>
                            <span
                              className={`text-xs font-semibold px-2 py-0.5 rounded-[4px] ${
                                d.status === 'COMPLETED'
                                  ? 'bg-[#DCFCE7] text-[#166534]'
                                  : d.status === 'BLOCKED'
                                  ? 'bg-[#FEE2E2] text-[#B91C1C]'
                                  : d.status === 'IN_PROGRESS'
                                  ? 'bg-[#E6F4F3] text-[#0F6E6A]'
                                  : 'bg-[#F0F4F8] text-[#334E68]'
                              }`}
                            >
                              {d.status}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#486581]">
                            <span>
                              Owner: <strong>{d.assignedAuthorityRef || `${d.departmentCode} - Duty Officer`}</strong>
                              {d.deadlineAt && ` • Due: ${new Date(d.deadlineAt).toLocaleDateString()}`}
                              {d.prerequisiteDepartmentCode && (
                                <span className={d.status === 'BLOCKED' ? ' ml-1.5 font-semibold text-[#B91C1C]' : ' ml-1.5'}>
                                  • Prerequisite: {d.prerequisiteDepartmentCode}
                                </span>
                              )}
                            </span>
                            {d.status !== 'COMPLETED' && (
                              <div className="flex gap-1.5">
                                {d.status !== 'IN_PROGRESS' && (
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateDependencyStatus(d.departmentCode, 'IN_PROGRESS')}
                                    className="px-2 py-0.5 rounded border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-[#102A43]"
                                  >
                                    Start
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleUpdateDependencyStatus(d.departmentCode, 'COMPLETED')}
                                  className="px-2 py-0.5 rounded bg-[#0F6E6A] hover:bg-[#0B5754] text-white"
                                >
                                  Complete
                                </button>
                              </div>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <select
                      value={supportingDept}
                      onChange={(e) => setSupportingDept(e.target.value)}
                      className="civic-input px-3 py-1.5 text-sm"
                    >
                      <option value="WATER">WATER</option>
                      <option value="ROADS_CIVIL">ROADS_CIVIL</option>
                      <option value="HEALTH">HEALTH</option>
                      <option value="EDUCATION">EDUCATION</option>
                      <option value="ELECTRICAL">ELECTRICAL</option>
                      <option value="D001">D001 (Public Works)</option>
                      <option value="D002">D002 (Water Supply)</option>
                    </select>
                    <select
                      value={supportingPrereq}
                      onChange={(e) => setSupportingPrereq(e.target.value)}
                      className="civic-input px-3 py-1.5 text-sm"
                    >
                      <option value="">No prerequisite (parallel)</option>
                      <option value="WATER">Wait for WATER</option>
                      <option value="ROADS_CIVIL">Wait for ROADS_CIVIL</option>
                      <option value="ELECTRICAL">Wait for ELECTRICAL</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleAddSupportingDept}
                      className="px-3 py-1.5 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-sm font-medium text-[#102A43]"
                    >
                      Add supporting dept
                    </button>
                  </div>
                </div>

                <form onSubmit={handleExecuteHandoff} className="space-y-2">
                  <div className="text-sm font-semibold text-[#102A43]">Transfer / hand-off to department</div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={handoffDept}
                      onChange={(e) => setHandoffDept(e.target.value)}
                      className="civic-input px-3 py-1.5 text-sm"
                    >
                      <option value="ROADS_CIVIL">ROADS_CIVIL</option>
                      <option value="WATER">WATER</option>
                      <option value="HEALTH">HEALTH</option>
                      <option value="EDUCATION">EDUCATION</option>
                      <option value="ELECTRICAL">ELECTRICAL</option>
                      <option value="D001">D001</option>
                      <option value="D002">D002</option>
                    </select>
                    <input
                      required
                      value={handoffReason}
                      onChange={(e) => setHandoffReason(e.target.value)}
                      placeholder="Reason for transfer"
                      className="flex-1 civic-input px-3 py-1.5 text-sm"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 rounded-[6px] bg-[#0F6E6A] text-white text-sm font-medium"
                    >
                      Transfer
                    </button>
                  </div>
                  {coordSummary.handoffs.length > 0 && (
                    <ul className="divide-y divide-[#D9E2E3] border border-[#D9E2E3] rounded-[6px] text-xs mt-2">
                      {coordSummary.handoffs.map((h) => (
                        <li key={h.id} className="p-2 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span>
                              #{h.hopNumber}: <strong>{h.fromDepartmentCode}</strong> → <strong>{h.toDepartmentCode}</strong> ({h.reason})
                            </span>
                            <span className={h.loopDetected ? 'font-semibold text-[#B91C1C]' : 'text-[#486581]'}>
                              {h.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#627D98]">
                            Initiated by {h.initiatedBy} ({h.initiatedRole}) • {new Date(h.createdAt).toLocaleString()}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </form>
              </div>
            </section>
          )}

          {evidenceRef && (
            <section ref={evidencePanelRef} className="bg-white border border-[#159D98] rounded-[10px] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#D9E2E3] pb-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#102A43]">Field evidence &amp; anti-spoofing review: {evidenceRef}</h2>
                  <p className="text-sm text-[#486581]">
                    Automated before/after comparisons require authorized human reviewer confirmation.
                  </p>
                </div>
                <button type="button" onClick={() => setEvidenceRef(null)} className="text-sm text-[#486581] hover:text-[#102A43]">
                  Close
                </button>
              </div>
              {evidenceAssessments.length === 0 ? (
                <div className="text-sm text-[#486581]">No before/after evidence assessments recorded yet for {evidenceRef}.</div>
              ) : (
                <div className="space-y-3">
                  {evidenceAssessments.map((ev) => (
                    <div key={ev.id} className="border border-[#D9E2E3] rounded-[8px] p-4 space-y-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#102A43]">
                          Status: {ev.overallStatus} • Decision: {ev.reviewerDecision}
                        </span>
                        <span className="text-xs text-[#486581]">{new Date(ev.createdAt).toLocaleString()}</span>
                      </div>
                      <div className="text-[#334E68]">{ev.visualChangeSummary}</div>
                      {(ev.beforePhoto || ev.afterPhoto) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-1">
                          {ev.beforePhoto && (
                            <div className="border border-[#D9E2E3] rounded-[6px] p-2 bg-[#FAF8F5] space-y-1">
                              <div className="text-xs font-semibold text-[#102A43]">BEFORE: {ev.beforePhoto.fileName}</div>
                              {evidencePhotoUrls[ev.beforePhoto.id] && (
                                <img
                                  src={evidencePhotoUrls[ev.beforePhoto.id]}
                                  alt={`Before evidence ${ev.beforePhoto.fileName}`}
                                  className="h-32 w-full object-cover rounded border border-[#D9E2E3]"
                                />
                              )}
                              <div className="text-[11px] text-[#486581]">
                                GPS: {ev.beforePhoto.gpsAvailable ? `${ev.beforePhoto.latitude?.toFixed(4)}, ${ev.beforePhoto.longitude?.toFixed(4)} (supplied)` : 'Unavailable'}
                                {ev.beforePhoto.capturedAt ? ` • ${new Date(ev.beforePhoto.capturedAt).toLocaleString()}` : ' • Time unavailable'}
                              </div>
                            </div>
                          )}
                          {ev.afterPhoto && (
                            <div className="border border-[#D9E2E3] rounded-[6px] p-2 bg-[#FAF8F5] space-y-1">
                              <div className="text-xs font-semibold text-[#102A43]">AFTER: {ev.afterPhoto.fileName}</div>
                              {evidencePhotoUrls[ev.afterPhoto.id] && (
                                <img
                                  src={evidencePhotoUrls[ev.afterPhoto.id]}
                                  alt={`After evidence ${ev.afterPhoto.fileName}`}
                                  className="h-32 w-full object-cover rounded border border-[#D9E2E3]"
                                />
                              )}
                              <div className="text-[11px] text-[#486581]">
                                GPS: {ev.afterPhoto.gpsAvailable ? `${ev.afterPhoto.latitude?.toFixed(4)}, ${ev.afterPhoto.longitude?.toFixed(4)} (supplied)` : 'Unavailable'}
                                {ev.afterPhoto.capturedAt ? ` • ${new Date(ev.afterPhoto.capturedAt).toLocaleString()}` : ' • Time unavailable'}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      <div className="text-xs text-[#486581]">
                        Duplicate: {ev.duplicateReuseStatus} • Cropped: {ev.croppedCopyStatus} • Location: {ev.locationConsistencyStatus} • Timestamp: {ev.timestampConsistencyStatus} • Quality: {ev.imageQualityStatus}
                      </div>
                      <div className="text-[#102A43]">{ev.explanation}</div>
                      {ev.matchedChecks.length > 0 && (
                        <div className="text-xs text-[#0F6E6A]">Matched: {ev.matchedChecks.join(' | ')}</div>
                      )}
                      {ev.concernChecks.length > 0 && (
                        <div className="text-xs text-[#B91C1C]">Concerns: {ev.concernChecks.join(' | ')}</div>
                      )}
                      {ev.missingMetadata.length > 0 && (
                        <div className="text-xs text-[#B45309]">Missing/uncertain metadata (not fraud): {ev.missingMetadata.join(' | ')}</div>
                      )}
                      {ev.reviewerActor && (
                        <div className="text-[11px] text-[#334E68] bg-[#F7F9F8] border border-[#D9E2E3] rounded px-2.5 py-1">
                          Reviewed by <strong>{ev.reviewerActor}</strong>
                          {ev.reviewedAt ? ` on ${new Date(ev.reviewedAt).toLocaleString()}` : ''}
                          {ev.reviewerNotes ? ` — ${ev.reviewerNotes}` : ''}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => handleEvidenceDecision(ev.id, 'APPROVED')}
                          className="px-3 py-1.5 rounded-[6px] bg-[#0F6E6A] text-white text-xs font-medium"
                        >
                          Approve evidence
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEvidenceDecision(ev.id, 'ADDITIONAL_EVIDENCE_REQUESTED')}
                          className="px-3 py-1.5 rounded-[6px] border border-[#D9E2E3] bg-white text-[#102A43] text-xs font-medium"
                        >
                          Request additional photo
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEvidenceDecision(ev.id, 'REJECTED')}
                          className="px-3 py-1.5 rounded-[6px] border border-[#B91C1C]/40 text-[#B91C1C] text-xs font-medium"
                        >
                          Reject evidence
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        <section className="bg-white border border-[#D9E2E3] rounded-[10px] divide-y divide-[#D9E2E3]">
          {observations.length === 0 ? (
            <div className="p-6 text-base text-[#486581]">No ground observations waiting for review.</div>
          ) : (
            observations.map((obs) => {
              const attachments = obsPhotos[obs.id] || [];
              const actionTaken = obs.status === 'ACTION_INITIATED' || obs.status === 'VERIFIED';
              return (
                <div key={obs.id} className="p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-[#102A43]">{obs.referenceId}</span>
                        <span className="px-2 py-0.5 rounded bg-[#E8EEEF] text-[#102A43] text-xs font-medium">
                          {obs.observationCategory}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-semibold ${
                            obs.status === 'VERIFIED'
                              ? 'bg-[#E8EFEA] text-[#264839]'
                              : obs.status === 'ACTION_INITIATED'
                              ? 'bg-[#EFF5FD] text-[#0755B8]'
                              : 'bg-[#FEF3C7] text-[#B45309]'
                          }`}
                        >
                          {obs.status}
                        </span>
                      </div>
                      <div className="text-base text-[#102A43]">{obs.description}</div>
                      {obs.reviewerNotePrivate && (
                        <div className="text-xs text-[#0F6E6A] bg-[#F0FDF4] border border-[#BBF7D0] rounded px-2.5 py-1.5">
                          <strong>Officer Action Log:</strong> {obs.reviewerNotePrivate}
                        </div>
                      )}
                    </div>

                    {/* Uploaded Citizen Photo Preview */}
                    {attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 shrink-0">
                        {attachments.map((att) => (
                          <div
                            key={att.id}
                            className="border border-[#D9E2E3] rounded-lg p-1.5 bg-[#FAF8F5] text-center"
                          >
                            {att.previewUrl ? (
                              <a href={att.previewUrl} target="_blank" rel="noreferrer" title="Open full photo">
                                <img
                                  src={att.previewUrl}
                                  alt={att.originalFilename}
                                  className="h-24 w-32 object-cover rounded border border-[#D9E2E3]"
                                />
                              </a>
                            ) : (
                              <div className="text-xs text-[#486581] px-2 py-3">{att.originalFilename}</div>
                            )}
                            <div className="text-[10px] text-[#486581] mt-1 max-w-[128px] truncate">
                              {att.originalFilename}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Step 1: Take Action / Assign Inspection -> Step 2: Verify After Action */}
                  {obs.status !== 'VERIFIED' && obs.status !== 'REJECTED' && (
                    <div className="bg-[#F7F9F8] border border-[#D9E2E3] rounded-lg p-3 space-y-2">
                      <div className="text-xs font-semibold text-[#102A43]">
                        Officer Action &amp; Verification Workflow
                      </div>
                      <div className="flex flex-col md:flex-row gap-2">
                        <input
                          type="text"
                          value={obsActionNotes[obs.id] || ''}
                          onChange={(e) =>
                            setObsActionNotes((prev) => ({ ...prev, [obs.id]: e.target.value }))
                          }
                          placeholder="Describe action taken (e.g., Field engineer dispatched / board installed / progress checked)..."
                          className="flex-1 civic-input px-3 py-1.5 text-xs bg-white"
                        />
                        <div className="flex flex-wrap gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleObservationAction(obs, 'ACTION_INITIATED', 'PENDING_MODERATION')
                            }
                            className="px-3 py-1.5 rounded-[6px] bg-[#0755B8] text-white text-xs font-semibold"
                          >
                            1. Take Action / Dispatch Field Check
                          </button>
                          <button
                            type="button"
                            onClick={() => handleObservationAction(obs, 'VERIFIED', 'APPROVED_PUBLIC')}
                            disabled={!actionTaken && (obsActionNotes[obs.id] || '').trim().length < 5}
                            title={
                              actionTaken
                                ? 'Mark verified after action'
                                : 'Take action first or enter action remarks to verify'
                            }
                            className="px-3 py-1.5 rounded-[6px] bg-[#0F6E6A] text-white text-xs font-semibold disabled:opacity-45"
                          >
                            2. Verify (After Action)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleObservationAction(obs, 'REJECTED', 'REJECTED')}
                            className="px-3 py-1.5 rounded-[6px] border border-[#D9E2E3] bg-white text-[#874532] text-xs font-medium"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}
    </div>
  );
};
