import React, { useEffect, useState } from 'react';
import { fetchSanitizedObservability, SanitizedTraceItem } from '../api/agentic';
import { PageHeader } from '../components/ui/DesignSystem';

export const NyayaLensPage: React.FC = () => {
  const [traces, setTraces] = useState<SanitizedTraceItem[]>([]);
  const [selectedTrace, setSelectedTrace] = useState<SanitizedTraceItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchSanitizedObservability()
      .then((list) => {
        if (!active) return;
        const items = list || [];
        setTraces(items);
        if (items.length > 0) setSelectedTrace(items[0]);
      })
      .catch(() => {
        if (active) setError('Unable to load decision records from the server.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const isHumanReviewed = (t: SanitizedTraceItem) =>
    t.executionResult.includes('HUMAN') || (t.policyReason || '').toLowerCase().includes('human');

  return (
    <div className="space-y-8 text-[#102A43]">
      <PageHeader
        eyebrow="Explainability & Decision Audit"
        title="NyayaLens"
        description="Why this decision? See the decision, the reason, the rule used, and whether a human reviewed it."
      />

      {error && (
        <div className="bg-white border border-[#B91C1C]/40 rounded-2xl p-4 text-base text-[#B91C1C]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-[#D8E2EC] rounded-2xl p-6 text-base text-[#486581]">
          Loading decision records...
        </div>
      ) : traces.length === 0 ? (
        <div className="bg-white border border-[#D8E2EC] rounded-2xl p-8 text-base text-[#486581]">
          No AI decisions have been recorded yet. Submit a complaint to see the decision trail here.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Selected decision explanation */}
          <div className="lg:col-span-5 bg-white border border-[#D8E2EC] rounded-2xl p-5 space-y-4">
            <h2 className="text-lg font-semibold text-[#102A43] border-b border-[#D8E2EC] pb-3">
              Why this decision?
            </h2>

            {selectedTrace && (
              <dl className="divide-y divide-[#D8E2EC] text-base">
                <div className="py-3">
                  <dt className="text-sm text-[#486581]">The decision</dt>
                  <dd className="font-semibold text-[#102A43] mt-1">{selectedTrace.executionResult}</dd>
                </div>
                <div className="py-3">
                  <dt className="text-sm text-[#486581]">The reason</dt>
                  <dd className="text-[#102A43] mt-1">
                    {selectedTrace.decisionSummary || selectedTrace.policyReason || 'Processed using standard rules.'}
                  </dd>
                </div>
                <div className="py-3">
                  <dt className="text-sm text-[#486581]">The rule used</dt>
                  <dd className="text-[#102A43] mt-1">
                    {selectedTrace.policyReason || `${selectedTrace.agentName} (${selectedTrace.actorType})`}
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-sm text-[#486581]">Human review</dt>
                  <dd>
                    <span
                      className={`px-2.5 py-1 rounded-xl text-sm font-medium ${
                        isHumanReviewed(selectedTrace)
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : 'bg-[#F3F6FA] text-[#0F8B83] border border-[#D8E2EC]'
                      }`}
                    >
                      {isHumanReviewed(selectedTrace) ? 'Sent to human reviewer' : 'Standard routing'}
                    </span>
                  </dd>
                </div>
                <div className="py-3 flex items-center justify-between gap-4 text-sm">
                  <dt className="text-[#486581]">Confidence</dt>
                  <dd className="font-medium text-[#102A43]">{Math.round((selectedTrace.confidence || 0) * 100)}%</dd>
                </div>
              </dl>
            )}
          </div>

          {/* Full list/table of decisions */}
          <div className="lg:col-span-7 bg-white border border-[#D8E2EC] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#D8E2EC]">
              <h2 className="text-lg font-semibold text-[#102A43]">Recent system decisions</h2>
              <p className="text-sm text-[#486581]">Select any row to read the full explanation</p>
            </div>

            <div className="divide-y divide-[#D8E2EC]">
              {traces.map((t) => {
                const active = selectedTrace?.traceId === t.traceId && selectedTrace?.executedAt === t.executedAt;
                return (
                  <button
                    key={`${t.traceId}-${t.executedAt}-${t.agentName}`}
                    type="button"
                    onClick={() => setSelectedTrace(t)}
                    className={`w-full text-left px-5 py-3.5 transition-colors ${
                      active ? 'bg-[#F3F6FA] border-l-4 border-l-[#0F8B83]' : 'hover:bg-[#F3F6FA]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-base font-medium text-[#102A43]">{t.agentName}</span>
                      <span className="text-sm text-[#486581]">{new Date(t.executedAt).toLocaleString()}</span>
                    </div>
                    <div className="text-sm text-[#334E68] mt-1">
                      {t.decisionSummary || t.executionResult} • {Math.round((t.confidence || 0) * 100)}% confidence
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
