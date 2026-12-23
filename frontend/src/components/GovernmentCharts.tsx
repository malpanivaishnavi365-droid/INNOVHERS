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
    { label: 'CRITICAL', count: risk.CRITICAL || 0, bar: 'bg-[#B91C1C]', text: 'text-[#B91C1C]' },
    { label: 'HIGH', count: risk.HIGH || 0, bar: 'bg-[#E99A32]', text: 'text-[#B45309]' },
    { label: 'MODERATE', count: risk.MODERATE || 0, bar: 'bg-[#0755B8]', text: 'text-[#0755B8]' },
    { label: 'LOW', count: risk.LOW || 0, bar: 'bg-[#15803D]', text: 'text-[#15803D]' },
    { label: 'NOT EVALUATED', count: risk.NOT_EVALUATED || 0, bar: 'bg-[#64748B]', text: 'text-[#475569]' },
  ];

  const districts = summary?.districts || [];
  const maxSanctioned = Math.max(
    1,
    ...districts.map((d) => d.totalSanctionedAmount || 0)
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Verification Priority Distribution */}
      <div className="bg-white border border-[#E2E8F0] rounded p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
          <h3 className="text-sm font-bold text-[#17365D] flex items-center space-x-2">
            <PieChart className="h-4 w-4 text-[#0755B8]" />
            <span>Verification Priority Distribution</span>
          </h3>
          <span className="text-[11px] text-[#475569]">Total: {total}</span>
        </div>

        <div className="space-y-3">
          {riskBuckets.map((b) => {
            const pct = total > 0 ? Math.round((b.count / total) * 100) : 0;
            return (
              <div key={b.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className={`font-semibold ${b.text}`}>{b.label}</span>
                  <span className="font-mono text-[#334155]">
                    {b.count} ({pct}%)
                  </span>
                </div>
                <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                  <div className={`h-full ${b.bar}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* District-Wise Sanctioned vs Reported Expenditure */}
      <div className="bg-white border border-[#E2E8F0] rounded p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
          <h3 className="text-sm font-bold text-[#17365D] flex items-center space-x-2">
            <BarChart3 className="h-4 w-4 text-[#0755B8]" />
            <span>District-Wise Sanctioned vs. Reported Expenditure</span>
          </h3>
          <span className="text-[11px] text-[#475569]">{districts.length} District(s)</span>
        </div>

        {districts.length === 0 ? (
          <div className="text-xs text-[#475569] py-8 text-center bg-[#F8FAFC] rounded border border-[#E2E8F0]">
            No district expenditure metrics available yet.
          </div>
        ) : (
          <div className="space-y-3">
            {districts.slice(0, 6).map((d) => {
              const sancPct = Math.round(((d.totalSanctionedAmount || 0) / maxSanctioned) * 100);
              const expPct = Math.round(((d.totalExpenditure || 0) / maxSanctioned) * 100);
              return (
                <div key={d.district} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#1E293B] truncate">
                      {d.district} ({d.totalProjects})
                    </span>
                    <span className="font-mono text-[11px] text-[#475569] shrink-0">
                      {formatINR(d.totalExpenditure)} / {formatINR(d.totalSanctionedAmount)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div className="h-full bg-[#17365D]" style={{ width: `${sancPct}%` }} />
                    </div>
                    <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div className="h-full bg-[#0755B8]" style={{ width: `${expPct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="flex items-center space-x-4 pt-1 text-[10px] text-[#475569]">
              <span className="inline-flex items-center space-x-1">
                <span className="h-2 w-2 rounded-sm bg-[#17365D]" />
                <span>Sanctioned</span>
              </span>
              <span className="inline-flex items-center space-x-1">
                <span className="h-2 w-2 rounded-sm bg-[#0755B8]" />
                <span>Reported Expenditure</span>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
