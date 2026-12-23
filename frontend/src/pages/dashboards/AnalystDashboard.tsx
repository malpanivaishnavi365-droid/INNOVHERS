import React, { useEffect, useState } from 'react';
import {
  Activity,
  ShieldAlert,
  Database,
  TrendingUp,
  Cpu,
  ArrowRight,
  RefreshCw,
  Filter,
  MapPin,
} from 'lucide-react';
import { MethodologyBanner } from '../../components/MethodologyBanner';
import { PriorityBadge } from '../../components/PriorityBadge';
import { CompletenessGauge } from '../../components/CompletenessGauge';
import { GovernmentCharts } from '../../components/GovernmentCharts';
import { formatINR } from '../../components/cards/FinancialSummaryCard';
import { AnalyticsSummaryDto, ProjectSummaryDto } from '../../types/project';
import { fetchAnalyticsSummary } from '../../api/analytics';
import { fetchProjects } from '../../api/projects';
import { useActiveUser } from '../../hooks/useActiveUser';

interface AnalystDashboardProps {
  onSelectProject: (projectId: string) => void;
  onNavigateToProjects: () => void;
  onNavigateToAnalytics: () => void;
}

const ENGINE_WEIGHTS = [
  { key: 'costAnomaly', label: 'Cost Anomaly', weight: '20%', focus: 'Unit-rate & cost deviations vs category baseline' },
  { key: 'duplicateRisk', label: 'Duplicate Risk', weight: '25%', focus: 'PostGIS spatial proximity & work-title similarity' },
  { key: 'delayRisk', label: 'Delay Risk', weight: '15%', focus: 'Stipulated completion lag & observation history' },
  { key: 'progressSpendDivergence', label: 'Progress–Spend', weight: '20%', focus: 'Financial expenditure vs physical progress gap' },
  { key: 'visualEvidence', label: 'Visual Evidence', weight: '20%', focus: 'EXIF metadata consistency + pHash duplicate checks' },
];

