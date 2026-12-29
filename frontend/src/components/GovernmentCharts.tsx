import React from 'react';
import { BarChart3, PieChart } from 'lucide-react';
import { AnalyticsSummaryDto } from '../types/project';
import { formatINR } from './cards/FinancialSummaryCard';

interface GovernmentChartsProps {
  summary: AnalyticsSummaryDto | null;
}

export const GovernmentCharts: React.FC<GovernmentChartsProps> = ({ summary }) => {
  const risk = summary?.riskDistribution || {};
  const total = summary?.totalProjects || 0;

  const riskBuckets = [
    { label: 'CRITICAL', count: risk.CRITICAL || 0, bar: 'bg-gradient-to-r from-[#991B1B] to-[#EF4444]', text: 'text-[#B91C1C]' },
    { label: 'HIGH', count: risk.HIGH || 0, bar: 'bg-gradient-to-r from-[#B45309] to-[#F59E0B]', text: 'text-[#B45309]' },
    { label: 'MODERATE', count: risk.MODERATE || 0, bar: 'bg-gradient-to-r from-[#102A43] to-[#2563EB]', text: 'text-[#102A43]' },
    { label: 'LOW', count: risk.LOW || 0, bar: 'bg-gradient-to-r from-[#0F8B83] to-[#14B8A6]', text: 'text-[#0F8B83]' },
    { label: 'NOT EVALUATED', count: risk.NOT_EVALUATED || 0, bar: 'bg-[#829AB1]', text: 'text-[#486581]' },
  ];

  const districts = summary?.districts || [];
  const maxSanctioned = Math.max(
    1,
    ...districts.map((d) => d.totalSanctionedAmount || 0)
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Verification Priority Distribution */}
      <div className="civic-panel-3d p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#E6EDF5] pb-3">
          <h3 className="text-sm font-bold text-[#0B1729] flex items-center gap-2">
            <span className="h-7 w-7 rounded-lg bg-[#E6FAF7] text-[#0F8B83] flex items-center justify-center">
              <PieChart className="h-4 w-4" />
            </span>
            <span>Verification Priority Distribution</span>
          </h3>
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F3F6FA] border border-[#D8E2EC] text-[#486581] tabular-nums">
            Total: {total}
          </span>
        </div>

        <div className="space-y-3.5">
          {riskBuckets.map((b) => {
            const pct = total > 0 ? Math.round((b.count / total) * 100) : 0;
            return (
              <div key={b.label} className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className={`font-bold tracking-wide ${b.text}`}>{b.label}</span>
                  <span className="font-mono font-semibold text-[#102A43] tabular-nums">
                    {b.count} ({pct}%)
                  </span>
                </div>
                <div className="h-2.5 bg-[#E6EDF5] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${b.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* District-Wise Sanctioned vs Reported Expenditure */}
      <div className="civic-panel-3d p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#E6EDF5] pb-3">
          <h3 className="text-sm font-bold text-[#0B1729] flex items-center gap-2">
            <span className="h-7 w-7 rounded-lg bg-[#EBF2FA] text-[#102A43] flex items-center justify-center">
              <BarChart3 className="h-4 w-4" />
            </span>
            <span>District-Wise Sanctioned vs. Reported Expenditure</span>
          </h3>
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F3F6FA] border border-[#D8E2EC] text-[#486581] tabular-nums whitespace-nowrap shrink-0">
            {districts.length} District(s)
          </span>
        </div>

        {districts.length === 0 ? (
          <div className="text-xs text-[#486581] py-10 text-center bg-[#F3F6FA] rounded-xl border border-dashed border-[#D8E2EC]">
            No district expenditure metrics available yet.
          </div>
        ) : (
          <div className="space-y-3.5">
            {districts.slice(0, 6).map((d) => {
              const sancPct = Math.round(((d.totalSanctionedAmount || 0) / maxSanctioned) * 100);
              const expPct = Math.round(((d.totalExpenditure || 0) / maxSanctioned) * 100);
              return (
                <div key={d.district} className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0B1729] truncate">
                      {d.district} <span className="text-[#627D98] font-medium">({d.totalProjects})</span>
                    </span>
                    <span className="font-mono text-[11px] text-[#486581] shrink-0 tabular-nums">
                      {formatINR(d.totalExpenditure)} / {formatINR(d.totalSanctionedAmount)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 bg-[#E6EDF5] rounded-full overflow-hidden">
                      <div className="h-full bg-[#0B1729] rounded-full transition-all duration-500" style={{ width: `${sancPct}%` }} />
                    </div>
                    <div className="h-2 bg-[#E6EDF5] rounded-full overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-[#0F8B83] to-[#14B8A6] rounded-full transition-all duration-500" style={{ width: `${expPct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="flex items-center gap-4 pt-2 border-t border-[#E6EDF5] text-[11px] text-[#486581] font-medium">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#0B1729]" />
                <span>Sanctioned</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#0F8B83]" />
                <span>Reported Expenditure</span>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
