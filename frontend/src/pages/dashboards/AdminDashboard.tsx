import React, { useEffect, useState, useMemo } from 'react';
import { RefreshCw, Lock, Search } from 'lucide-react';
import { MethodologyBanner } from '../../components/MethodologyBanner';
import { PriorityBadge } from '../../components/PriorityBadge';
import { GovernmentCharts } from '../../components/GovernmentCharts';
import { PageHeader } from '../../components/ui/DesignSystem';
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
      const page = await fetchProjects({ size: 25 });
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
  const pendingVerification = summary?.riskDistribution?.NOT_EVALUATED ?? 0;

  const urgentProjects = useMemo(
    () =>
      recentProjects.filter(
        (p) =>
          p.latestAssessment?.priorityLevel === 'CRITICAL' ||
          p.latestAssessment?.priorityLevel === 'HIGH' ||
          p.status === 'DELAYED'
      ),
    [recentProjects]
  );

  const filteredProjects = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return recentProjects.slice(0, 10);
    return recentProjects
      .filter(
        (p) =>
          p.workCode?.toLowerCase().includes(q) ||
          p.title?.toLowerCase().includes(q) ||
          p.district?.toLowerCase().includes(q) ||
          p.state?.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [recentProjects, tableSearch]);

  return (
    <div className="space-y-8 text-[#102A43]">
      <MethodologyBanner />

      <PageHeader
        eyebrow="National Command Console"
        title="Ministry overview"
        description="Urgent works appear first, followed by national portfolio totals and district tables."
        actions={
          <>
            <button
              type="button"
              onClick={onNavigateToMap}
              className="px-4 py-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-sm font-semibold text-white backdrop-blur-md transition-colors"
            >
              Open GIS map
            </button>
            <button
              type="button"
              onClick={loadData}
              className="px-4 py-2 text-sm font-semibold civic-btn-futuristic inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      {accessDenied && (
        <div className="bg-white border border-[#B91C1C]/40 rounded-2xl p-4 flex items-start gap-3 text-sm text-[#B91C1C]">
          <Lock className="h-4 w-4 mt-0.5 shrink-0" />
          <div>
            <strong>Nationwide admin access required:</strong> Backend returned 403 Forbidden. Enable{' '}
            <code className="font-mono bg-[#F3F6FA] px-1 rounded">NIRIKSHAN_ADMIN_NATIONWIDE_ACCESS=true</code> if intended.
          </div>
        </div>
      )}

      {error && (
        <div className="bg-white border border-[#B91C1C]/40 rounded-2xl p-4 flex items-center justify-between gap-3 text-sm text-[#B91C1C]">
          <span>{error}</span>
          <button type="button" onClick={loadData} className="px-3 py-1.5 border border-[#D8E2EC] rounded-xl bg-white text-[#102A43]">
            Retry
          </button>
        </div>
      )}

      {/* Urgent & High-Priority Items First */}
      <section className="bg-white border border-[#D8E2EC] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D8E2EC] flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#102A43]">Urgent &amp; high-priority works</h2>
            <p className="text-sm text-[#486581]">Items flagged Critical, High, or Delayed</p>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-[#FEE2E2] text-[#B91C1C] text-sm font-medium">
            {urgentProjects.length} urgent
          </span>
        </div>

        {urgentProjects.length === 0 ? (
          <div className="p-5 text-base text-[#486581]">No urgent or delayed works in the current view.</div>
        ) : (
          <div className="divide-y divide-[#D8E2EC]">
            {urgentProjects.slice(0, 5).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProject(p.id)}
                className="w-full text-left px-5 py-3.5 hover:bg-[#F3F6FA] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="text-base font-medium text-[#102A43]">{p.title}</div>
                  <div className="text-sm text-[#486581]">
                    <span className="font-mono">{p.workCode}</span> • {p.district}, {p.state}
                  </div>
                </div>
                <PriorityBadge
                  level={p.latestAssessment?.priorityLevel}
                  score={p.latestAssessment?.verificationPriorityScore}
                />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Clean Divided Summary Strip */}
      <section className="civic-panel-3d overflow-hidden divide-y divide-[#E6EDF5] sm:divide-y-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:divide-x">
        <div className="p-5 relative">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0B1729] to-[#102A43]" />
          <div className="text-xs font-bold uppercase tracking-wider text-[#627D98]">Total projects</div>
          <div className="text-3xl font-extrabold text-[#0B1729] mt-1.5 tabular-nums">{totalProjects}</div>
        </div>
        <div className="p-5 relative">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0F8B83] to-[#14B8A6]" />
          <div className="text-xs font-bold uppercase tracking-wider text-[#627D98]">Sanctioned amount</div>
          <div className="text-3xl font-extrabold text-[#0B1729] mt-1.5 tabular-nums">{formatINR(summary?.totalSanctionedAmount)}</div>
        </div>
        <div className="p-5 relative">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#102A43] to-[#0F8B83]" />
          <div className="text-xs font-bold uppercase tracking-wider text-[#627D98]">Reported expenditure</div>
          <div className="text-3xl font-extrabold text-[#0F8B83] mt-1.5 tabular-nums">{formatINR(summary?.totalCumulativeExpenditure)}</div>
        </div>
        <div className="p-5 relative">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#B45309] to-[#F59E0B]" />
          <div className="text-xs font-bold uppercase tracking-wider text-[#627D98]">High priority / pending</div>
          <div className="text-3xl font-extrabold text-[#B45309] mt-1.5 tabular-nums">
            {highPriorityTotal} <span className="text-xs font-medium text-[#486581]">({pendingVerification} unassessed)</span>
          </div>
        </div>
      </section>

      <GovernmentCharts summary={summary} />

      {/* District Overview & Full Searchable Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#D8E2EC] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#D8E2EC] flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#102A43]">District summary</h2>
            <button type="button" onClick={onNavigateToAnalytics} className="text-sm font-medium text-[#0F8B83] hover:underline">
              Full analytics
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D8E2EC] bg-[#F3F6FA] text-sm font-semibold text-[#334E68]">
                  <th className="py-3 px-4">District</th>
                  <th className="py-3 px-3">Works</th>
                  <th className="py-3 px-3">High/Crit</th>
                  <th className="py-3 px-3">Sanctioned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E2EC] text-sm">
                {summary?.districts?.map((d) => (
                  <tr key={d.district} className="hover:bg-[#F3F6FA]">
                    <td className="py-3 px-4 font-medium text-[#102A43]">
                      {d.district} <span className="text-[#486581] font-normal">({d.state})</span>
                    </td>
                    <td className="py-3 px-3">{d.totalProjects}</td>
                    <td className="py-3 px-3 font-medium text-[#B91C1C]">{d.highRiskCount}</td>
                    <td className="py-3 px-3 text-[#486581]">{formatINR(d.totalSanctionedAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-[#D8E2EC] rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-[#D8E2EC] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#102A43]">All public works</h2>
              <button type="button" onClick={onNavigateToProjects} className="text-sm font-medium text-[#0F8B83] hover:underline">
                View all
              </button>
            </div>
            <div className="relative">
              <Search className="h-4 w-4 text-[#486581] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filter by work code, title, district, or state"
                className="w-full pl-9 pr-3 py-2 civic-input text-sm"
              />
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="p-6 text-base text-[#486581]">No matching works found.</div>
          ) : (
            <div className="divide-y divide-[#D8E2EC]">
              {filteredProjects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProject(p.id)}
                  className="w-full text-left px-5 py-3.5 hover:bg-[#F3F6FA] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-[#0F8B83] font-semibold">{p.workCode}</div>
                    <div className="text-base font-medium text-[#102A43] truncate">{p.title}</div>
                    <div className="text-sm text-[#486581]">{p.district}, {p.state}</div>
                  </div>
                  <PriorityBadge level={p.latestAssessment?.priorityLevel} score={p.latestAssessment?.verificationPriorityScore} />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
