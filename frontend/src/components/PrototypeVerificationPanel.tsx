import React, { useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  Play,
  RotateCcw,
  FileText,
  Image as ImageIcon,
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
} from 'lucide-react';
import {
  fetchPrototypeSamples,
  runAllPrototypeSamples,
  runPrototypeSample,
  PrototypeRunOverrides,
  PrototypeRunResult,
  PrototypeSampleMeta,
} from '../api/prototype';
import { PriorityBadge } from './PriorityBadge';
import { formatINR } from './cards/FinancialSummaryCard';

type ProtoFilter = 'ALL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'UNASSESSED';

export const PrototypeVerificationPanel: React.FC = () => {
  const [expanded, setExpanded] = useState(false);
  const [samples, setSamples] = useState<PrototypeSampleMeta[]>([]);
  const [resultsById, setResultsById] = useState<Record<string, PrototypeRunResult>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'DOSSIER' | 'EVIDENCE'>('DOSSIER');
  const [filter, setFilter] = useState<ProtoFilter>('ALL');
  const [loading, setLoading] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Interactive judge override state for selected sample
  const [costMult, setCostMult] = useState<number>(1.0);
  const [physProg, setPhysProg] = useState<number>(50);
  const [finSpent, setFinSpent] = useState<number>(50);
  const [incDup, setIncDup] = useState<boolean>(false);
  const [incReused, setIncReused] = useState<boolean>(false);

  const loadSamples = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchPrototypeSamples();
      setSamples(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].sampleId);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to load prototype sample projects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSamples();
  }, []);

  const handleRunAll = async () => {
    setExpanded(true);
    setLoading(true);
    setError(null);
    try {
      const all = await runAllPrototypeSamples();
      const map: Record<string, PrototypeRunResult> = {};
      all.forEach((r) => {
        map[r.sample.sampleId] = r;
      });
      setResultsById(map);
      if (!selectedId && all.length > 0) {
        setSelectedId(all[0].sample.sampleId);
      }
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'AI Verification service is offline or unavailable. Start ai-service (port 8000) to execute the 5 real engines.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRunSingle = async (sampleId: string, overrides?: PrototypeRunOverrides) => {
    setRunningId(sampleId);
    setError(null);
    try {
      const res = await runPrototypeSample(sampleId, overrides);
      setResultsById((prev) => ({ ...prev, [sampleId]: res }));
      setSelectedId(sampleId);
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          'AI Verification service unavailable. Start ai-service (port 8000) to run the 5 engines.'
      );
    } finally {
      setRunningId(null);
    }
  };

  const selectSample = (s: PrototypeSampleMeta) => {
    setSelectedId(s.sampleId);
    setCostMult(1.0);
    setPhysProg(Math.round(s.physicalProgressPct));
    setFinSpent(
      s.sanctionedAmountInr > 0
        ? Math.round((s.cumulativeExpenditureInr / s.sanctionedAmountInr) * 100)
        : 0
    );
    setIncDup(s.evidenceCondition.toLowerCase().includes('duplicate'));
    setIncReused(s.evidenceCondition.toLowerCase().includes('reused'));
  };

  const filteredSamples = useMemo(() => {
    return samples.filter((s) => {
      if (filter === 'ALL') return true;
      const run = resultsById[s.sampleId];
      const level = run?.assessment?.assessmentSummary?.priorityLevel || 'NOT_EVALUATED';
      if (filter === 'HIGH') return level === 'HIGH' || level === 'CRITICAL';
      if (filter === 'MEDIUM') return level === 'MODERATE';
      if (filter === 'LOW') return level === 'LOW';
      if (filter === 'UNASSESSED') return level === 'NOT_EVALUATED';
      return true;
    });
  }, [samples, resultsById, filter]);

  const selectedSample = samples.find((s) => s.sampleId === selectedId) || null;
  const selectedRun = selectedId ? resultsById[selectedId] : undefined;
  const summary = selectedRun?.assessment?.assessmentSummary;

  const renderEngineCell = (status?: string, score?: number | null) => {
    if (!status) return <span className="text-xs text-[#64748B]">Not run</span>;
    const badgeColor =
      status === 'EVALUATED'
        ? 'bg-[#E6F4F1] text-[#0F6E6A]'
        : status === 'INSUFFICIENT_DATA' || status === 'UNAVAILABLE'
        ? 'bg-[#FEF3C7] text-[#92400E]'
        : 'bg-[#FEE2E2] text-[#B91C1C]';
    return (
      <div className="space-y-0.5">
        <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${badgeColor}`}>
          {status}
        </span>
        {score != null && (
          <div className="font-mono text-[11px] text-[#334E68]">{Number(score).toFixed(1)}</div>
        )}
      </div>
    );
  };

  return (
    <section className="bg-white border-2 border-[#0F6E6A]/30 rounded-[10px] overflow-hidden">
      <div className="px-5 py-4 bg-[#F7F9F8] border-b border-[#D9E2E3] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FlaskConical className="h-5 w-5 text-[#0F6E6A]" />
            <h2 className="text-lg font-semibold text-[#102A43]">AI Verification Prototype</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] text-xs font-bold">
              PROTOTYPE — SYNTHETIC SAMPLE DATA
            </span>
          </div>
          <p className="text-xs text-[#486581] mt-1">
            Isolated synthetic MPLADS samples for HackFusion judges. Runs all 5 real backend/AI engines and VPS/DCI rules without writing to production data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-3.5 py-2 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#EDF2F3] text-sm font-semibold text-[#102A43]"
          >
            {expanded ? 'Hide Sample Projects' : 'Explore Sample Projects'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleRunAll}
            className="px-4 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            <span>{loading ? 'Running 5 Engines...' : 'Run All 5 AI Engines'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-5 mt-4 bg-[#FEE2E2] border border-[#B91C1C]/30 rounded-[6px] p-3 text-sm text-[#B91C1C] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {expanded && (
        <div className="p-5 space-y-5">
          {/* Priority Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL' as ProtoFilter, label: `All (${samples.length})` },
              { id: 'HIGH' as ProtoFilter, label: 'High Priority' },
              { id: 'MEDIUM' as ProtoFilter, label: 'Medium Priority' },
              { id: 'LOW' as ProtoFilter, label: 'Low Priority' },
              { id: 'UNASSESSED' as ProtoFilter, label: 'Unassessed' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1.5 rounded-[6px] text-xs font-semibold border ${
                  filter === f.id
                    ? 'bg-[#102A43] text-white border-[#102A43]'
                    : 'bg-[#F7F9F8] text-[#334E68] border-[#D9E2E3] hover:bg-[#EDF2F3]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Prototype Verification Table */}
          <div className="overflow-x-auto border border-[#D9E2E3] rounded-[8px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F9F8] border-b border-[#D9E2E3] text-[#334E68] uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 px-3">Sample Project</th>
                  <th className="py-2.5 px-2.5">Category</th>
                  <th className="py-2.5 px-2.5">Cost</th>
                  <th className="py-2.5 px-2.5">Duplicate NLP + GIS</th>
                  <th className="py-2.5 px-2.5">Delay</th>
                  <th className="py-2.5 px-2.5">Progress vs Expenditure</th>
                  <th className="py-2.5 px-2.5">Visual Evidence</th>
                  <th className="py-2.5 px-2.5">VPS</th>
                  <th className="py-2.5 px-2.5">DCI</th>
                  <th className="py-2.5 px-3">Priority</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9E2E3]">
                {filteredSamples.map((s) => {
                  const run = resultsById[s.sampleId]?.assessment;
                  const sum = run?.assessmentSummary;
                  const er = run?.engineResults;
                  const isSel = selectedId === s.sampleId;
                  return (
                    <tr
                      key={s.sampleId}
                      onClick={() => selectSample(s)}
                      className={`cursor-pointer transition-colors ${
                        isSel ? 'bg-[#E6F4F1]/40' : 'hover:bg-[#F7F9F8]'
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-mono text-[11px] text-[#0F6E6A] font-semibold">{s.sampleId}</div>
                        <div className="font-medium text-[#102A43]">{s.title}</div>
                        <div className="text-[11px] text-[#486581]">{s.district}, {s.state}</div>
                      </td>
                      <td className="py-2.5 px-2.5 font-medium text-[#334E68]">{s.category}</td>
                      <td className="py-2.5 px-2.5">{renderEngineCell(er?.costAnomaly?.status, er?.costAnomaly?.score)}</td>
                      <td className="py-2.5 px-2.5">{renderEngineCell(er?.duplicateRisk?.status, er?.duplicateRisk?.score)}</td>
                      <td className="py-2.5 px-2.5">{renderEngineCell(er?.delayRisk?.status, er?.delayRisk?.score)}</td>
                      <td className="py-2.5 px-2.5">{renderEngineCell(er?.progressSpendDivergence?.status, er?.progressSpendDivergence?.score)}</td>
                      <td className="py-2.5 px-2.5">{renderEngineCell(er?.visualEvidence?.status, er?.visualEvidence?.score)}</td>
                      <td className="py-2.5 px-2.5 font-mono font-bold text-[#102A43]">
                        {sum?.verificationPriorityScore != null ? sum.verificationPriorityScore.toFixed(1) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 font-mono text-[#0F6E6A]">
                        {sum ? `${(sum.dataCompletenessIndex * 100).toFixed(0)}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <PriorityBadge
                          level={sum?.priorityLevel || 'NOT_EVALUATED'}
                          score={sum?.verificationPriorityScore ?? null}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Interactive Selected Sample Dossier & Re-run Controls */}
          {selectedSample && (
            <div className="border border-[#D9E2E3] rounded-[10px] p-5 bg-[#F7F9F8] space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D9E2E3] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0F6E6A]">{selectedSample.workCode}</span>
                    <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] text-[10px] font-bold">
                      SYNTHETIC
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[#102A43] mt-1">{selectedSample.title}</h3>
                  <p className="text-xs text-[#486581]">
                    Sanctioned: {formatINR(selectedSample.sanctionedAmountInr)} • Expenditure: {formatINR(selectedSample.cumulativeExpenditureInr)} • Progress: {selectedSample.physicalProgressPct}%
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setViewMode('DOSSIER')}
                    className={`px-3 py-1.5 rounded-[6px] text-xs font-semibold border inline-flex items-center gap-1 ${
                      viewMode === 'DOSSIER'
                        ? 'bg-[#102A43] text-white border-[#102A43]'
                        : 'bg-white text-[#334E68] border-[#D9E2E3]'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>View AI Dossier</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('EVIDENCE')}
                    className={`px-3 py-1.5 rounded-[6px] text-xs font-semibold border inline-flex items-center gap-1 ${
                      viewMode === 'EVIDENCE'
                        ? 'bg-[#102A43] text-white border-[#102A43]'
                        : 'bg-white text-[#334E68] border-[#D9E2E3]'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>View Evidence</span>
                  </button>
                  <button
                    type="button"
                    disabled={runningId === selectedSample.sampleId}
                    onClick={() =>
                      handleRunSingle(selectedSample.sampleId, {
                        costMultiplier: costMult,
                        physicalProgressPct: physProg,
                        financialSpentPct: finSpent,
                        includeDuplicateCandidate: incDup,
                        includeReusedPhoto: incReused,
                      })
                    }
                    className="px-3.5 py-1.5 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <RotateCcw className={`h-3.5 w-3.5 ${runningId === selectedSample.sampleId ? 'animate-spin' : ''}`} />
                    <span>{runningId === selectedSample.sampleId ? 'Running...' : 'Re-run Verification'}</span>
                  </button>
                </div>
              </div>

              {/* Interactive Judge Input Controls */}
              <div className="bg-white border border-[#D9E2E3] rounded-[8px] p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[#334E68] mb-1">Cost Multiplier ({costMult.toFixed(2)}x)</label>
                  <input
                    type="range"
                    min="0.8"
                    max="2.5"
                    step="0.1"
                    value={costMult}
                    onChange={(e) => setCostMult(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#334E68] mb-1">Physical Progress ({physProg}%)</label>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={physProg}
                    onChange={(e) => setPhysProg(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#334E68] mb-1">Financial Spent ({finSpent}%)</label>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={finSpent}
                    onChange={(e) => setFinSpent(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
                <label className="flex items-center gap-2 font-medium text-[#102A43] cursor-pointer">
                  <input type="checkbox" checked={incDup} onChange={(e) => setIncDup(e.target.checked)} />
                  <span>Include NLP+GIS Duplicate</span>
                </label>
                <label className="flex items-center gap-2 font-medium text-[#102A43] cursor-pointer">
                  <input type="checkbox" checked={incReused} onChange={(e) => setIncReused(e.target.checked)} />
                  <span>Include Reused Photo</span>
                </label>
              </div>

              {viewMode === 'EVIDENCE' ? (
                <div className="bg-white border border-[#D9E2E3] rounded-[8px] p-4 space-y-2 text-sm">
                  <div className="font-semibold text-[#102A43]">Synthetic Evidence Inputs</div>
                  <div className="text-xs text-[#486581]">{selectedSample.evidenceCondition}</div>
                  <ul className="list-disc pl-5 text-xs text-[#334E68] space-y-1 pt-1">
                    {selectedSample.evidenceItems.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : !selectedRun ? (
                <div className="bg-white border border-[#D9E2E3] rounded-[8px] p-4 text-sm text-[#486581] flex items-center justify-between">
                  <span>Click <strong>Re-run Verification</strong> or <strong>Run All 5 AI Engines</strong> to compute real VPS, DCI, and all 5 engine findings.</span>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* VPS, DCI, Priority Summary */}
                  <div className="bg-white border border-[#D9E2E3] rounded-[8px] p-4 grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
                    <div>
                      <div className="text-xs text-[#486581]">Verification Priority Score (VPS)</div>
                      <div className="text-2xl font-bold text-[#102A43]">
                        {summary?.verificationPriorityScore != null ? summary.verificationPriorityScore.toFixed(1) : 'UNASSESSED'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#486581]">Data Completeness Index (DCI)</div>
                      <div className="text-2xl font-bold text-[#0F6E6A]">
                        {summary ? `${(summary.dataCompletenessIndex * 100).toFixed(0)}%` : '—'}
                      </div>
                      <div className="text-[11px] text-[#486581]">{summary?.completenessStatus}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#486581]">Assigned Priority</div>
                      <div className="mt-1">
                        <PriorityBadge level={summary?.priorityLevel || 'NOT_EVALUATED'} score={summary?.verificationPriorityScore ?? null} />
                      </div>
                    </div>
                    <div className="text-xs text-[#334E68]">
                      <strong>Reason / Governance Note:</strong> {summary?.disclaimer}
                    </div>
                  </div>

                  {/* All 5 Engine Breakdown Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    {[
                      {
                        name: '1. Cost Anomaly Detection',
                        eng: selectedRun.assessment?.engineResults?.costAnomaly,
                        fallbackDetail: 'Evaluates claimed item rates against peer group statistics.',
                        threshold: 60,
                      },
                      {
                        name: '2. Duplicate Detection (NLP + GIS)',
                        eng: selectedRun.assessment?.engineResults?.duplicateRisk,
                        fallbackDetail: 'Evaluates NLP description similarity and GIS spatial proximity.',
                        threshold: 55,
                      },
                      {
                        name: '3. Delay Prediction',
                        eng: selectedRun.assessment?.engineResults?.delayRisk,
                        fallbackDetail: 'Evaluates sanction/work-order dates, monsoon calendar, and contractor delay ratio.',
                        threshold: 60,
                      },
                      {
                        name: '4. Progress–Expenditure Consistency',
                        eng: selectedRun.assessment?.engineResults?.progressSpendDivergence,
                        fallbackDetail: 'Compares cumulative financial expenditure against reported physical progress.',
                        threshold: 50,
                      },
                      {
                        name: '5. Visual Evidence Consistency',
                        eng: selectedRun.assessment?.engineResults?.visualEvidence,
                        fallbackDetail: 'Checks pHash perceptual collisions and EXIF GPS/timestamp metadata.',
                        threshold: 40,
                      },
                    ].map((item) => {
                      const e = item.eng;
                      const score = e?.score ?? null;
                      const status = e?.status || 'UNAVAILABLE';
                      const detail = e?.confidenceNote || e?.limitations || item.fallbackDetail;
                      const evidenceRefs = e?.supportingEvidenceRefs || [];
                      const humanReview = status !== 'EVALUATED' || (score ?? 0) >= item.threshold;
                      return (
                        <div key={item.name} className="bg-white border border-[#D9E2E3] rounded-[8px] p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#102A43] flex items-center gap-1">
                              <Cpu className="h-3.5 w-3.5 text-[#0F6E6A]" />
                              {item.name}
                            </span>
                            <span className="font-mono font-semibold text-[#0F6E6A]">
                              {score != null ? Number(score).toFixed(1) : '—'}
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-[#486581]">
                            Status: {status}
                            {e?.confidence != null ? ` • Confidence: ${(e.confidence * 100).toFixed(0)}%` : ''}
                          </div>
                          <p className="text-[#334E68]">{detail}</p>
                          {evidenceRefs.length > 0 && (
                            <div className="text-[11px] font-mono text-[#486581] truncate">
                              Evidence: {evidenceRefs.join(', ')}
                            </div>
                          )}
                          <div className="text-[11px] text-[#486581] flex items-center gap-1 pt-1">
                            <CheckCircle2 className="h-3 w-3 text-[#0F6E6A]" />
                            <span>Human review required: {humanReview ? 'Yes' : 'Advisory'}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Engine-wise Contribution & Risk Drivers */}
                  {selectedRun.assessment?.explainability?.primaryRiskDrivers &&
                    selectedRun.assessment.explainability.primaryRiskDrivers.length > 0 && (
                      <div className="bg-white border border-[#D9E2E3] rounded-[8px] p-4 space-y-2 text-xs">
                        <div className="font-semibold text-[#102A43]">Engine-wise Contribution &amp; Risk Drivers</div>
                        <div className="space-y-1.5">
                          {selectedRun.assessment.explainability.primaryRiskDrivers.map((d, idx) => (
                            <div key={idx} className="flex items-start justify-between gap-3 border-b border-[#F0F4F5] pb-1.5">
                              <div>
                                <strong>{d.factor}:</strong> {d.description}
                              </div>
                              <span className="font-semibold text-[#B45309] shrink-0">{d.impact}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
