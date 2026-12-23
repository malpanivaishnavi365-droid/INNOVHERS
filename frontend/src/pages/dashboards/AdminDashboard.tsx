import React, { useEffect, useState, useMemo } from 'react';
import {
  ShieldCheck,
  FolderKanban,
  ShieldAlert,
  IndianRupee,
  TrendingUp,
  MapPin,
  ArrowRight,
  RefreshCw,
  Activity,
  Lock,
  Search,
} from 'lucide-react';
import { MethodologyBanner } from '../../components/MethodologyBanner';
import { PriorityBadge } from '../../components/PriorityBadge';
import { GovernmentCharts } from '../../components/GovernmentCharts';
import { formatINR } from '../../components/cards/FinancialSummaryCard';
import { AnalyticsSummaryDto, ProjectSummaryDto } from '../../types/project';
import { fetchAnalyticsSummary } from '../../api/analytics';
import { fetchProjects } from '../../api/projects';

interface AdminDashboardProps {
  onSelectProject: (projectId: string) => void;
  onNavigateToProjects: () => void;
  onNavigateToMap: () => void;
  onNavigateToAnalytics: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onSelectProject,
  onNavigateToProjects,
  onNavigateToMap,
  onNavigateToAnalytics,
}) => {
  const [summary, setSummary] = useState<AnalyticsSummaryDto | null>(null);
  const [recentProjects, setRecentProjects] = useState<ProjectSummaryDto[]>([]);
  const [tableSearch, setTableSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setAccessDenied(false);
    setError(null);
    try {
      const sum = await fetchAnalyticsSummary();
      setSummary(sum);
    } catch (err: any) {
      setSummary(null);
      if (err?.response?.status === 403 || err?.response?.status === 401) {
        setAccessDenied(true);
      } else {
        setError(err?.response?.data?.message || 'Unable to load national analytics from the backend service.');
      }
    }

    try {
      const page = await fetchProjects({ size: 20 });
      setRecentProjects(page.content);
    } catch {
      setRecentProjects([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    window.addEventListener('nirikshan_user_changed', loadData);
    return () => window.removeEventListener('nirikshan_user_changed', loadData);
  }, []);

  const highPriorityTotal = (summary?.riskDistribution?.CRITICAL || 0) + (summary?.riskDistribution?.HIGH || 0);
  const totalProjects = summary?.totalProjects ?? 0;
  const assessedProjects = Math.max(0, totalProjects - (summary?.riskDistribution?.NOT_EVALUATED ?? 0));
  const pendingVerification = summary?.riskDistribution?.NOT_EVALUATED ?? 0;

  const filteredProjects = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return recentProjects.slice(0, 8);
    return recentProjects
      .filter(
        (p) =>
          p.workCode?.toLowerCase().includes(q) ||
          p.title?.toLowerCase().includes(q) ||
          p.district?.toLowerCase().includes(q) ||
          p.state?.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [recentProjects, tableSearch]);

  return (
    <div className="space-y-5">
      <MethodologyBanner />

      {/* Ministry Admin Header */}
      <div className="bg-white border border-[#E2E8F0] border-l-4 border-l-[#0755B8] rounded p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <ShieldCheck className="h-6 w-6 text-[#0755B8] flex-shrink-0" />
          <div>
            <h2 className="text-base font-bold text-[#17365D]">
              Ministry Admin — Nationwide Governance Command
            </h2>
            <p className="text-[11px] text-[#475569]">
              National portfolio, cross-state expenditure, AI risk intelligence, and audit oversight
            </p>
          </div>
        </div>
        <button
          onClick={loadData}
          className="flex items-center space-x-1.5 text-xs font-semibold text-[#17365D] bg-[#F8FAFC] hover:bg-[#EFF6FF] px-3 py-1.5 rounded border border-[#CBD5E1] self-start sm:self-auto transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {accessDenied && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded p-4 flex items-start gap-3 text-xs text-[#B91C1C]">
          <Lock className="h-4 w-4 text-[#B91C1C] mt-0.5 flex-shrink-0" />
          <div>
            <strong>Fail-Closed Admin Scope Notice:</strong> Backend returned 403 Forbidden. Nationwide admin access requires explicit opt-in via{' '}
            <code className="font-mono bg-black/5 px-1 rounded">NIRIKSHAN_ADMIN_NATIONWIDE_ACCESS=true</code>.
          </div>
        </div>
      )}

      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded p-4 flex items-center justify-between gap-3 text-xs text-[#B91C1C]">
          <span>{error}</span>
          <button
            onClick={loadData}
            className="px-3 py-1 bg-white border border-[#FECACA] rounded font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {/* Structured KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#17365D] rounded p-3.5 shadow-sm">
          <div className="text-[10px] font-bold text-[#475569] uppercase tracking-wider flex items-center gap-1.5">
            <FolderKanban className="h-3.5 w-3.5 text-[#17365D]" /> Total Projects
          </div>
          <div className="text-2xl font-extrabold text-[#1E293B] mt-1">{totalProjects}</div>
          <div className="text-[10px] text-[#475569]">Nationwide portfolio</div>
        </div>

        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#0755B8] rounded p-3.5 shadow-sm">
          <div className="text-[10px] font-bold text-[#475569] uppercase tracking-wider flex items-center gap-1.5">
            <IndianRupee className="h-3.5 w-3.5 text-[#0755B8]" /> Sanctioned
          </div>
          <div className="text-lg font-extrabold text-[#17365D] mt-1">{formatINR(summary?.totalSanctionedAmount)}</div>
          <div className="text-[10px] text-[#475569]">Approved allocation</div>
        </div>

        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#15803D] rounded p-3.5 shadow-sm">
          <div className="text-[10px] font-bold text-[#475569] uppercase tracking-wider flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5 text-[#15803D]" /> Expenditure
          </div>
          <div className="text-lg font-extrabold text-[#15803D] mt-1">{formatINR(summary?.totalCumulativeExpenditure)}</div>
          <div className="text-[10px] text-[#475569]">Avg progress: {summary?.averagePhysicalProgressPct?.toFixed(1) ?? 0}%</div>
        </div>

        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#E99A32] rounded p-3.5 shadow-sm">
          <div className="text-[10px] font-bold text-[#475569] uppercase tracking-wider flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-[#B45309]" /> Pending AI
          </div>
          <div className="text-2xl font-extrabold text-[#B45309] mt-1">{pendingVerification}</div>
          <div className="text-[10px] text-[#475569]">Assessed: {assessedProjects}</div>
        </div>

        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#B91C1C] rounded p-3.5 shadow-sm">
          <div className="text-[10px] font-bold text-[#B91C1C] uppercase tracking-wider flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-[#B91C1C]" /> High VPS
          </div>
          <div className="text-2xl font-extrabold text-[#B91C1C] mt-1">{highPriorityTotal}</div>
          <div className="text-[10px] text-[#B91C1C]">High / Critical priority</div>
        </div>

        <div className="bg-white border border-[#E2E8F0] border-t-2 border-t-[#0755B8] rounded p-3.5 shadow-sm">
          <div className="text-[10px] font-bold text-[#475569] uppercase tracking-wider flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-[#0755B8]" /> Districts
          </div>
          <div className="text-2xl font-extrabold text-[#1E293B] mt-1">{summary?.districts?.length ?? 0}</div>
          <div className="text-[10px] text-[#475569]">Active jurisdictions</div>
        </div>
      </div>

      {/* Data Visualizations */}
      <GovernmentCharts summary={summary} />

      {/* Operational Tables: District Overview & Searchable Project Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E2E8F0] rounded p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <h3 className="text-sm font-bold text-[#17365D] flex items-center space-x-2">
              <MapPin className="h-4 w-4 text-[#0755B8]" />
              <span>All-District Supervision Overview</span>
            </h3>
            <button onClick={onNavigateToAnalytics} className="text-xs text-[#0755B8] hover:underline flex items-center space-x-1 font-semibold">
              <span>Full Analytics</span> <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3">District</th>
                  <th className="py-2.5 px-2">Projects</th>
                  <th className="py-2.5 px-2">High/Crit</th>
                  <th className="py-2.5 px-2">Unassessed</th>
                  <th className="py-2.5 px-2">Sanctioned</th>
                  <th className="py-2.5 px-2">DCI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {summary?.districts?.map((d) => (
                  <tr key={d.district} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-semibold text-[#1E293B]">
                      <div>{d.district}</div>
                      <div className="text-[10px] text-[#475569]">{d.state}</div>
                    </td>
                    <td className="py-2.5 px-2 font-mono">{d.totalProjects}</td>
                    <td className="py-2.5 px-2 font-mono text-[#B91C1C] font-bold">{d.highRiskCount}</td>
                    <td className="py-2.5 px-2 font-mono text-[#B45309]">{d.unassessedCount}</td>
                    <td className="py-2.5 px-2 text-[#475569]">{formatINR(d.totalSanctionedAmount)}</td>
                    <td className="py-2.5 px-2 font-mono text-[#0755B8] font-semibold">{(d.averageCompletenessIndex * 100).toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
            <h3 className="text-sm font-bold text-[#17365D] flex items-center space-x-2">
              <ShieldAlert className="h-4 w-4 text-[#B91C1C]" />
              <span>Operational Projects &amp; Verification Queue</span>
            </h3>
            <button onClick={onNavigateToProjects} className="text-xs text-[#0755B8] hover:underline flex items-center space-x-1 font-semibold">
              <span>All Projects</span> <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-2.5" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Filter by work code, title, district or state..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded focus:outline-none focus:border-[#0755B8]"
            />
          </div>
          {filteredProjects.length === 0 ? (
            <div className="text-xs text-[#475569] py-8 text-center bg-[#F8FAFC] rounded border border-[#E2E8F0]">
              No matching projects found.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredProjects.map((p) => (
                <div
                  key={p.id}
                  onClick={() => onSelectProject(p.id)}
                  className="bg-[#F8FAFC] hover:bg-[#EFF6FF] p-3 rounded border border-[#E2E8F0] hover:border-[#93C5FD] transition cursor-pointer flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-[#0755B8] font-bold">{p.workCode}</div>
                    <div className="text-xs text-[#1E293B] line-clamp-1 font-semibold">{p.title}</div>
                    <div className="text-[10px] text-[#475569]">{p.district}, {p.state}</div>
                  </div>
                  <PriorityBadge level={p.latestAssessment?.priorityLevel} score={p.latestAssessment?.verificationPriorityScore} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Admin Modules */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button onClick={onNavigateToProjects} className="bg-white border border-[#E2E8F0] rounded p-4 hover:border-[#0755B8] hover:bg-[#F8FAFC] transition text-left group shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-[#17365D] group-hover:text-[#0755B8]">Project Dossiers &amp; AI Engines</div>
              <div className="text-[11px] text-[#475569] mt-0.5">Inspect financials, MBs, bills &amp; trigger 5-engine runs</div>
            </div>
            <ArrowRight className="h-5 w-5 text-[#64748B] group-hover:text-[#0755B8]" />
          </div>
        </button>
        <button onClick={onNavigateToMap} className="bg-white border border-[#E2E8F0] rounded p-4 hover:border-[#0755B8] hover:bg-[#F8FAFC] transition text-left group shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-[#17365D] group-hover:text-[#0755B8]">GIS Map &amp; Proximity</div>
              <div className="text-[11px] text-[#475569] mt-0.5">Nationwide geospatial project distribution</div>
            </div>
            <ArrowRight className="h-5 w-5 text-[#64748B] group-hover:text-[#0755B8]" />
          </div>
        </button>
        <button onClick={onNavigateToAnalytics} className="bg-white border border-[#E2E8F0] rounded p-4 hover:border-[#0755B8] hover:bg-[#F8FAFC] transition text-left group shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-bold text-[#17365D] group-hover:text-[#0755B8]">District Risk Analytics</div>
              <div className="text-[11px] text-[#475569] mt-0.5">Cross-district risk &amp; completeness benchmarking</div>
            </div>
            <ArrowRight className="h-5 w-5 text-[#64748B] group-hover:text-[#0755B8]" />
          </div>
        </button>
      </div>
    </div>
  );
};
