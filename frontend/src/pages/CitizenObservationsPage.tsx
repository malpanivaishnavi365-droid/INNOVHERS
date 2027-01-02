import React, { useEffect, useState } from 'react';
import { Eye, Search, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  submitCitizenObservation,
  trackCitizenObservation,
  ObservationCreationResponse,
  ObservationTrackingItem,
} from '../api/citizen';
import { submitCitizenDispute } from '../api/agentic';
import { apiClient } from '../api/client';
import { CameraPhotoCapture, CapturedPhotoPayload } from '../components/CameraPhotoCapture';
import { fetchPublicProjectsList, PublicProjectDetailDto } from '../data/publicProjects';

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
  const [obsPhoto, setObsPhoto] = useState<CapturedPhotoPayload | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<ObservationCreationResponse | null>(null);
  const [ownershipToken, setOwnershipToken] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeMessage, setDisputeMessage] = useState<string | null>(null);

  const [trackRef, setTrackRef] = useState('');
  const [tracked, setTracked] = useState<ObservationTrackingItem | null>(null);
  const [trackedGrievance, setTrackedGrievance] = useState<{
    referenceId: string;
    status: string;
    priorityLevel?: string;
    assignedDepartmentCode?: string;
    submittedAt?: string;
    remainingHours?: number;
    overdue?: boolean;
  } | null>(null);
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
      if (obsPhoto?.file && res.referenceId) {
        const fd = new FormData();
        fd.append('file', obsPhoto.file);
        await apiClient.post(`/public/observations/ref/${encodeURIComponent(res.referenceId)}/attachments`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }
      setCreated(res);
      setOwnershipToken(res.trackingToken);
      setDescription('');
      setContact('');
      setObsPhoto(null);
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
    setTrackedGrievance(null);
    const ref = trackRef.trim();
    if (!ref) return;
    if (/^(GRV|JA)-/i.test(ref)) {
      try {
        const res = await apiClient.get(`/public/citizen/requests/${encodeURIComponent(ref)}/sla`);
        setTrackedGrievance(res.data);
        return;
      } catch {
        setTrackError(`Grievance reference '${ref}' not found or backend offline.`);
        return;
      }
    }
    try {
      const res = await trackCitizenObservation(ref);
      setTracked(res);
    } catch {
      setTrackError('Observation reference not found or backend offline.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-lg p-6 shadow-sm space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider text-[#A65D48]">
          Existing Sanctioned Works Only — Separate from Jan Aavashyakta
        </div>
        <h1 className="text-2xl font-extrabold text-[#343A35]">
          Citizen Ground Observations
        </h1>
        <p className="text-xs text-[#5B635D] max-w-2xl">
          Report factual ground-level observations about an existing MPLADS work (for example, a missing site board or locked facility). Submissions are routed privately to the authorized District Reviewer queue and are never published raw as verified facts or accusations.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-7 bg-[#FFFFFF] border border-[#E5E1D7] rounded-lg p-6 shadow-sm space-y-4 text-xs">
          <div className="flex items-center gap-2 font-bold text-sm text-[#343A35]">
            <Eye className="h-4 w-4 text-[#A65D48]" />
            <span>Submit Factual Ground Observation</span>
          </div>

          {created && (
            <div className="bg-[#E8EFEA] border border-[#BCD2C4] rounded-xl p-4 space-y-1 text-[#264839]">
              <div className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4 text-[#315B48]" />
                <span>Observation Routed for Review</span>
              </div>
              <div>Reference ID: <strong className="font-mono">{created.referenceId}</strong></div>
              <div>Private ownership token: <strong className="font-mono break-all">{created.trackingToken}</strong></div>
              <div className="text-[11px] font-semibold">Save this token. It is needed to reopen a closed observation and cannot be recovered later.</div>
              <div className="text-[11px]">{created.disclaimer}</div>
            </div>
          )}

          {submitError && (
            <div className="bg-[#F9ECE8] border border-[#E2C5BD] rounded-xl p-3 text-[#874532] flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#343A35] mb-1">Select Existing MPLADS Work *</label>
            <select
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.workCode} — {p.title} ({p.district})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#343A35] mb-1">Observation Category *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
            >
              {OBSERVATION_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#343A35] mb-1">Factual Description *</label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what you observed on site factually (dates, visible status, accessibility)..."
              className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#343A35] mb-1">
              Optional Contact (Kept Strictly Private)
            </label>
            <input
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
            />
          </div>

          <CameraPhotoCapture
            label="Site Construction / Progress Photo (Optional)"
            value={obsPhoto}
            onChange={setObsPhoto}
          />

          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 bg-[#A65D48] hover:bg-[#8E4C39] text-white rounded-xl font-bold transition disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Ground Observation'}
          </button>
        </form>

        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-lg p-6 shadow-sm space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-sm text-[#343A35]">
              <Search className="h-4 w-4 text-[#315B48]" />
              <span>Track Observation Status</span>
            </div>
            <form onSubmit={handleTrack} className="flex gap-2">
              <input
                required
                value={trackRef}
                onChange={(e) => setTrackRef(e.target.value)}
                placeholder="OBS-... or GRV-... / JA-..."
                className="flex-1 bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2 font-mono"
              />
              <button type="submit" className="px-4 py-2 bg-[#315B48] text-white rounded-lg font-bold">
                Track
              </button>
            </form>
            {trackError && <div className="text-[#874532]">{trackError}</div>}
            {trackedGrievance && (
              <div className="bg-[#FAF8F5] border border-[#0F6E6A]/40 rounded-xl p-3 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#0F6E6A]">
                  Jan Aavashyakta Grievance Status (separate from Ground Observations)
                </div>
                <div className="font-mono font-bold text-[#102A43]">{trackedGrievance.referenceId}</div>
                <div>Status: <strong>{trackedGrievance.status}</strong></div>
                {trackedGrievance.priorityLevel && (
                  <div>Priority: <strong>{trackedGrievance.priorityLevel}</strong></div>
                )}
                {trackedGrievance.assignedDepartmentCode && (
                  <div>Department: <strong>{trackedGrievance.assignedDepartmentCode}</strong></div>
                )}
                {trackedGrievance.submittedAt && (
                  <div className="text-[11px] text-[#5B635D]">
                    Submitted: {new Date(trackedGrievance.submittedAt).toLocaleString()}
                  </div>
                )}
                {typeof trackedGrievance.remainingHours === 'number' && (
                  <div className="text-[11px] text-[#5B635D]">
                    SLA: {trackedGrievance.overdue ? 'Overdue' : `${trackedGrievance.remainingHours}h remaining`}
                  </div>
                )}
                <div className="text-[11px] text-[#486581] pt-1">
                  For full timeline, citizen verification, or dispute reopening, open <strong>Citizen sign in</strong> (OTP Dashboard).
                </div>
              </div>
            )}
            {tracked && (
              <div className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-xl p-3 space-y-1">
                <div className="font-mono font-bold text-[#315B48]">{tracked.referenceId}</div>
                <div>Status: <strong>{tracked.status}</strong></div>
                <div>Moderation: <strong>{tracked.moderationStatus}</strong></div>
                <div className="text-[11px] text-[#5B635D]">
                  Submitted: {new Date(tracked.submittedAt).toLocaleString()}
                </div>
              </div>
            )}
            {tracked && ['CLOSED', 'RESOLVED'].includes(tracked.status.toUpperCase()) && (
              <div className="border border-[#E5E1D7] rounded-xl p-3 space-y-2">
                <div className="font-semibold">Dispute this closed observation</div>
                <input
                  value={ownershipToken}
                  onChange={(e) => setOwnershipToken(e.target.value)}
                  placeholder="Private ownership token"
                  className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2 font-mono"
                />
                <textarea
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder="Explain why the observation should be reopened (10–2000 characters)"
                  className="w-full min-h-20 bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2"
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
                  className="px-4 py-2 bg-[#315B48] text-white rounded-lg font-bold disabled:opacity-50"
                >
                  Submit Dispute
                </button>
                {disputeMessage && <div className="text-[11px] text-[#264839]">{disputeMessage}</div>}
              </div>
            )}
          </div>

          <div className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg p-4 text-[11px] text-[#5B635D] space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-[#343A35]">
              <ShieldCheck className="h-4 w-4 text-[#315B48]" />
              <span>Moderation &amp; Privacy Safeguard</span>
            </div>
            <p>
              Citizen observations are treated as verification signals for authorized District Reviewers—never as automatic proof of irregularity. Personal contact details are never disclosed publicly.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
