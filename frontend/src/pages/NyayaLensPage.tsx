import React, { useEffect, useMemo, useState } from 'react';
import { fetchSanitizedObservability, SanitizedTraceItem } from '../api/agentic';
import { fetchReviewerRequests, PublicRequestItem, submitReviewerRequestDecision } from '../api/citizen';

export const NyayaLensPage: React.FC = () => {
  const [viewMode, setViewMode] = useState<'COMPLAINTS' | 'TRACES'>('COMPLAINTS');

  // Complaint-level AI transparency
  const [complaints, setComplaints] = useState<PublicRequestItem[]>([]);
  const [complaintSearch, setComplaintSearch] = useState('');
  const [selectedComplaintRef, setSelectedComplaintRef] = useState<string>('');
  const [decisionNotes, setDecisionNotes] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);

  // Agent execution traces
  const [traces, setTraces] = useState<SanitizedTraceItem[]>([]);
  const [traceSearch, setTraceSearch] = useState('');
  const [selectedTraceId, setSelectedTraceId] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.allSettled([fetchReviewerRequests(), fetchSanitizedObservability()])
      .then(([reqRes, traceRes]) => {
        if (!active) return;
        if (reqRes.status === 'fulfilled') {
          const list = reqRes.value.content || [];
          setComplaints(list);
          if (list.length > 0) setSelectedComplaintRef((prev) => prev || list[0].referenceId);
        }
        if (traceRes.status === 'fulfilled') {
          const list = traceRes.value || [];
          setTraces(list);
          if (list.length > 0) setSelectedTraceId((prev) => prev || list[0].traceId);
        }
        if (reqRes.status === 'rejected' && traceRes.status === 'rejected') {
          setError('Unable to load AI decision transparency records right now.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredComplaints = useMemo(() => {
    const q = complaintSearch.trim().toLowerCase();
    if (!q) return complaints;
    return complaints.filter(
      (c) =>
        c.referenceId.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        (c.assignedDepartmentCode || '').toLowerCase().includes(q) ||
        (c.policyReason || '').toLowerCase().includes(q)
    );
  }, [complaints, complaintSearch]);

  const selectedComplaint = useMemo(
    () => complaints.find((c) => c.referenceId === selectedComplaintRef) || null,
    [complaints, selectedComplaintRef]
  );

  const filteredTraces = useMemo(() => {
    const q = traceSearch.trim().toLowerCase();
    if (!q) return traces;
    return traces.filter(
      (t) =>
        t.agentName.toLowerCase().includes(q) ||
        t.executionResult.toLowerCase().includes(q) ||
        (t.decisionSummary || '').toLowerCase().includes(q) ||
        (t.policyReason || '').toLowerCase().includes(q)
    );
  }, [traces, traceSearch]);

  const selectedTrace = useMemo(
    () => traces.find((t) => t.traceId === selectedTraceId) || null,
    [traces, selectedTraceId]
  );

  const handleOfficerReview = async (
    requestId: string,
    decision: 'APPROVED_FOR_CONSIDERATION' | 'NEEDS_CLARIFICATION' | 'UNDER_REVIEW'
  ) => {
    setSubmittingDecision(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await submitReviewerRequestDecision(requestId, {
        newStatus: decision,
        reason: decisionNotes.trim() || `NyayaLens officer verification: ${decision}`,
      });
      setComplaints((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setFeedback(`Officer decision recorded: ${decision} (${updated.referenceId}).`);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to submit officer decision (requires Reviewer or Admin role).');
    } finally {
      setSubmittingDecision(false);
    }
  };

  return (
    <div className="space-y-6 text-[#102A43]">
      <div className="border-b border-[#D9E2E3] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#102A43]">
            NyayaLens — Explainable AI &amp; Decision Transparency
          </h1>
          <p className="text-base text-[#334E68] mt-1">
            Structured AI classification, department routing rationale, policy references, and audit history. No private chain-of-thought is exposed.
          </p>
        </div>
        <div className="inline-flex rounded-[8px] border border-[#D9E2E3] bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('COMPLAINTS')}
            className={`px-3.5 py-1.5 rounded-[6px] text-sm font-semibold transition-colors ${
              viewMode === 'COMPLAINTS' ? 'bg-[#0F6E6A] text-white' : 'text-[#334E68] hover:bg-[#F4F7F7]'
            }`}
          >
            Complaint Explanations ({complaints.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('TRACES')}
            className={`px-3.5 py-1.5 rounded-[6px] text-sm font-semibold transition-colors ${
              viewMode === 'TRACES' ? 'bg-[#0F6E6A] text-white' : 'text-[#334E68] hover:bg-[#F4F7F7]'
            }`}
          >
            AI Agent Traces ({traces.length})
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

      {viewMode === 'COMPLAINTS' ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#D9E2E3] space-y-2">
              <div className="text-sm font-semibold text-[#102A43]">
                Grievance AI Routing Decisions ({filteredComplaints.length})
              </div>
              <input
                type="text"
                value={complaintSearch}
                onChange={(e) => setComplaintSearch(e.target.value)}
                placeholder="Filter by ID, category, department..."
                className="w-full civic-input px-3 py-1.5 text-sm"
              />
            </div>

            {loading ? (
              <div className="p-6 text-sm text-[#486581]">Loading grievance explanations...</div>
            ) : filteredComplaints.length === 0 ? (
              <div className="p-6 text-sm text-[#486581]">No matching complaints found.</div>
            ) : (
              <div className="divide-y divide-[#D9E2E3] max-h-[540px] overflow-y-auto">
                {filteredComplaints.slice(0, 40).map((c) => (
                  <button
                    key={c.referenceId}
                    type="button"
                    onClick={() => {
                      setSelectedComplaintRef(c.referenceId);
                      setFeedback(null);
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      selectedComplaintRef === c.referenceId ? 'bg-[#E6F4F3]' : 'hover:bg-[#F7F9F8]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#0F6E6A]">{c.referenceId}</span>
                      <span className="text-[#486581]">{c.assignedDepartmentCode || 'UNASSIGNED'}</span>
                    </div>
                    <div className="text-sm font-medium text-[#102A43] mt-1 line-clamp-1">{c.title}</div>
                    <div className="text-xs text-[#486581] mt-0.5">
                      {c.category} · {c.humanReviewRequired ? 'Human Review Required' : c.policyOutcome || c.status}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <aside className="lg:col-span-7 bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-5">
            {!selectedComplaint ? (
              <div className="text-sm text-[#486581]">
                Select a complaint to inspect its classification, recommended department, policy reference, and audit trail.
              </div>
            ) : (
              <>
                <div className="border-b border-[#D9E2E3] pb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono font-semibold text-[#0F6E6A]">{selectedComplaint.referenceId}</div>
                    <h2 className="text-lg font-semibold text-[#102A43] mt-0.5">{selectedComplaint.title}</h2>
                    <p className="text-xs text-[#486581] mt-0.5">
                      {selectedComplaint.villageLocality}, {selectedComplaint.district}, {selectedComplaint.state}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-[#F0F4F5] text-xs font-semibold text-[#102A43]">
                    {selectedComplaint.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                  <div className="border border-[#D9E2E3] rounded p-3">
                    <div className="text-xs text-[#486581]">Classification</div>
                    <div className="font-semibold text-[#102A43]">{selectedComplaint.category}</div>
                  </div>
                  <div className="border border-[#D9E2E3] rounded p-3">
                    <div className="text-xs text-[#486581]">Recommended Department</div>
                    <div className="font-semibold text-[#0F6E6A]">
                      {selectedComplaint.assignedDepartmentCode || 'Not yet routed'}
                    </div>
                  </div>
                  <div className="border border-[#D9E2E3] rounded p-3">
                    <div className="text-xs text-[#486581]">Model Confidence</div>
                    <div className="font-semibold text-[#102A43]">
                      {selectedComplaint.aiConfidence != null
                        ? `${Math.round(selectedComplaint.aiConfidence * 100)}%`
                        : 'Not recorded'}
                    </div>
                  </div>
                  <div className="border border-[#D9E2E3] rounded p-3">
                    <div className="text-xs text-[#486581]">Policy Outcome</div>
                    <div className="font-semibold text-[#102A43] break-words">
                      {selectedComplaint.policyOutcome || 'STANDARD_WORKFLOW'}
                    </div>
                  </div>
                  <div className="border border-[#D9E2E3] rounded p-3">
                    <div className="text-xs text-[#486581]">Human Review Status</div>
                    <div className="font-semibold text-[#B45309]">
                      {selectedComplaint.humanReviewRequired ? 'Required' : 'Standard'}
                    </div>
                  </div>
                  <div className="border border-[#D9E2E3] rounded p-3">
                    <div className="text-xs text-[#486581]">Duplicate / Incident Group</div>
                    <div className="font-semibold text-[#102A43]">
                      {selectedComplaint.duplicateGroupId || 'Unique incident'}
                    </div>
                  </div>
                </div>

                <div className="bg-[#F8FAFA] border border-[#D9E2E3] rounded-[8px] p-3.5 text-sm space-y-1.5">
                  <div className="font-semibold text-[#102A43]">Policy Reference &amp; Routing Explanation</div>
                  <p className="text-[#334E68]">
                    {selectedComplaint.policyReason ||
                      `Category ${selectedComplaint.category} mapped to ${selectedComplaint.assignedDepartmentCode || 'district department'} under active policy rules.`}
                  </p>
                </div>

                {/* Audit Timeline */}
                <div className="space-y-2">
                  <div className="text-sm font-semibold text-[#102A43]">Audit &amp; Activity Timeline</div>
                  {!selectedComplaint.history?.length ? (
                    <p className="text-xs text-[#486581]">No status transition history recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-[#D9E2E3] border border-[#D9E2E3] rounded-[8px]">
                      {selectedComplaint.history.map((h, i) => (
                        <div key={i} className="px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-[#102A43]">{h.newStatus}</span>
                            {h.previousStatus ? <span className="text-[#486581]"> (from {h.previousStatus})</span> : null}
                            <span className="text-[#334E68]"> · {h.changedByRole}</span>
                            {h.reason ? <div className="text-[#486581] mt-0.5">{h.reason}</div> : null}
                          </div>
                          <span className="text-[#486581]">{new Date(h.changedAt).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Officer Review Controls */}
                <div className="border-t border-[#D9E2E3] pt-4 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#334E68]">
                    Officer Decision Review
                  </div>
                  <input
                    type="text"
                    value={decisionNotes}
                    onChange={(e) => setDecisionNotes(e.target.value)}
                    placeholder="Optional officer review note..."
                    className="w-full civic-input px-3 py-2 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submittingDecision}
                      onClick={() => handleOfficerReview(selectedComplaint.id, 'APPROVED_FOR_CONSIDERATION')}
                      className="px-3.5 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      Approve Routing
                    </button>
                    <button
                      type="button"
                      disabled={submittingDecision}
                      onClick={() => handleOfficerReview(selectedComplaint.id, 'UNDER_REVIEW')}
                      className="px-3.5 py-2 rounded-[6px] bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      Hold for Human Review
                    </button>
                    <button
                      type="button"
                      disabled={submittingDecision}
                      onClick={() => handleOfficerReview(selectedComplaint.id, 'NEEDS_CLARIFICATION')}
                      className="px-3.5 py-2 rounded-[6px] border border-[#D9E2E3] text-[#102A43] hover:bg-[#F7F9F8] text-xs font-semibold disabled:opacity-50"
                    >
                      Request Clarification
                    </button>
                  </div>
                </div>
              </>
            )}
          </aside>
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#D9E2E3] space-y-2">
              <div className="text-sm font-semibold text-[#102A43]">
                Sanitized AI Agent Execution Traces ({filteredTraces.length})
              </div>
              <input
                type="text"
                value={traceSearch}
                onChange={(e) => setTraceSearch(e.target.value)}
                placeholder="Search agent name, result, policy..."
                className="w-full civic-input px-3 py-1.5 text-sm"
              />
            </div>

            {loading ? (
              <div className="p-6 text-sm text-[#486581]">Loading agent decision traces...</div>
            ) : filteredTraces.length === 0 ? (
              <div className="p-6 text-sm text-[#486581]">
                No AI agent traces are recorded yet in the current session.
              </div>
            ) : (
              <div className="divide-y divide-[#D9E2E3] max-h-[540px] overflow-y-auto">
                {filteredTraces.map((t) => (
                  <button
                    key={t.traceId}
                    type="button"
                    onClick={() => setSelectedTraceId(t.traceId)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      selectedTraceId === t.traceId ? 'bg-[#E6F4F3]' : 'hover:bg-[#F7F9F8]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#102A43]">{t.agentName}</span>
                      <span className="text-xs font-medium px-2 py-0.5 rounded bg-[#F7F9F8] border border-[#D9E2E3] text-[#0F6E6A]">
                        {Math.round((t.confidence || 0) * 100)}% conf
                      </span>
                    </div>
                    <div className="text-xs text-[#486581] mt-1 line-clamp-1">
                      {t.decisionSummary || t.executionResult}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <aside className="lg:col-span-6 bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
            <h2 className="text-lg font-semibold text-[#102A43] border-b border-[#D9E2E3] pb-3">
              Agent Trace Details
            </h2>

            {!selectedTrace ? (
              <p className="text-sm text-[#486581]">Select an agent trace from the list to inspect its structured output.</p>
            ) : (
              <div className="space-y-4 text-sm">
                <div>
                  <div className="text-xs text-[#486581]">Execution Result</div>
                  <div className="font-semibold text-[#102A43] mt-0.5">{selectedTrace.executionResult}</div>
                </div>
                <div>
                  <div className="text-xs text-[#486581]">Decision Summary</div>
                  <div className="text-[#334E68] mt-0.5">
                    {selectedTrace.decisionSummary || 'No summary recorded for this trace.'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#486581]">Policy Reference</div>
                  <div className="text-[#334E68] mt-0.5">
                    {selectedTrace.policyReason || 'Standard policy validation applied.'}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#D9E2E3]">
                  <div>
                    <div className="text-xs text-[#486581]">Confidence</div>
                    <div className="font-semibold text-[#0F6E6A]">
                      {Math.round((selectedTrace.confidence || 0) * 100)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#486581]">Actor / Duration</div>
                    <div className="font-semibold text-[#102A43]">
                      {selectedTrace.actorType} · {selectedTrace.durationMs}ms
                    </div>
                  </div>
                </div>
                <div className="text-xs text-[#486581]">
                  Trace ID: {selectedTrace.traceId} · {new Date(selectedTrace.executedAt).toLocaleString()}
                </div>
              </div>
            )}
          </aside>
        </section>
      )}
    </div>
  );
};
