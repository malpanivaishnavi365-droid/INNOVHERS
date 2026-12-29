import React, { useEffect, useState } from 'react';
import { ShieldCheck, RefreshCw } from 'lucide-react';
import { fetchSanitizedObservability, SanitizedTraceItem } from '../api/agentic';
import { PageHeader } from '../components/ui/DesignSystem';

export const ObservabilityPage: React.FC = () => {
  const [traces, setTraces] = useState<SanitizedTraceItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const items = await fetchSanitizedObservability();
      setTraces(items);
    } catch {
      setTraces([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Sanitized Read-Only Agentic Observability"
        title="AI Agent Execution & Policy Trace View"
        description="Displays sanitized agent workflow traces (confidence, policy reason, duration). Personal identifiers, phone numbers, tokens, and internal VPS/DCI data are strictly redacted."
        actions={
          <button
            onClick={load}
            className="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh Traces</span>
          </button>
        }
      />

      <div className="bg-[#E6FAF7] border border-[#99E6DC] rounded-xl p-3 text-xs text-[#0B6E68] flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>Privacy Guard Active: Only sanitized trace summaries and policy outcomes are rendered.</span>
      </div>

      {loading ? (
        <div className="text-xs text-[#486581] p-6 text-center">Loading sanitized agent traces...</div>
      ) : traces.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-8 text-center text-xs text-[#486581]">
          No agent execution traces recorded in the current session yet. Run Multilingual AI Intake or AI Inspection Assistant to generate traces.
        </div>
      ) : (
        <div className="space-y-2.5">
          {traces.map((t, idx) => (
            <div key={`${t.traceId}-${idx}`} className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-4 text-xs space-y-1">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-bold text-[#0F8B83]">{t.agentName}</span>
                <span className="font-mono text-[11px] text-[#486581]">
                  {t.traceId} • {t.durationMs}ms • {t.executionResult}
                </span>
              </div>
              {t.decisionSummary && <div className="text-[#0B1729]">{t.decisionSummary}</div>}
              {t.policyReason && <div className="text-[11px] text-[#92400E]">Policy: {t.policyReason}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
