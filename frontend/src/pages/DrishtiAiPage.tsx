import React, { useEffect, useMemo, useState } from 'react';
import { fetchReviewerRequests, PublicRequestItem } from '../api/citizen';
import {
  compareRequestEvidence,
  EvidenceAssessmentItem,
  fetchGovernmentPhotoBlobUrl,
  fetchRequestEvidenceAssessments,
  fetchRequestPhotos,
  RequestPhotoMetaItem,
  submitEvidenceReviewDecision,
} from '../api/evidence';
import { fetchProjectEvidence, fetchProjects } from '../api/projects';
import { PhotoEvidenceDto, ProjectSummaryDto } from '../types/project';
import { CameraPhotoCapture, CapturedPhotoPayload } from '../components/CameraPhotoCapture';

interface DrishtiAiPageProps {
  onSelectProject?: (id: string) => void;
}

export const DrishtiAiPage: React.FC<DrishtiAiPageProps> = ({ onSelectProject }) => {
  const [mode, setMode] = useState<'COMPLAINTS' | 'WORKS'>('COMPLAINTS');

  // Citizen Complaint Evidence state
  const [requests, setRequests] = useState<PublicRequestItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRef, setSelectedRef] = useState<string>('');
  const [photos, setPhotos] = useState<RequestPhotoMetaItem[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [assessments, setAssessments] = useState<EvidenceAssessmentItem[]>([]);
  const [loadingComplaints, setLoadingComplaints] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Public Works Site Photos state (preserved)
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [projectPhotos, setProjectPhotos] = useState<PhotoEvidenceDto[]>([]);
  const [capturedPhoto, setCapturedPhoto] = useState<CapturedPhotoPayload | null>(null);
  const [loadingWorks, setLoadingWorks] = useState(false);
  const [worksError, setWorksError] = useState<string | null>(null);

  // Load citizen complaints on mount
  useEffect(() => {
    let active = true;
    setLoadingComplaints(true);
    setError(null);
    fetchReviewerRequests()
      .then((res) => {
        if (!active) return;
        const list = res.content || [];
        setRequests(list);
        if (list.length > 0) {
          setSelectedRef((prev) => prev || list[0].referenceId);
        }
      })
      .catch((err: any) => {
        if (active) setError(err?.response?.data?.message || 'Unable to load citizen complaint records.');
      })
      .finally(() => {
        if (active) setLoadingComplaints(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load photos & assessments when selected complaint changes
  const loadComplaintEvidence = async (referenceId: string) => {
    if (!referenceId) return;
    setLoadingDetails(true);
    setError(null);
    try {
      const [photoList, assessmentList] = await Promise.all([
        fetchRequestPhotos(referenceId),
        fetchRequestEvidenceAssessments(referenceId),
      ]);
      setPhotos(photoList || []);
      setAssessments(assessmentList || []);

      // Fetch authenticated image blobs cleanly
      const entries = await Promise.all(
        (photoList || []).map(async (p) => {
          try {
            const url = await fetchGovernmentPhotoBlobUrl(referenceId, p.id);
            return [p.id, url] as const;
          } catch {
            return [p.id, ''] as const;
          }
        })
      );
      setPhotoUrls((prev) => {
        Object.values(prev).forEach((u) => {
          if (u) URL.revokeObjectURL(u);
        });
        return Object.fromEntries(entries.filter(([, u]) => Boolean(u)));
      });
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to load evidence for the selected complaint.');
    } finally {
      setLoadingDetails(false);
    }
  };

  useEffect(() => {
    if (mode === 'COMPLAINTS' && selectedRef) {
      loadComplaintEvidence(selectedRef);
    }
    return () => {
      setPhotoUrls((prev) => {
        Object.values(prev).forEach((u) => {
          if (u) URL.revokeObjectURL(u);
        });
        return {};
      });
    };
  }, [mode, selectedRef]);

  // Load public works when switching to WORKS tab
  useEffect(() => {
    if (mode !== 'WORKS' || projects.length > 0) return;
    let active = true;
    setLoadingWorks(true);
    setWorksError(null);
    fetchProjects({ size: 25 })
      .then((res) => {
        if (!active) return;
        const list = res.content || [];
        setProjects(list);
        if (list.length > 0) setSelectedProjectId((prev) => prev || list[0].id);
      })
      .catch(() => {
        if (active) setWorksError('Unable to load public works right now.');
      })
      .finally(() => {
        if (active) setLoadingWorks(false);
      });
    return () => {
      active = false;
    };
  }, [mode, projects.length]);

  useEffect(() => {
    if (mode !== 'WORKS' || !selectedProjectId) return;
    let active = true;
    fetchProjectEvidence(selectedProjectId)
      .then((res) => {
        if (active) setProjectPhotos(res.photos || []);
      })
      .catch(() => {
        if (active) setProjectPhotos([]);
      });
    return () => {
      active = false;
    };
  }, [mode, selectedProjectId]);

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter(
      (r) =>
        r.referenceId.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        r.villageLocality.toLowerCase().includes(q)
    );
  }, [requests, searchTerm]);

  const selectedRequest = useMemo(
    () => requests.find((r) => r.referenceId === selectedRef) || null,
    [requests, selectedRef]
  );

  const beforePhotos = useMemo(
    () => photos.filter((p) => (p.evidencePhase || 'BEFORE').toUpperCase() !== 'AFTER'),
    [photos]
  );
  const afterPhotos = useMemo(
    () => photos.filter((p) => (p.evidencePhase || '').toUpperCase() === 'AFTER'),
    [photos]
  );
  const latestAssessment = assessments[0] || null;

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const handleRunVisualAnalysis = async () => {
    if (!selectedRef) return;
    setAnalyzing(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await compareRequestEvidence(selectedRef);
      setAssessments((prev) => [result, ...prev.filter((a) => a.id !== result.id)]);
      setFeedback(`Drishti AI evidence analysis completed (${result.overallStatus}). Human verification remains required.`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Drishti AI evidence comparison failed or is temporarily unavailable.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleOfficerDecision = async (
    assessmentId: string,
    decision: 'APPROVED' | 'REJECTED' | 'ADDITIONAL_EVIDENCE_REQUESTED'
  ) => {
    setDecidingId(assessmentId);
    setError(null);
    setFeedback(null);
    try {
      const updated = await submitEvidenceReviewDecision(
        assessmentId,
        decision,
        reviewNotes.trim() || `Officer decision recorded from Drishti AI: ${decision}`
      );
      setAssessments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setFeedback(`Officer verification recorded: ${decision}.`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to record officer verification decision (requires District Reviewer or Admin role).');
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <div className="space-y-6 text-[#102A43]">
      <div className="border-b border-[#D9E2E3] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#102A43]">
            Drishti AI — Visual Evidence Intelligence
          </h1>
          <p className="text-base text-[#334E68] mt-1">
            Before/after photograph verification, EXIF &amp; GPS integrity, and perceptual anti-spoofing. AI never auto-rejects or auto-resolves complaints.
          </p>
        </div>
        <div className="inline-flex rounded-[8px] border border-[#D9E2E3] bg-white p-1">
          <button
            type="button"
            onClick={() => setMode('COMPLAINTS')}
            className={`px-3.5 py-1.5 rounded-[6px] text-sm font-semibold transition-colors ${
              mode === 'COMPLAINTS' ? 'bg-[#0F6E6A] text-white' : 'text-[#334E68] hover:bg-[#F4F7F7]'
            }`}
          >
            Citizen Complaint Evidence
          </button>
          <button
            type="button"
            onClick={() => setMode('WORKS')}
            className={`px-3.5 py-1.5 rounded-[6px] text-sm font-semibold transition-colors ${
              mode === 'WORKS' ? 'bg-[#0F6E6A] text-white' : 'text-[#334E68] hover:bg-[#F4F7F7]'
            }`}
          >
            Public Works Site Photos
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-white border border-[#B91C1C]/40 rounded-[10px] p-4 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}
      {feedback && (
        <div className="bg-[#ECFDF5] border border-[#15803D]/30 rounded-[10px] p-4 text-sm text-[#166534]">
          {feedback}
        </div>
      )}

      {mode === 'COMPLAINTS' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Citizen Complaint List */}
          <aside className="lg:col-span-4 bg-white border border-[#D9E2E3] rounded-[10px] p-4 space-y-3">
            <div>
              <h2 className="text-base font-semibold text-[#102A43]">Citizen Complaints ({filteredRequests.length})</h2>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search ID, category, locality..."
                className="mt-2 w-full civic-input px-3 py-2 text-sm"
              />
            </div>
            {loadingComplaints ? (
              <p className="text-sm text-[#486581] py-4">Loading complaints...</p>
            ) : filteredRequests.length === 0 ? (
              <p className="text-sm text-[#486581] py-4">No citizen complaints match your search.</p>
            ) : (
              <div className="max-h-[540px] overflow-y-auto divide-y divide-[#D9E2E3]">
                {filteredRequests.slice(0, 40).map((r) => (
                  <button
                    key={r.referenceId}
                    type="button"
                    onClick={() => {
                      setSelectedRef(r.referenceId);
                      setFeedback(null);
                    }}
                    className={`w-full text-left py-3 px-2.5 rounded-[6px] transition-colors ${
                      selectedRef === r.referenceId ? 'bg-[#E6F4F3]' : 'hover:bg-[#F8FAFA]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-[#0F6E6A]">{r.referenceId}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-[#F0F4F5] text-[#334E68] font-medium">
                        {r.status}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#102A43] mt-1 line-clamp-1">{r.title}</div>
                    <div className="text-xs text-[#486581] mt-0.5">
                      {r.category} · {r.villageLocality}, {r.district}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </aside>

          {/* Right: Evidence & Analysis Workspace */}
          <div className="lg:col-span-8 space-y-6">
            {!selectedRequest ? (
              <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-8 text-center text-[#486581]">
                Select a citizen complaint from the left to inspect uploaded photographs and Drishti AI evidence analysis.
              </div>
            ) : (
              <>
                {/* Complaint Header & Action */}
                <section className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold px-2 py-0.5 rounded bg-[#E6F4F3] text-[#0F6E6A]">
                        {selectedRequest.referenceId}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#F0F4F5] text-[#334E68] font-semibold">
                        {selectedRequest.category}
                      </span>
                      <span className="text-[#486581]">
                        {selectedRequest.villageLocality}, {selectedRequest.district}, {selectedRequest.state}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold text-[#102A43]">{selectedRequest.title}</h2>
                    <p className="text-sm text-[#334E68]">{selectedRequest.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunVisualAnalysis}
                    disabled={analyzing || loadingDetails || photos.length === 0}
                    className="px-4 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] disabled:opacity-50 text-white text-sm font-semibold"
                  >
                    {analyzing ? 'Running Drishti AI...' : 'Run Drishti AI Visual Analysis'}
                  </button>
                </section>

                {/* Before vs After Photo Comparison */}
                <section className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#D9E2E3] pb-3">
                    <h3 className="text-base font-semibold text-[#102A43]">
                      Before &amp; After Photographic Evidence ({photos.length} uploaded)
                    </h3>
                    {loadingDetails && <span className="text-xs text-[#486581]">Loading images...</span>}
                  </div>

                  {photos.length === 0 ? (
                    <div className="py-8 text-center text-sm text-[#486581]">
                      No photographs have been uploaded for complaint {selectedRequest.referenceId} yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* BEFORE (Citizen Uploaded) */}
                      <div className="border border-[#D9E2E3] rounded-[8px] p-3 space-y-2 bg-[#FAFBFB]">
                        <div className="text-xs font-semibold uppercase tracking-wide text-[#0F6E6A]">
                          Before — Citizen Complaint Photo ({beforePhotos.length})
                        </div>
                        {beforePhotos.length === 0 ? (
                          <div className="h-44 flex items-center justify-center text-xs text-[#486581] border border-dashed border-[#D9E2E3] rounded">
                            No citizen baseline photo uploaded
                          </div>
                        ) : (
                          beforePhotos.map((p) => (
                            <div key={p.id} className="space-y-1.5">
                              {photoUrls[p.id] ? (
                                <img
                                  src={photoUrls[p.id]}
                                  alt={p.fileName}
                                  className="w-full h-48 object-cover rounded border border-[#D9E2E3]"
                                />
                              ) : (
                                <div className="h-48 flex items-center justify-center text-xs text-[#486581] bg-[#F0F4F5] rounded">
                                  Image preview unavailable
                                </div>
                              )}
                              <div className="text-xs text-[#334E68] font-medium truncate">{p.fileName}</div>
                              <div className="text-[11px] text-[#486581]">
                                {p.gpsAvailable && p.latitude != null && p.longitude != null
                                  ? `GPS: ${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`
                                  : p.gpsNotice || 'GPS metadata unavailable'}
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      {/* AFTER (Officer Resolution) */}
                      <div className="border border-[#D9E2E3] rounded-[8px] p-3 space-y-2 bg-[#FAFBFB]">
                        <div className="text-xs font-semibold uppercase tracking-wide text-[#1D4ED8]">
                          After — Officer Resolution Photo ({afterPhotos.length})
                        </div>
                        {afterPhotos.length === 0 ? (
                          <div className="h-44 flex items-center justify-center text-xs text-[#486581] border border-dashed border-[#D9E2E3] rounded">
                            Pending officer after-repair resolution photo
                          </div>
                        ) : (
                          afterPhotos.map((p) => (
                            <div key={p.id} className="space-y-1.5">
                              {photoUrls[p.id] ? (
                                <img
                                  src={photoUrls[p.id]}
                                  alt={p.fileName}
                                  className="w-full h-48 object-cover rounded border border-[#D9E2E3]"
                                />
                              ) : (
                                <div className="h-48 flex items-center justify-center text-xs text-[#486581] bg-[#F0F4F5] rounded">
                                  Image preview unavailable
                                </div>
                              )}
                              <div className="text-xs text-[#334E68] font-medium truncate">{p.fileName}</div>
                              <div className="text-[11px] text-[#486581]">
                                {p.gpsAvailable && p.latitude != null && p.longitude != null
                                  ? `GPS: ${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`
                                  : p.gpsNotice || 'GPS metadata unavailable'}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </section>

                {/* Drishti AI Assessment & Officer Verification */}
                <section className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D9E2E3] pb-3">
                    <h3 className="text-base font-semibold text-[#102A43]">Drishti AI Evidence Assessment</h3>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded bg-[#F0F4F5] text-[#102A43]">
                      Status: {latestAssessment ? latestAssessment.overallStatus : photos.length > 0 ? 'PENDING_ANALYSIS' : 'NO_EVIDENCE'}
                    </span>
                  </div>

                  {!latestAssessment ? (
                    <p className="text-sm text-[#486581]">
                      No saved Drishti AI assessment yet for {selectedRequest.referenceId}. Click{' '}
                      <strong>Run Drishti AI Visual Analysis</strong> above when photographs are present.
                    </p>
                  ) : (
                    <div className="space-y-4 text-sm">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div className="border border-[#D9E2E3] rounded p-2.5">
                          <div className="text-[11px] text-[#486581]">Visual Comparison</div>
                          <div className="font-semibold text-[#102A43]">{latestAssessment.visualComparisonStatus}</div>
                        </div>
                        <div className="border border-[#D9E2E3] rounded p-2.5">
                          <div className="text-[11px] text-[#486581]">Reuse / Spoofing Check</div>
                          <div className="font-semibold text-[#102A43]">{latestAssessment.duplicateReuseStatus}</div>
                        </div>
                        <div className="border border-[#D9E2E3] rounded p-2.5">
                          <div className="text-[11px] text-[#486581]">Location Consistency</div>
                          <div className="font-semibold text-[#102A43]">{latestAssessment.locationConsistencyStatus}</div>
                        </div>
                        <div className="border border-[#D9E2E3] rounded p-2.5">
                          <div className="text-[11px] text-[#486581]">Timestamp Consistency</div>
                          <div className="font-semibold text-[#102A43]">{latestAssessment.timestampConsistencyStatus}</div>
                        </div>
                        <div className="border border-[#D9E2E3] rounded p-2.5">
                          <div className="text-[11px] text-[#486581]">Image Quality</div>
                          <div className="font-semibold text-[#102A43]">{latestAssessment.imageQualityStatus}</div>
                        </div>
                        <div className="border border-[#D9E2E3] rounded p-2.5">
                          <div className="text-[11px] text-[#486581]">Officer Review</div>
                          <div className="font-semibold text-[#0F6E6A]">{latestAssessment.reviewerDecision}</div>
                        </div>
                      </div>

                      <div className="bg-[#F8FAFA] border border-[#D9E2E3] rounded-[8px] p-3 space-y-1">
                        <div className="font-semibold text-[#102A43]">Evidence Summary</div>
                        <p className="text-[#334E68]">{latestAssessment.visualChangeSummary || latestAssessment.explanation}</p>
                        {latestAssessment.explanation && latestAssessment.visualChangeSummary && (
                          <p className="text-xs text-[#486581] pt-1">{latestAssessment.explanation}</p>
                        )}
                        <div className="text-[11px] text-[#486581] pt-1">
                          Assessed at: {new Date(latestAssessment.createdAt).toLocaleString()} · Complaint: {latestAssessment.referenceId}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="border border-[#D9E2E3] rounded p-3">
                          <div className="font-semibold text-[#166534] mb-1">Matched Checks</div>
                          {latestAssessment.matchedChecks?.length ? (
                            <ul className="list-disc pl-4 space-y-0.5 text-[#334E68]">
                              {latestAssessment.matchedChecks.map((c, idx) => <li key={idx}>{c}</li>)}
                            </ul>
                          ) : <span className="text-[#486581]">None recorded</span>}
                        </div>
                        <div className="border border-[#D9E2E3] rounded p-3">
                          <div className="font-semibold text-[#B45309] mb-1">Concerns / Missing Metadata</div>
                          {(latestAssessment.concernChecks?.length || latestAssessment.missingMetadata?.length) ? (
                            <ul className="list-disc pl-4 space-y-0.5 text-[#334E68]">
                              {latestAssessment.concernChecks?.map((c, idx) => <li key={`c-${idx}`}>{c}</li>)}
                              {latestAssessment.missingMetadata?.map((m, idx) => <li key={`m-${idx}`}>Missing: {m}</li>)}
                            </ul>
                          ) : <span className="text-[#486581]">No concerns flagged</span>}
                        </div>
                      </div>

                      {/* Human Officer Verification Controls */}
                      <div className="border-t border-[#D9E2E3] pt-4 space-y-3">
                        <div className="text-xs font-semibold uppercase tracking-wide text-[#334E68]">
                          Human Officer Verification (Required)
                        </div>
                        <input
                          type="text"
                          value={reviewNotes}
                          onChange={(e) => setReviewNotes(e.target.value)}
                          placeholder="Optional verification notes for audit trail..."
                          className="w-full civic-input px-3 py-2 text-sm"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={decidingId === latestAssessment.id}
                            onClick={() => handleOfficerDecision(latestAssessment.id, 'APPROVED')}
                            className="px-3.5 py-2 rounded-[6px] bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold disabled:opacity-50"
                          >
                            Approve Evidence
                          </button>
                          <button
                            type="button"
                            disabled={decidingId === latestAssessment.id}
                            onClick={() => handleOfficerDecision(latestAssessment.id, 'ADDITIONAL_EVIDENCE_REQUESTED')}
                            className="px-3.5 py-2 rounded-[6px] bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold disabled:opacity-50"
                          >
                            Request Additional Evidence
                          </button>
                          <button
                            type="button"
                            disabled={decidingId === latestAssessment.id}
                            onClick={() => handleOfficerDecision(latestAssessment.id, 'REJECTED')}
                            className="px-3.5 py-2 rounded-[6px] bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold disabled:opacity-50"
                          >
                            Flag / Reject Spoofed Evidence
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Preserved Public Works Site Photos view */
        <div className="space-y-6">
          {worksError && (
            <div className="bg-white border border-[#B91C1C]/40 rounded-[10px] p-4 text-sm text-[#B91C1C]">
              {worksError}
            </div>
          )}

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9E2E3] pb-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#102A43]">Work site photo records</h2>
                  <p className="text-sm text-[#486581]">
                    {selectedProject ? `${selectedProject.workCode} · ${selectedProject.title}` : 'Select a public work'}
                  </p>
                </div>
                {selectedProject && onSelectProject && (
                  <button
                    type="button"
                    onClick={() => onSelectProject(selectedProject.id)}
                    className="px-3.5 py-2 rounded-[6px] border border-[#0F6E6A] text-[#0F6E6A] text-sm font-semibold hover:bg-[#E6F4F3]"
                  >
                    Open full dossier
                  </button>
                )}
              </div>

              {loadingWorks ? (
                <div className="py-10 text-base text-[#486581]">Loading site records...</div>
              ) : projectPhotos.length === 0 ? (
                <div className="py-10 text-base text-[#486581]">
                  No field photos stored yet for this public work.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {projectPhotos.map((p) => (
                    <div key={p.id} className="border border-[#D9E2E3] rounded-[8px] p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs text-[#486581]">
                        <span>{p.stageName || 'Site visit'}</span>
                        <span>{p.capturedAt ? new Date(p.capturedAt).toLocaleDateString() : ''}</span>
                      </div>
                      <div className="text-sm font-semibold text-[#102A43] break-all">{p.caption || p.photoUrl}</div>
                      <div className="text-xs text-[#334E68]">
                        {p.latitude != null && p.longitude != null
                          ? `GPS: ${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}`
                          : 'GPS not recorded'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <aside className="lg:col-span-4 bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
              <label htmlFor="drishti-work" className="block text-sm font-medium text-[#102A43]">
                Select public work
              </label>
              <select
                id="drishti-work"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="w-full civic-input px-3 py-2 text-sm"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.workCode} — {p.district}
                  </option>
                ))}
              </select>
            </aside>
          </section>

          <section className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
            <h2 className="text-lg font-semibold text-[#102A43]">Capture site inspection photograph</h2>
            <CameraPhotoCapture value={capturedPhoto} onChange={setCapturedPhoto} />
          </section>
        </div>
      )}
    </div>
  );
};
