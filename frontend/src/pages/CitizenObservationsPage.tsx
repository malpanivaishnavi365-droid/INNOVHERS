import React, { useEffect, useState } from 'react';
import { Eye, Search, ShieldCheck, CheckCircle2, AlertCircle, Lock } from 'lucide-react';
import {
  submitCitizenObservation,
  trackCitizenObservation,
  ObservationCreationResponse,
  ObservationTrackingItem,
} from '../api/citizen';
import { submitCitizenDispute } from '../api/agentic';
import { fetchPublicProjectsList, PublicProjectDetailDto } from '../data/publicProjects';
import { CitizenHeroBanner, CitizenStatusPill } from '../components/citizen/CitizenPrimitives';

interface CitizenObservationsPageProps {
  initialProjectId?: string;
}

const OBSERVATION_CATEGORIES = [
  { value: 'INFO_BOARD_MISSING', label: 'Public Information Board Missing' },
  { value: 'FACILITY_LOCKED', label: 'Facility Locked / Inaccessible to Public' },
  { value: 'WORK_INCOMPLETE', label: 'Work Appears Incomplete' },
  { value: 'NOT_STARTED', label: 'Construction Appears Not Started' },
  { value: 'MAINTENANCE_NEEDED', label: 'Public Facility Requires Attention' },
  { value: 'OTHER_FACTUAL', label: 'Other Factual Ground Observation' },
];