export const AnalystDashboard: React.FC<AnalystDashboardProps> = ({
  onSelectProject,
  onNavigateToProjects,
  onNavigateToAnalytics,
}) => {
  const user = useActiveUser();
  const [summary, setSummary] = useState<AnalyticsSummaryDto | null>(null);
  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const sum = await fetchAnalyticsSummary();
      setSummary(sum);
    } catch (err: any) {
      setSummary(null);
      setError(
        err?.response?.status === 403 || err?.response?.status === 401
          ? 'Access denied: State Risk Analyst authorization required.'
          : err?.response?.data?.message || 'Unable to load state-wide analytics from the backend service.'
      );
    }

    try {
      const params: Record<string, any> = { size: 8 };
      if (priorityFilter !== 'ALL') {
        params.priorityLevel = priorityFilter;
      }
      const page = await fetchProjects(params);
      setProjects(page.content);
    } catch {
      setProjects([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    window.addEventListener('nirikshan_user_changed', loadData);
    return () => window.removeEventListener('nirikshan_user_changed', loadData);
  }, [priorityFilter]);

  const highCrit = (summary?.riskDistribution?.CRITICAL || 0) + (summary?.riskDistribution?.HIGH || 0);
  const avgCompleteness =
    summary?.districts && summary.districts.length > 0
      ? summary.districts.reduce((acc, d) => acc + d.averageCompletenessIndex, 0) / summary.districts.length
      : 0;

  return (
    <div className="space-y-5">
      <MethodologyBanner />

      {/* State Risk Analyst Header */}
      <div className="bg-white border border-[#E2E8F0] border-l-4 border-l-[#0755B8] rounded p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <Activity className="h-6 w-6 text-[#0755B8] flex-shrink-0" />
          <div>
            <h2 className="text-base font-bold text-[#17365D]">
              State Risk Analyst — {user.nationwideAccess ? 'Nationwide' : user.state || 'State Scope'}
            </h2>
            <p className="text-[11px] text-[#475569]">
              Five-engine Verification Priority Score (VPS) triage, Data Completeness Index (DCI), and district monitoring
            </p>
          </div>
        </div>
        <button
          onClick={loadData}
          className="flex items-center space-x-1.5 text-xs font-semibold text-[#17365D] bg-[#F8FAFC] hover:bg-[#EFF6FF] px-3 py-1.5 rounded border border-[#CBD5E1] self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded p-4 flex items-center justify-between gap-3 text-xs text-[#B91C1C]">
          <span>{error}</span>
          <button onClick={loadData} className="px-3 py-1 bg-white border border-[#FECACA] rounded font-semibold">
            Retry
          </button>
        </div>
      )}

      {/* Analyst KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#B91C1C] rounded p-4 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#B91C1C] uppercase mb-1">
            <span>High / Critical Queue</span>
            <ShieldAlert className="h-4 w-4 text-[#B91C1C]" />
          </div>
          <div className="text-3xl font-extrabold text-[#B91C1C]">{highCrit}</div>
          <div className="text-[11px] text-[#475569] mt-1">
            Critical (≥80): {summary?.riskDistribution?.CRITICAL ?? 0} • High (60–79): {summary?.riskDistribution?.HIGH ?? 0}
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#0755B8] rounded p-4 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#17365D] uppercase mb-1">
            <span>Mean Completeness (DCI)</span>
            <Database className="h-4 w-4 text-[#0755B8]" />
          </div>
          <div className="mt-2">
            <CompletenessGauge
              value={avgCompleteness}
              status={avgCompleteness >= 0.8 ? 'COMPLETE_EVALUATION' : 'INSUFFICIENT_EVIDENCE_FIELD_VERIFICATION_RECOMMENDED'}
            />
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#E99A32] rounded p-4 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#B45309] uppercase mb-1">
            <span>Insufficient Evidence</span>
            <TrendingUp className="h-4 w-4 text-[#B45309]" />
          </div>
          <div className="text-3xl font-extrabold text-[#B45309]">
            {summary?.completenessDistribution?.INSUFFICIENT_EVIDENCE_FIELD_VERIFICATION_RECOMMENDED ?? 0}
          </div>
          <div className="text-[11px] text-[#475569] mt-1">Recommended for field verification</div>
        </div>

        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#17365D] rounded p-4 shadow-sm">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#475569] uppercase mb-1">
            <span>Scoped Portfolio</span>
            <MapPin className="h-4 w-4 text-[#17365D]" />
          </div>
          <div className="text-3xl font-extrabold text-[#1E293B]">{summary?.totalProjects ?? 0}</div>
          <div className="text-[11px] text-[#475569] mt-1">
            Across {summary?.districts?.length ?? 0} district(s) • {formatINR(summary?.totalSanctionedAmount)}
          </div>
        </div>
      </div>

      {/* Charts */}
      <GovernmentCharts summary={summary} />

      {/* Five AI Engines Breakdown Panel */}
      <div className="bg-white border border-[#E2E8F0] rounded p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
          <h3 className="text-sm font-bold text-[#17365D] flex items-center space-x-2">
            <Cpu className="h-4 w-4 text-[#0755B8]" />
            <span>Five-Engine AI Verification Weights &amp; Methodology</span>
          </h3>
          <button onClick={onNavigateToAnalytics} className="text-xs font-semibold text-[#0755B8] hover:underline flex items-center space-x-1">
            <span>District Risk Analytics</span> <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {ENGINE_WEIGHTS.map((e) => (
            <div key={e.key} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#17365D]">{e.label}</span>
                <span className="text-[11px] font-mono font-bold text-[#0755B8] bg-[#EFF6FF] px-1.5 py-0.5 rounded border border-[#BFDBFE]">
                  {e.weight}
                </span>
              </div>
              <p className="text-[11px] text-[#475569] leading-relaxed">{e.focus}</p>
            </div>
          ))}
        </div>
      </div>

      {/* State Priority Triage Table */}
      <div className="bg-white border border-[#E2E8F0] rounded p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
          <h3 className="text-sm font-bold text-[#17365D] flex items-center space-x-2">
            <Filter className="h-4 w-4 text-[#0755B8]" />
            <span>State-Wide Project Verification Triage</span>
          </h3>
          <div className="flex items-center space-x-2">
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded px-2.5 py-1.5 text-[#1E293B]"
            >
              <option value="ALL">All Priority Levels</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MODERATE">MODERATE</option>
              <option value="LOW">LOW</option>
            </select>
            <button onClick={onNavigateToProjects} className="text-xs font-semibold text-[#0755B8] hover:underline">
              All Projects →
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3">Work Code</th>
                <th className="py-2.5 px-3">Title &amp; District</th>
                <th className="py-2.5 px-2">Sanctioned</th>
                <th className="py-2.5 px-2">Progress</th>
                <th className="py-2.5 px-2">VPS Priority</th>
                <th className="py-2.5 px-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {projects.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#475569]">
                    No projects match the selected filter.
                  </td>
                </tr>
              ) : (
                projects.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0755B8]">{p.workCode}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#1E293B] line-clamp-1">{p.title}</div>
                      <div className="text-[10px] text-[#475569]">{p.district}, {p.state}</div>
                    </td>
                    <td className="py-2.5 px-2 text-[#475569]">{formatINR(p.sanctionedAmount)}</td>
                    <td className="py-2.5 px-2 font-mono">{Math.round(p.reportedPhysicalProgressPct || 0)}%</td>
                    <td className="py-2.5 px-2">
                      <PriorityBadge level={p.latestAssessment?.priorityLevel} score={p.latestAssessment?.verificationPriorityScore} />
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectProject(p.id)}
                        className="text-xs font-semibold text-[#0755B8] hover:underline"
                      >
                        Inspect →
                      </button>
                    </td>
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
