import React, { useEffect, useState } from 'react';
import {
  HotspotAnalysisSummary,
  HotspotAssessmentItem,
  fetchHotspotSyntheticDemo,
  fetchHotspots,
  reviewHotspotRecommendation,
  runHotspotAnalysis,
} from '../api/hotspots';

interface Props {
  selectedDistrict: string;
  selectedCategory: string;
}

export const RecurringHotspotsSection: React.FC<Props> = ({ selectedDistrict, selectedCategory }) => {
  const [data, setData] = useState<HotspotAnalysisSummary>({ incidentGroups: [], recurringHotspots: [] });
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotAssessmentItem | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoResult, setDemoResult] = useState<any | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await fetchHotspots();
      setData(res);
    } catch {
      // Keep quiet if user role doesn't permit or backend offline
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredHotspots = data.recurringHotspots.filter(
    (h) =>
      (selectedDistrict === 'ALL' || h.district === selectedDistrict) &&
      (selectedCategory === 'ALL' || h.category === selectedCategory)
  );

  const singleIncidentGroups = data.incidentGroups.filter(
    (g) =>
      (selectedDistrict === 'ALL' || g.district === selectedDistrict) &&
      (selectedCategory === 'ALL' || g.category === selectedCategory)
  );

  const handleAnalyze = async () => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await runHotspotAnalysis();
      setData(res);
      setFeedback(
        `Analysis complete: ${res.incidentGroups.length} incident group(s) and ${res.recurringHotspots.length} recurring hotspot(s).`
      );
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to run recurring hotspot analysis.');
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (
    hotspotId: string,
    decision: 'ACCEPTED_FOR_INSPECTION' | 'REJECTED' | 'ADDITIONAL_EVIDENCE_REQUESTED' | 'INSPECTION_COMPLETED'
  ) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await reviewHotspotRecommendation(hotspotId, decision, reviewNotes || undefined);
      setSelectedHotspot(updated);
      setReviewNotes('');
      setFeedback(`Inspection recommendation updated to ${updated.reviewStatus}.`);
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Review update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunDemo = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetchHotspotSyntheticDemo();
      setDemoResult(res);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to load synthetic hotspot demo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9E2E3] pb-3">
        <div>
          <h2 className="text-lg font-semibold text-[#102A43]">
            Recurring Infrastructure Hotspots &amp; Possible Root Causes
          </h2>
          <p className="text-sm text-[#486581]">
            Distinguishes multiple reports of a single incident from separate recurring incidents after earlier repairs.
            Root causes are advisory hypotheses requiring officer review.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleAnalyze}
            className="px-3.5 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Analyzing...' : 'Analyze Recurring Hotspots'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleRunDemo}
            className="px-3.5 py-2 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-[#102A43] text-sm font-medium"
          >
            Run Synthetic Demo (A vs B)
          </button>
        </div>
      </div>

      {feedback && (
        <div className="bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] rounded-[6px] px-3 py-2 text-sm">
          {feedback}
        </div>
      )}
      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-[6px] px-3 py-2 text-sm">
          {error}
        </div>
      )}

      {/* Synthetic Demo Comparison */}
      {demoResult && (
        <div className="bg-[#F7F9F8] border border-[#D9E2E3] rounded-[8px] p-4 space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#102A43]">
              SYNTHETIC DEMO DATA — Single Incident vs Recurring Hotspot Comparison
            </span>
            <span className="px-2 py-0.5 rounded bg-[#E8EEEF] text-[#102A43] text-xs font-mono">
              persistedToProduction: false
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-white border border-[#D9E2E3] rounded-[6px] p-3 space-y-1">
              <div className="font-semibold text-[#102A43]">
                Demo A: Multiple Reports of One Incident
              </div>
              <div className="text-xs text-[#486581]">
                {demoResult.demoA_singleIncidentMultipleReports?.locality} • Reports:{' '}
                {demoResult.demoA_singleIncidentMultipleReports?.totalReports} • Distinct Incidents:{' '}
                <strong>{demoResult.demoA_singleIncidentMultipleReports?.distinctIncidentCount}</strong> • Recurring Hotspot:{' '}
                <strong>{String(demoResult.demoA_singleIncidentMultipleReports?.recurringHotspotDetected)}</strong>
              </div>
              <div className="text-xs text-[#334E68]">
                Refs: {(demoResult.demoA_singleIncidentMultipleReports?.grievanceRefs || []).join(', ')}
              </div>
              <div className="text-xs text-[#486581]">
                {demoResult.demoA_singleIncidentMultipleReports?.explanation}
              </div>
            </div>
            <div className="bg-white border border-[#FDE68A] rounded-[6px] p-3 space-y-1">
              <div className="font-semibold text-[#B45309]">
                Demo B: Separate Incidents Months Apart (Recurring)
              </div>
              <div className="text-xs text-[#486581]">
                {demoResult.demoB_recurringHotspotAfterRepairs?.locality} • Reports:{' '}
                {demoResult.demoB_recurringHotspotAfterRepairs?.totalReports} • Distinct Incidents:{' '}
                <strong>{demoResult.demoB_recurringHotspotAfterRepairs?.distinctIncidentCount}</strong> • Recurring Hotspot:{' '}
                <strong>{String(demoResult.demoB_recurringHotspotAfterRepairs?.recurringHotspotDetected)}</strong>
              </div>
              <div className="text-xs text-[#334E68]">
                Refs: {(demoResult.demoB_recurringHotspotAfterRepairs?.grievanceRefs || []).join(', ')}
              </div>
              <div className="text-xs text-[#334E68]">
                Earlier repairs: {(demoResult.demoB_recurringHotspotAfterRepairs?.earlierRepairDates || []).join(', ')}
              </div>
              <div className="text-xs text-[#102A43]">
                {demoResult.demoB_recurringHotspotAfterRepairs?.rootCauseAnalysis?.possibleExplanation}
              </div>
              <div className="text-xs text-[#0F6E6A] font-medium">
                {demoResult.demoB_recurringHotspotAfterRepairs?.rootCauseAnalysis?.recommendedInspection}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Recurring Hotspots List */}
      <div className="space-y-3">
        <h3 className="text-base font-semibold text-[#102A43]">
          Detected Recurring Hotspots ({filteredHotspots.length})
        </h3>
        {filteredHotspots.length === 0 ? (
          <p className="text-sm text-[#486581]">
            No recurring hotspots persisted for the selected filters yet. Click "Analyze Recurring Hotspots" to scan current grievances.
          </p>
        ) : (
          <div className="divide-y divide-[#D9E2E3] border border-[#D9E2E3] rounded-[8px]">
            {filteredHotspots.map((h) => (
              <div key={h.id} className="p-4 space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#102A43]">
                      {h.villageLocality}, {h.district}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#E8EEEF] text-[#102A43] text-xs font-medium">
                      {h.category}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#B45309] text-xs font-medium">
                      {h.distinctIncidentCount} distinct incidents ({h.totalReportCount} reports)
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#F7F9F8] border border-[#D9E2E3] text-[#102A43] text-xs">
                      Strength: {h.evidenceStrength} • Geo: {h.geoConfidence}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#EFF5FD] text-[#0755B8] text-xs font-medium">
                      {h.reviewStatus}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedHotspot(h)}
                      className="px-2.5 py-1 rounded border border-[#D9E2E3] text-xs font-medium text-[#102A43] hover:bg-[#F7F9F8]"
                    >
                      Inspect &amp; Review
                    </button>
                  </div>
                </div>
                <div className="text-xs text-[#334E68]">
                  <strong>Supporting Refs:</strong> {h.supportingGrievanceRefs.join(', ')} •{' '}
                  <strong>Dates:</strong> {h.incidentDates.join(', ')}
                  {h.earlierRepairDates.length > 0 && (
                    <> • <strong>Earlier Repairs:</strong> {h.earlierRepairDates.join(', ')}</>
                  )}
                </div>
                <div className="text-xs text-[#102A43]">{h.rootCauseHypothesis}</div>
                <div className="text-xs text-[#486581]">
                  <strong>Uncertainty:</strong> {h.missingInfoUncertainty}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Selected Hotspot Detail & Officer Review Controls */}
      {selectedHotspot && (
        <div className="bg-[#F7F9F8] border border-[#159D98] rounded-[8px] p-4 space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-[#102A43]">
              Preventive Inspection Review — {selectedHotspot.villageLocality} ({selectedHotspot.hotspotKey})
            </h4>
            <button
              type="button"
              onClick={() => setSelectedHotspot(null)}
              className="text-xs text-[#486581] underline"
            >
              Close
            </button>
          </div>
          <p className="text-xs text-[#334E68]">
            <strong>Observed Evidence:</strong> {selectedHotspot.supportingEvidenceSummary}
          </p>
          <p className="text-xs text-[#102A43]">
            <strong>Possible Root Cause (Hypothesis):</strong> {selectedHotspot.rootCauseHypothesis}
          </p>
          <p className="text-xs text-[#0F6E6A]">
            <strong>Recommended Preventive Inspection:</strong> {selectedHotspot.recommendedInspection}
          </p>
          <p className="text-xs text-[#486581]">
            <strong>Missing Info &amp; Uncertainty:</strong> {selectedHotspot.missingInfoUncertainty}
          </p>
          {selectedHotspot.reviewedByActor && (
            <p className="text-xs text-[#334E68] bg-white border border-[#D9E2E3] rounded px-2.5 py-1.5">
              Reviewed by <strong>{selectedHotspot.reviewedByActor}</strong>
              {selectedHotspot.reviewedByRole ? ` (${selectedHotspot.reviewedByRole})` : ''}
              {selectedHotspot.reviewedAt ? ` on ${new Date(selectedHotspot.reviewedAt).toLocaleString()}` : ''}
              {selectedHotspot.reviewerNotes ? ` — ${selectedHotspot.reviewerNotes}` : ''}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Officer inspection review notes..."
              className="flex-1 civic-input px-3 py-1.5 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReview(selectedHotspot.id, 'ACCEPTED_FOR_INSPECTION')}
                className="px-3 py-1.5 rounded bg-[#0F6E6A] text-white text-xs font-medium"
              >
                Accept for Inspection
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReview(selectedHotspot.id, 'ADDITIONAL_EVIDENCE_REQUESTED')}
                className="px-3 py-1.5 rounded border border-[#D9E2E3] bg-white text-[#102A43] text-xs font-medium"
              >
                Request Evidence
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReview(selectedHotspot.id, 'INSPECTION_COMPLETED')}
                className="px-3 py-1.5 rounded bg-[#102A43] text-white text-xs font-medium"
              >
                Mark Completed
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReview(selectedHotspot.id, 'REJECTED')}
                className="px-3 py-1.5 rounded bg-[#FEE2E2] text-[#B91C1C] text-xs font-medium"
              >
                Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Incident Groups Distinction */}
      {singleIncidentGroups.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#102A43]">
            Grouped Incident Clusters ({singleIncidentGroups.length})
          </h3>
          <div className="text-xs text-[#486581]">
            Multiple reports of the same incident within 7 days are grouped here as 1 probable incident (not counted as recurring failures).
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {singleIncidentGroups.slice(0, 6).map((g) => {
              const isInHotspot = filteredHotspots.some(
                (h) => h.villageLocality === g.villageLocality && h.category === g.category
              );
              return (
                <div key={g.id} className="border border-[#D9E2E3] rounded-[6px] p-2.5 bg-[#FAF8F5] space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#102A43]">
                      {g.villageLocality}, {g.district} • {g.category}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#E8EEEF] text-[#334E68]">
                      {isInHotspot ? 'Part of recurring hotspot' : '1 incident — not recurring'}
                    </span>
                  </div>
                  <div className="text-[#486581]">
                    Reports grouped: {g.reportCount} • Refs: {g.grievanceRefs.join(', ')} • Geo: {g.geoConfidence}
                  </div>
                  <div className="text-[11px] text-[#627D98]">
                    Dates: {new Date(g.firstReportedAt).toLocaleDateString()} – {new Date(g.lastReportedAt).toLocaleDateString()}
                    {g.repairRecorded && g.latestRepairAt ? ` • Repaired: ${new Date(g.latestRepairAt).toLocaleDateString()}` : ''}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
