import React, { useEffect, useState, useMemo } from 'react';
import { RefreshCw, Lock, Search, ArrowRight, ShieldAlert, Cpu, MapPin, BarChart3, FolderKanban } from 'lucide-react';
import { MethodologyBanner } from '../../components/MethodologyBanner';
import { PriorityBadge } from '../../components/PriorityBadge';
import { GovernmentCharts } from '../../components/GovernmentCharts';
import { PrototypeVerificationPanel } from '../../components/PrototypeVerificationPanel';
import { formatINR } from '../../components/cards/FinancialSummaryCard';
import { AnalyticsSummaryDto, ProjectSummaryDto } from '../../types/project';
import { fetchAnalyticsSummary } from '../../api/analytics';
import { fetchProjects } from '../../api/projects';

type PriorityFilter = 'ALL' | 'HIGH_CRIT' | 'MEDIUM' | 'LOW' | 'NOT_EVALUATED';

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
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('ALL');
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
  const mediumPriorityTotal = summary?.riskDistribution?.MODERATE || summary?.riskDistribution?.MEDIUM || 0;
  const lowPriorityTotal = summary?.riskDistribution?.LOW || 0;
  const totalProjects = summary?.totalProjects ?? 0;
  const pendingVerification = summary?.riskDistribution?.NOT_EVALUATED ?? 0;
  const assessedProjects = Math.max(0, totalProjects - pendingVerification);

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
    return recentProjects
      .filter((p) => {
        const level = p.latestAssessment?.priorityLevel || 'NOT_EVALUATED';
        if (priorityFilter === 'HIGH_CRIT' && level !== 'HIGH' && level !== 'CRITICAL') return false;
        if (priorityFilter === 'MEDIUM' && level !== 'MODERATE') return false;
        if (priorityFilter === 'LOW' && level !== 'LOW') return false;
        if (priorityFilter === 'NOT_EVALUATED' && level !== 'NOT_EVALUATED') return false;
        if (!q) return true;
        return (
          p.workCode?.toLowerCase().includes(q) ||
          p.title?.toLowerCase().includes(q) ||
          p.district?.toLowerCase().includes(q) ||
          p.state?.toLowerCase().includes(q)
        );
      })
      .slice(0, 10);
  }, [recentProjects, tableSearch, priorityFilter]);

  return (
    <div className="space-y-8 text-[#102A43]">
      <MethodologyBanner />

      <div className="border-b border-[#D9E2E3] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#102A43]">Ministry overview</h1>
          <p className="text-base text-[#334E68] mt-1">
            Urgent works appear first, followed by national portfolio totals and district tables.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onNavigateToMap}
            className="px-3.5 py-2 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-sm font-medium text-[#102A43]"
          >
            Open GIS map
          </button>
          <button
            type="button"
            onClick={loadData}
            className="px-4 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {accessDenied && (
        <div className="bg-white border border-[#B91C1C]/40 rounded-[10px] p-4 flex items-start gap-3 text-sm text-[#B91C1C]">
          <Lock className="h-4 w-4 mt-0.5 shrink-0" />
          <div>
            <strong>Nationwide admin access required:</strong> Backend returned 403 Forbidden. Enable{' '}
            <code className="font-mono bg-[#F7F9F8] px-1 rounded">NIRIKSHAN_ADMIN_NATIONWIDE_ACCESS=true</code> if intended.
          </div>
        </div>
      )}

      {error && (
        <div className="bg-white border border-[#B91C1C]/40 rounded-[10px] p-4 flex items-center justify-between gap-3 text-sm text-[#B91C1C]">
          <span>{error}</span>
          <button type="button" onClick={loadData} className="px-3 py-1.5 border border-[#D9E2E3] rounded-[6px] bg-white text-[#102A43]">
            Retry
          </button>
        </div>
      )}

      {/* Urgent & High-Priority Items First */}
      <section className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D9E2E3] flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#102A43]">Urgent &amp; high-priority works</h2>
            <p className="text-sm text-[#486581]">Items flagged Critical, High, or Delayed</p>
          </div>
          <span className="px-2.5 py-1 rounded-[6px] bg-[#FEE2E2] text-[#B91C1C] text-sm font-medium">
            {urgentProjects.length} urgent
          </span>
        </div>

        {urgentProjects.length === 0 ? (
          <div className="p-5 text-base text-[#486581]">No urgent or delayed works in the current view.</div>
        ) : (
          <div className="divide-y divide-[#D9E2E3]">
            {urgentProjects.slice(0, 5).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProject(p.id)}
                className="w-full text-left px-5 py-3.5 hover:bg-[#F7F9F8] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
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

      {/* 6-Card Ministry Governance & AI Summary Strip */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#486581]">Total works</div>
          <div className="text-2xl font-semibold text-[#102A43] mt-1">{totalProjects}</div>
          <div className="text-xs text-[#486581] mt-0.5">Assessed: {assessedProjects}</div>
        </div>
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#486581]">Sanctioned</div>
          <div className="text-lg font-semibold text-[#102A43] mt-1">{formatINR(summary?.totalSanctionedAmount)}</div>
          <div className="text-xs text-[#486581] mt-0.5">Approved portfolio</div>
        </div>
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#486581]">Expenditure</div>
          <div className="text-lg font-semibold text-[#0F6E6A] mt-1">{formatINR(summary?.totalCumulativeExpenditure)}</div>
          <div className="text-xs text-[#486581] mt-0.5">
            Avg progress: {summary?.averagePhysicalProgressPct?.toFixed(1) ?? '0.0'}%
          </div>
        </div>
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#486581]">High / Crit VPS</div>
          <div className="text-2xl font-semibold text-[#B91C1C] mt-1">{highPriorityTotal}</div>
          <div className="text-xs text-[#486581] mt-0.5">Verification priority</div>
        </div>
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#486581]">Pending AI</div>
          <div className="text-2xl font-semibold text-[#B45309] mt-1">{pendingVerification}</div>
          <div className="text-xs text-[#486581] mt-0.5">Unassessed works</div>
        </div>
        <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#486581]">Jurisdictions</div>
          <div className="text-2xl font-semibold text-[#102A43] mt-1">{summary?.districts?.length ?? 0}</div>
          <div className="text-xs text-[#486581] mt-0.5">Active districts</div>
        </div>
      </section>

      {/* 5-Engine Priority Classification & AI Decision Support */}
      <section className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#102A43] flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#0F6E6A]" />
              <span>5-Engine Risk Prioritisation (VPS &amp; DCI)</span>
            </h2>
            <p className="text-xs text-[#486581] mt-0.5">
              Cost Anomaly • NLP+GIS Duplicate Detection • Delay Prediction • Progress–Expenditure Consistency • Visual Evidence.
              VPS indicates verification priority (not probability of fraud); DCI indicates data completeness.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToProjects}
            className="text-sm font-medium text-[#0F6E6A] hover:underline inline-flex items-center gap-1"
          >
            <span>Open Dossiers &amp; Run 5 Engines</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ALL' as PriorityFilter, label: `All (${totalProjects})`, activeClass: 'bg-[#102A43] text-white border-[#102A43]' },
            { id: 'HIGH_CRIT' as PriorityFilter, label: `High / Critical (${highPriorityTotal})`, activeClass: 'bg-[#B91C1C] text-white border-[#B91C1C]' },
            { id: 'MEDIUM' as PriorityFilter, label: `Medium (${mediumPriorityTotal})`, activeClass: 'bg-[#B45309] text-white border-[#B45309]' },
            { id: 'LOW' as PriorityFilter, label: `Low (${lowPriorityTotal})`, activeClass: 'bg-[#0F6E6A] text-white border-[#0F6E6A]' },
            { id: 'NOT_EVALUATED' as PriorityFilter, label: `Unassessed (${pendingVerification})`, activeClass: 'bg-[#486581] text-white border-[#486581]' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setPriorityFilter(pill.id)}
              className={`px-3 py-1.5 rounded-[6px] text-xs font-semibold border transition-colors ${
                priorityFilter === pill.id
                  ? pill.activeClass
                  : 'bg-[#F7F9F8] text-[#334E68] border-[#D9E2E3] hover:bg-[#EDF2F3]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </section>

      <GovernmentCharts summary={summary} />

      {/* HackFusion Judge Prototype / Demo Mode for 5 AI Engines */}
      <PrototypeVerificationPanel />

      {/* District Overview & Full Searchable Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#D9E2E3] flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[#102A43]">All-district supervision overview</h2>
            <button type="button" onClick={onNavigateToAnalytics} className="text-sm font-medium text-[#0F6E6A] hover:underline">
              Full analytics
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#D9E2E3] bg-[#F7F9F8] text-xs font-semibold uppercase tracking-wider text-[#334E68]">
                  <th className="py-3 px-4">District</th>
                  <th className="py-3 px-2.5">Works</th>
                  <th className="py-3 px-2.5">High/Crit</th>
                  <th className="py-3 px-2.5">Unassessed</th>
                  <th className="py-3 px-2.5">Sanctioned</th>
                  <th className="py-3 px-2.5">Avg DCI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9E2E3] text-sm">
                {summary?.districts?.map((d) => (
                  <tr key={d.district} className="hover:bg-[#F7F9F8]">
                    <td className="py-3 px-4 font-medium text-[#102A43]">
                      {d.district} <span className="text-[#486581] font-normal">({d.state})</span>
                    </td>
                    <td className="py-3 px-2.5 font-mono">{d.totalProjects}</td>
                    <td className="py-3 px-2.5 font-mono font-medium text-[#B91C1C]">{d.highRiskCount}</td>
                    <td className="py-3 px-2.5 font-mono text-[#B45309]">{d.unassessedCount}</td>
                    <td className="py-3 px-2.5 text-[#486581]">{formatINR(d.totalSanctionedAmount)}</td>
                    <td className="py-3 px-2.5 font-mono font-semibold text-[#0F6E6A]">
                      {(d.averageCompletenessIndex * 100).toFixed(0)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
          <div className="p-5 border-b border-[#D9E2E3] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#102A43] flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#B91C1C]" />
                <span>Operational works &amp; dossier queue</span>
              </h2>
              <button type="button" onClick={onNavigateToProjects} className="text-sm font-medium text-[#0F6E6A] hover:underline">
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
            <div className="p-6 text-base text-[#486581]">No matching works found for this filter.</div>
          ) : (
            <div className="divide-y divide-[#D9E2E3]">
              {filteredProjects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectProject(p.id)}
                  className="w-full text-left px-5 py-3.5 hover:bg-[#F7F9F8] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-[#0F6E6A] font-semibold">{p.workCode}</div>
                    <div className="text-base font-medium text-[#102A43] truncate">{p.title}</div>
                    <div className="text-xs text-[#486581] flex flex-wrap items-center gap-2 mt-0.5">
                      <span>{p.district}, {p.state}</span>
                      {p.latestAssessment?.dataCompletenessIndex != null && (
                        <span className="font-mono text-[#0F6E6A]">
                          • DCI {(p.latestAssessment.dataCompletenessIndex * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <PriorityBadge level={p.latestAssessment?.priorityLevel} score={p.latestAssessment?.verificationPriorityScore} />
                    <ArrowRight className="h-4 w-4 text-[#486581]" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Quick Admin Modules */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={onNavigateToProjects}
          className="bg-white border border-[#D9E2E3] rounded-[10px] p-4 hover:border-[#0F6E6A] hover:bg-[#F7F9F8] transition text-left flex items-center justify-between gap-3"
        >
          <div>
            <div className="text-sm font-semibold text-[#102A43] flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-[#0F6E6A]" />
              <span>Project Dossiers &amp; 5 AI Engines</span>
            </div>
            <div className="text-xs text-[#486581] mt-1">
              Inspect financials, MBs, bills &amp; trigger 5-engine verification runs
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#486581] shrink-0" />
        </button>
        <button
          type="button"
          onClick={onNavigateToMap}
          className="bg-white border border-[#D9E2E3] rounded-[10px] p-4 hover:border-[#0F6E6A] hover:bg-[#F7F9F8] transition text-left flex items-center justify-between gap-3"
        >
          <div>
            <div className="text-sm font-semibold text-[#102A43] flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#0F6E6A]" />
              <span>GIS Map &amp; Spatial Proximity</span>
            </div>
            <div className="text-xs text-[#486581] mt-1">
              Nationwide geospatial work distribution &amp; NLP+GIS duplicate clusters
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#486581] shrink-0" />
        </button>
        <button
          type="button"
          onClick={onNavigateToAnalytics}
          className="bg-white border border-[#D9E2E3] rounded-[10px] p-4 hover:border-[#0F6E6A] hover:bg-[#F7F9F8] transition text-left flex items-center justify-between gap-3"
        >
          <div>
            <div className="text-sm font-semibold text-[#102A43] flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#0F6E6A]" />
              <span>District Risk &amp; DCI Analytics</span>
            </div>
            <div className="text-xs text-[#486581] mt-1">
              Cross-district risk &amp; data completeness benchmarking
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-[#486581] shrink-0" />
        </button>
      </section>
    </div>
  );
};