export const CitizenObservationsPage: React.FC<CitizenObservationsPageProps> = ({ initialProjectId }) => {
  const [projects, setProjects] = useState<PublicProjectDetailDto[]>([]);
  const [projectId, setProjectId] = useState(initialProjectId || '');
  const [category, setCategory] = useState('INFO_BOARD_MISSING');
  const [description, setDescription] = useState('');
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<ObservationCreationResponse | null>(null);
  const [ownershipToken, setOwnershipToken] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeMessage, setDisputeMessage] = useState<string | null>(null);

  const [trackRef, setTrackRef] = useState('');
  const [tracked, setTracked] = useState<ObservationTrackingItem | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);

  useEffect(() => {
    fetchPublicProjectsList().then((list) => {
      setProjects(list);
      if (!projectId && list.length > 0) {
        setProjectId(list[0].id);
      }
    });
  }, []);

  useEffect(() => {
    if (initialProjectId) setProjectId(initialProjectId);
  }, [initialProjectId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setCreated(null);
    setSubmitting(true);
    try {
      const res = await submitCitizenObservation({
        projectId,
        observationCategory: category,
        description,
        citizenContactPrivate: contact || undefined,
      });
      setCreated(res);
      setOwnershipToken(res.trackingToken);
      setDescription('');
      setContact('');
    } catch (err: any) {
      setSubmitError(
        err?.response?.data?.message ||
          'Unable to submit observation. Ensure the backend service is running and the selected project exists in PostgreSQL.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTracked(null);
    try {
      const res = await trackCitizenObservation(trackRef.trim());
      setTracked(res);
    } catch {
      setTrackError('Observation reference not found or backend offline.');
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <CitizenHeroBanner
        eyebrow="Existing Sanctioned Works Only — Separate from Jan Aavashyakta"
        title="Citizen Ground Observations"
        description="Report factual ground-level observations about an existing MPLADS work (for example, a missing site board or locked facility). Submissions are routed privately to the authorized District Reviewer queue and are never published raw as verified facts or accusations."
        badge={<CitizenStatusPill tone="amber" icon={<Lock className="h-3 w-3" />}>Private Reviewer Queue</CitizenStatusPill>}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSubmit} className="lg:col-span-7 civic-panel-3d p-6 md:p-7 space-y-5 text-xs">
          <div className="flex items-center gap-2.5 border-b border-[#E6EDF5] pb-4">
            <span className="h-9 w-9 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center">
              <Eye className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-bold text-base text-[#0B1729]">Submit Factual Ground Observation</h2>
              <p className="text-[11px] text-[#627D98]">All fields are reviewed privately before any field action.</p>
            </div>
          </div>

          {created && (
            <div className="bg-[#E6FAF7] border border-[#99E6DC] rounded-2xl p-4 space-y-1.5 text-[#0B6E68]">
              <div className="flex items-center gap-1.5 font-bold text-sm">
                <CheckCircle2 className="h-4 w-4 text-[#0F8B83]" />
                <span>Observation Routed for Review</span>
              </div>
              <div>Reference ID: <strong className="font-mono">{created.referenceId}</strong></div>
              <div>Private ownership token: <strong className="font-mono break-all bg-white px-2 py-0.5 rounded-md border border-[#99E6DC]">{created.trackingToken}</strong></div>
              <div className="text-[11px] font-semibold">Save this token. It is needed to reopen a closed observation and cannot be recovered later.</div>
              <div className="text-[11px]">{created.disclaimer}</div>
            </div>
          )}

          {submitError && (
            <div className="bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl p-3.5 text-[#991B1B] flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#0B1729] mb-1.5">Select Existing MPLADS Work *</label>
            <select
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-sm text-[#0B1729]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.workCode} — {p.title} ({p.district})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B1729] mb-1.5">Observation Category *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-sm text-[#0B1729]"
            >
              {OBSERVATION_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B1729] mb-1.5">Factual Description *</label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what you observed on site factually (dates, visible status, accessibility)..."
              className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-sm text-[#0B1729]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B1729] mb-1.5">
              Optional Contact (Kept Strictly Private)
            </label>
            <input
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="w-full bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 text-sm text-[#0B1729]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-3 text-sm font-bold civic-btn-futuristic disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Ground Observation'}
          </button>
        </form>

        <div className="lg:col-span-5 space-y-5">
          <div className="civic-panel-3d p-6 space-y-4 text-xs">
            <div className="flex items-center gap-2.5 border-b border-[#E6EDF5] pb-3.5">
              <span className="h-9 w-9 rounded-xl bg-[#E6FAF7] text-[#0F8B83] flex items-center justify-center">
                <Search className="h-4 w-4" />
              </span>
              <h2 className="font-bold text-base text-[#0B1729]">Track Observation Status</h2>
            </div>

            <form onSubmit={handleTrack} className="flex gap-2">
              <input
                required
                value={trackRef}
                onChange={(e) => setTrackRef(e.target.value)}
                placeholder="OBS-2026-..."
                className="flex-1 bg-[#F3F6FA] focus:bg-white border border-[#D8E2EC] focus:border-[#0F8B83] focus:outline-none rounded-xl px-3.5 py-2.5 font-mono text-sm text-[#0B1729]"
              />
              <button
                type="submit"
                className="px-5 py-2.5 bg-[#0B1729] hover:bg-[#0F8B83] text-white rounded-xl text-sm font-semibold transition-colors"
              >
                Track
              </button>
            </form>

            {trackError && <div className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl p-3">{trackError}</div>}

            {tracked && (
              <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sm text-[#0B1729]">{tracked.referenceId}</span>
                  <CitizenStatusPill tone="teal">{tracked.status}</CitizenStatusPill>
                </div>
                <div className="text-xs text-[#334E68]">Moderation: <strong className="text-[#0B1729]">{tracked.moderationStatus}</strong></div>
                <div className="text-[11px] text-[#627D98] pt-1 border-t border-[#D8E2EC]">
                  Submitted: {new Date(tracked.submittedAt).toLocaleString()}
                </div>
              </div>
            )}

            {tracked && ['CLOSED', 'RESOLVED'].includes(tracked.status.toUpperCase()) && (
              <div className="border border-[#D8E2EC] bg-[#F3F6FA] rounded-2xl p-4 space-y-2.5">
                <div className="font-bold text-sm text-[#0B1729]">Dispute this closed observation</div>
                <input
                  value={ownershipToken}
                  onChange={(e) => setOwnershipToken(e.target.value)}
                  placeholder="Private ownership token"
                  className="w-full bg-white border border-[#D8E2EC] rounded-xl px-3.5 py-2 font-mono text-xs"
                />
                <textarea
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder="Explain why the observation should be reopened (10–2000 characters)"
                  className="w-full min-h-20 bg-white border border-[#D8E2EC] rounded-xl px-3.5 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={ownershipToken.trim().length < 16 || disputeReason.trim().length < 10}
                  onClick={async () => {
                    setDisputeMessage(null);
                    try {
                      const result = await submitCitizenDispute('OBSERVATION', tracked.referenceId, disputeReason, ownershipToken.trim());
                      setDisputeMessage(`Dispute ${result.disputeReferenceId} recorded; observation returned to reviewer queue.`);
                      setDisputeReason('');
                    } catch {
                      setDisputeMessage('Unable to submit dispute. Check the ownership token and try again later.');
                    }
                  }}
                  className="px-4 py-2 bg-[#0F8B83] hover:bg-[#0B6E68] text-white rounded-xl font-bold disabled:opacity-50 transition-colors"
                >
                  Submit Dispute
                </button>
                {disputeMessage && <div className="text-[11px] text-[#0B6E68] font-medium">{disputeMessage}</div>}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-[#0B1729] text-[#E6EDF5] border border-[#14B8A6]/25 p-5 text-xs space-y-2 shadow-civic3d">
            <div className="flex items-center gap-2 font-bold text-white">
              <ShieldCheck className="h-4 w-4 text-[#2DD4BF]" />
              <span>Moderation &amp; Privacy Safeguard</span>
            </div>
            <p className="text-[#CBD5E1] leading-relaxed">
              Citizen observations are treated as verification signals for authorized District Reviewers—never as automatic proof of irregularity. Personal contact details are never disclosed publicly.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
