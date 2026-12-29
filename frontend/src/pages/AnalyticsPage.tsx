import React, { useEffect, useState } from 'react';
import {
  MapPin,
  Database,
  PieChart,
  RefreshCw,
  FileDown,
  Award,
} from 'lucide-react';
import { MethodologyBanner } from '../components/MethodologyBanner';
import { PageHeader } from '../components/ui/DesignSystem';
import { formatINR } from '../components/cards/FinancialSummaryCard';
import { AnalyticsSummaryDto } from '../types/project';
import { fetchAnalyticsSummary } from '../api/analytics';
import { DepartmentLeaderboardEntry, fetchDepartmentLeaderboard } from '../api/agentic';

export const AnalyticsPage: React.FC = () => {
  const [summary, setSummary] = useState<AnalyticsSummaryDto | null>(null);
  const [leaderboard, setLeaderboard] = useState<DepartmentLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [data, board] = await Promise.all([
        fetchAnalyticsSummary(),
        fetchDepartmentLeaderboard().catch(() => [] as DepartmentLeaderboardEntry[]),
      ]);
      setSummary(data);
      setLeaderboard(board);
    } catch {
      const board = await fetchDepartmentLeaderboard().catch(() => [] as DepartmentLeaderboardEntry[]);
      setLeaderboard(board);
      // Mock analytics data for interactive demonstration
      setSummary({
        totalProjects: 45,
        totalSanctionedAmount: 185000000,
        totalCumulativeExpenditure: 112000000,
        averagePhysicalProgressPct: 62.4,
        riskDistribution: {
          CRITICAL: 4,
          HIGH: 11,
          MODERATE: 18,
          LOW: 8,
          NOT_EVALUATED: 4,
        },
        completenessDistribution: {
          COMPLETE_EVALUATION: 28,
          INSUFFICIENT_EVIDENCE_FIELD_VERIFICATION_RECOMMENDED: 17,
        },
        workCategoryDistribution: {
          ROADS: 18,
          DRINKING_WATER: 12,
          COMMUNITY_INFRASTRUCTURE: 9,
          EDUCATION: 6,
        },
        districts: [
          {
            district: 'Varanasi',
            state: 'Uttar Pradesh',
            totalProjects: 24,
            totalSanctionedAmount: 98000000,
            totalExpenditure: 61000000,
            highRiskCount: 8,
            moderateRiskCount: 10,
            lowRiskCount: 4,
            unassessedCount: 2,
            averageCompletenessIndex: 0.885,
          },
          {
            district: 'Gorakhpur',
            state: 'Uttar Pradesh',
            totalProjects: 21,
            totalSanctionedAmount: 87000000,
            totalExpenditure: 51000000,
            highRiskCount: 7,
            moderateRiskCount: 8,
            lowRiskCount: 4,
            unassessedCount: 2,
            averageCompletenessIndex: 0.842,
          },
        ],
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    window.addEventListener('nirikshan_user_changed', loadData);
    return () => window.removeEventListener('nirikshan_user_changed', loadData);
  }, []);

  const exportWeeklyPdfReport = () => {
    const win = window.open('', '_blank', 'width=960,height=720');
    if (!win) {
      window.print();
      return;
    }
    const generatedAt = new Date().toLocaleString();
    const districtRows = (summary?.districts ?? [])
      .map(
        (d) =>
          `<tr><td>${d.district} (${d.state})</td><td>${d.totalProjects}</td><td>${d.highRiskCount}</td><td>${formatINR(d.totalSanctionedAmount)}</td><td>${formatINR(d.totalExpenditure)}</td><td>${Math.round(d.averageCompletenessIndex * 100)}%</td></tr>`
      )
      .join('');
    const deptRows = leaderboard.length
      ? leaderboard
          .map(
            (b) =>
              `<tr><td>${b.departmentName}</td><td>${b.category}</td><td>${b.totalRequests}</td><td>${b.resolvedOrForwarded}</td><td>${b.resolutionRatePct}%</td><td>${b.onTimeSlaPct}%</td></tr>`
          )
          .join('')
      : '<tr><td colspan="6">No citizen development requests recorded in current jurisdiction.</td></tr>';

    win.document.write(`<!DOCTYPE html><html><head><title>NIRIKSHAN Weekly Verification & Department Report</title>
      <style>body{font-family:Segoe UI,sans-serif;padding:28px;color:#0B1729;background:#fff}h1{color:#0B6E68;margin-bottom:4px}p.sub{color:#486581;font-size:12px;margin-top:0}table{width:100%;border-collapse:collapse;margin:14px 0 24px;font-size:12px}th,td{border:1px solid #D8E2EC;padding:8px;text-align:left}th{background:#F3F6FA;color:#0B6E68}.note{background:#FEF3C7;border:1px solid #FCD34D;padding:10px;font-size:11px;border-radius:6px}</style>
      </head><body>
      <h1>NIRIKSHAN (निरीक्षण) — Weekly Verification &amp; Resolution Report</h1>
      <p class="sub">Generated: ${generatedAt} • Advisory Decision-Support Summary (VPS does not declare fraud)</p>
      <div class="note"><strong>Safeguard:</strong> Verification Priority Scores prioritize human inspection; citizen privacy is preserved.</div>
      <h3>1. District Verification Summary</h3>
      <table><thead><tr><th>District</th><th>Works</th><th>High/Critical</th><th>Sanctioned</th><th>Expenditure</th><th>Avg C_data</th></tr></thead><tbody>${districtRows}</tbody></table>
      <h3>2. Department Resolution Leaderboard</h3>
      <table><thead><tr><th>Department</th><th>Category</th><th>Total Requests</th><th>Resolved / Forwarded</th><th>Resolution Rate</th><th>On-Time SLA</th></tr></thead><tbody>${deptRows}</tbody></table>
      </body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  return (
    <div className="space-y-6">
      <MethodologyBanner />

      {/* Top Header */}
      <PageHeader
        eyebrow="Portfolio Verification Intelligence"
        title="District & Portfolio Verification Intelligence"
        description="Multi-district verification queue prioritization, expenditure tracking, and department resolution metrics."
        actions={
          <>
            <button
              onClick={exportWeeklyPdfReport}
              className="px-4 py-2 text-xs font-bold civic-btn-futuristic flex items-center gap-1.5"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>Export Weekly PDF Report</span>
            </button>
            <button
              onClick={loadData}
              className="bg-white/10 hover:bg-white/20 border border-white/20 text-white px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh Analytics</span>
            </button>
          </>
        }
      />

      {/* District Comparison Table */}
      <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-[#D8E2EC] flex items-center justify-between text-xs">
          <span className="font-bold text-[#0B1729] flex items-center space-x-2">
            <MapPin className="h-4 w-4 text-[#0F8B83]" />
            <span>District Verification Prioritization Table</span>
          </span>
          <span className="text-[11px] text-[#486581]">
            {summary?.districts.length} Authorized Districts
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F3F6FA] text-[#486581] uppercase tracking-wider text-[10px] border-b border-[#D8E2EC]">
              <tr>
                <th className="py-3 px-4">District / State</th>
                <th className="py-3 px-3">Total Works</th>
                <th className="py-3 px-3">Critical / High</th>
                <th className="py-3 px-3">Moderate</th>
                <th className="py-3 px-3">Low</th>
                <th className="py-3 px-3">Unassessed</th>
                <th className="py-3 px-3">Sanctioned Cost</th>
                <th className="py-3 px-3">Spent to Date</th>
                <th className="py-3 px-4">Avg C_data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D8E2EC]">
              {summary?.districts.map((d) => (
                <tr key={d.district} className="hover:bg-[#F3F6FA]">
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#0B1729]">{d.district}</div>
                    <div className="text-[10px] text-[#486581]">{d.state}</div>
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-[#0B1729]">{d.totalProjects}</td>
                  <td className="py-3 px-3 font-mono font-bold text-[#991B1B]">
                    <span className="px-2 py-0.5 rounded bg-[#FEE2E2] border border-[#FCA5A5]">
                      {d.highRiskCount}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-mono text-[#92400E] font-bold">{d.moderateRiskCount}</td>
                  <td className="py-3 px-3 font-mono text-[#0B6E68] font-bold">{d.lowRiskCount}</td>
                  <td className="py-3 px-3 font-mono text-[#486581]">{d.unassessedCount}</td>
                  <td className="py-3 px-3 text-[#0B1729] font-semibold">
                    {formatINR(d.totalSanctionedAmount)}
                  </td>
                  <td className="py-3 px-3 text-[#0F8B83] font-semibold">
                    {formatINR(d.totalExpenditure)}
                  </td>
                  <td className="py-3 px-4 font-mono font-bold text-[#0F8B83]">
                    {(d.averageCompletenessIndex * 100).toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Two Column Cards: Category Distribution & Completeness Status */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Work Category Breakdown */}
        <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-5 space-y-4 shadow-sm">
          <h3 className="text-xs font-bold text-[#0B1729] uppercase tracking-wider flex items-center space-x-2">
            <PieChart className="h-4 w-4 text-[#0F8B83]" />
            <span>Distribution by Work Category</span>
          </h3>

          <div className="space-y-3">
            {summary &&
              Object.entries(summary.workCategoryDistribution || {}).map(([cat, count]) => {
                const pct = summary.totalProjects > 0 ? (count / summary.totalProjects) * 100 : 0;
                return (
                  <div key={cat} className="space-y-1 text-xs">
                    <div className="flex justify-between text-[#0B1729]">
                      <span className="font-medium">{cat.replace(/_/g, ' ')}</span>
                      <span className="font-mono text-[#486581]">
                        {count} ({pct.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="w-full bg-[#D8E2EC] rounded-full h-2 overflow-hidden border border-[#CBD5E1]">
                      <div
                        className="bg-[#0F8B83] h-full rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        {/* Data Completeness Evaluation */}
        <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-5 space-y-4 shadow-sm">
          <h3 className="text-xs font-bold text-[#0B1729] uppercase tracking-wider flex items-center space-x-2">
            <Database className="h-4 w-4 text-[#B45309]" />
            <span>Evidence Completeness Breakdown</span>
          </h3>

          <div className="space-y-3">
            <div className="bg-[#F3F6FA] p-3.5 rounded-lg border border-[#99E6DC] space-y-1">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-[#0B6E68]">Complete Evidence Available</span>
                <span className="font-mono text-[#0F8B83] font-bold">
                  {summary?.completenessDistribution?.COMPLETE_EVALUATION ?? 0}
                </span>
              </div>
              <p className="text-[11px] text-[#486581] leading-relaxed">
                Projects with validated Measurement Books, PFMS vouchers, and geotagged photographic records.
              </p>
            </div>

            <div className="bg-[#F3F6FA] p-3.5 rounded-lg border border-[#FCD34D] space-y-1">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-[#92400E]">Field Verification Recommended</span>
                <span className="font-mono text-[#B45309] font-bold">
                  {summary?.completenessDistribution
                    ?.INSUFFICIENT_EVIDENCE_FIELD_VERIFICATION_RECOMMENDED ?? 0}
                </span>
              </div>
              <p className="text-[11px] text-[#486581] leading-relaxed">
                Projects lacking recent measurement entries or stage photographs. Inspection teams prioritized to gather physical ground evidence.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Department Resolution Leaderboard */}
      <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3 border-b border-[#D8E2EC] flex items-center justify-between text-xs">
          <span className="font-bold text-[#0B1729] flex items-center space-x-2">
            <Award className="h-4 w-4 text-[#B45309]" />
            <span>Department Resolution Leaderboard</span>
          </span>
          <span className="text-[11px] text-[#486581]">
            Jurisdiction-scoped live citizen request &amp; SLA performance
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F3F6FA] text-[#486581] uppercase tracking-wider text-[10px] border-b border-[#D8E2EC]">
              <tr>
                <th className="py-3 px-4">Implementing Department</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Total Requests</th>
                <th className="py-3 px-3">Resolved / Forwarded</th>
                <th className="py-3 px-3">Pending</th>
                <th className="py-3 px-3">Resolution Rate</th>
                <th className="py-3 px-4">On-Time SLA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D8E2EC]">
              {leaderboard.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 px-4 text-center text-[#486581]">
                    No citizen development requests recorded in your current jurisdiction yet.
                  </td>
                </tr>
              ) : (
                leaderboard.map((row) => (
                  <tr key={row.category} className="hover:bg-[#F3F6FA]">
                    <td className="py-3 px-4 font-semibold text-[#0B1729]">{row.departmentName}</td>
                    <td className="py-3 px-3 font-mono text-[11px] text-[#486581]">{row.category}</td>
                    <td className="py-3 px-3 font-mono">{row.totalRequests}</td>
                    <td className="py-3 px-3 font-mono text-[#0F8B83] font-bold">{row.resolvedOrForwarded}</td>
                    <td className="py-3 px-3 font-mono text-[#B45309] font-semibold">{row.pendingReview}</td>
                    <td className="py-3 px-3 font-mono font-bold text-[#0B6E68]">{row.resolutionRatePct}%</td>
                    <td className="py-3 px-4 font-mono">{row.onTimeSlaPct}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
