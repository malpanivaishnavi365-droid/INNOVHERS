import React, { useEffect, useState, useMemo } from 'react';
import { Search, RefreshCw, AlertCircle } from 'lucide-react';
import { formatINR } from '../../components/cards/FinancialSummaryCard';
import {
  PublicProjectDetailDto,
  calculateCategoryStats,
  fetchPublicProjectsList,
} from '../../data/publicProjects';
import { Citizen3DExperience } from '../../components/Citizen3DExperience';

interface GuestDashboardProps {
  onNavigateToMap: () => void;
  onNavigateToListing: (category?: string, searchTerm?: string, statusFilter?: string) => void;
  onSelectProject?: (projectId: string) => void;
  onNavigateToJanAavashyakta?: () => void;
  onNavigateToTrack?: () => void;
}

interface DistrictStat {
  district: string;
  state: string;
  totalProjects: number;
  totalExpenditure: number;
}

export const GuestDashboard: React.FC<GuestDashboardProps> = ({
  onNavigateToMap,
  onNavigateToListing,
  onSelectProject,
  onNavigateToJanAavashyakta,
  onNavigateToTrack,
}) => {
  const [projects, setProjects] = useState<PublicProjectDetailDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPublicProjectsList();
      const uniqueMap = new Map<string, PublicProjectDetailDto>();
      data.forEach((p) => {
        if (p && p.id && !uniqueMap.has(p.id)) uniqueMap.set(p.id, p);
      });
      setProjects(Array.from(uniqueMap.values()));
    } catch {
      setError('Unable to load public project records from the server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const categoryStats = useMemo(() => calculateCategoryStats(projects), [projects]);

  const completedWorksCount = useMemo(
    () =>
      projects.filter(
        (p) => p.status?.toUpperCase() === 'COMPLETED' || (p.reportedPhysicalProgressPct ?? 0) >= 100
      ).length,
    [projects]
  );

  const ongoingWorksCount = useMemo(
    () => Math.max(0, projects.length - completedWorksCount),
    [projects.length, completedWorksCount]
  );

  const totalExpenditure = useMemo(
    () => projects.reduce((acc, p) => acc + (p.cumulativeExpenditure || 0), 0),
    [projects]
  );

  const districtStats: DistrictStat[] = useMemo(() => {
    const map = new Map<string, DistrictStat>();
    projects.forEach((p) => {
      const dist = p.district || 'Unassigned';
      const st = p.state || 'India';
      const existing = map.get(dist);
      if (existing) {
        existing.totalProjects += 1;
        existing.totalExpenditure += p.cumulativeExpenditure || 0;
      } else {
        map.set(dist, {
          district: dist,
          state: st,
          totalProjects: 1,
          totalExpenditure: p.cumulativeExpenditure || 0,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.totalProjects - a.totalProjects);
  }, [projects]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigateToListing(undefined, searchInput.trim());
  };

  const categories = [
    { id: 'DRINKING_WATER', name: 'Drinking water', count: categoryStats.DRINKING_WATER },
    { id: 'ROADS', name: 'Roads and drains', count: categoryStats.ROADS },
    { id: 'HEALTH', name: 'Health clinics', count: categoryStats.HEALTH },
    { id: 'EDUCATION', name: 'Schools and education', count: categoryStats.EDUCATION },
    { id: 'OTHER', name: 'Other public works', count: categoryStats.OTHER },
  ];

  const featuredProjects = projects.slice(0, 8);

  return (
    <div className="bg-[#F7F9F8] text-[#102A43]">
      {/* Hero section with existing photographic banner */}
      <section className="relative overflow-hidden bg-[#102A43] border-b border-[#D9E2E3]">
        <img
          src="/images/nirikshan-hero.jpg"
          alt="Indian rural public infrastructure development"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-[#102A43]/80" />

        <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 py-12 md:py-16">
          <div className="max-w-2xl space-y-4">
            <p className="text-sm font-medium text-[#68B8AE]">
              Public grievance redressal and works transparency
            </p>
            <h1 className="text-3xl md:text-4xl font-semibold text-white leading-tight">
              Report a local problem, follow every step, and check public works in your area.
            </h1>
            <p className="text-base text-[#E8EEEF] leading-relaxed">
              Speak or type in Marathi, Hindi, or English. Your complaint is checked, sent to the right department officer, and kept open until you confirm it is solved.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateToJanAavashyakta?.()}
                className="px-5 py-3 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-base font-semibold transition-colors"
              >
                Report a problem
              </button>
              <button
                type="button"
                onClick={() => onNavigateToTrack?.()}
                className="px-5 py-3 rounded-[6px] bg-white hover:bg-[#F7F9F8] text-[#102A43] border border-[#D9E2E3] text-base font-medium transition-colors"
              >
                Track my complaint
              </button>
            </div>
          </div>

          <form onSubmit={handleSearchSubmit} className="mt-8 max-w-2xl">
            <label htmlFor="home-project-search" className="block text-sm font-medium text-[#E8EEEF] mb-2">
              Search approved public works
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-[#486581] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="home-project-search"
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search by project, village, district, or work code"
                  className="w-full pl-10 pr-3 py-2.5 rounded-[6px] border border-[#D9E2E3] bg-white text-base text-[#102A43]"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-[6px] border border-[#D9E2E3] bg-[#F7F9F8] hover:bg-[#E8EEEF] text-[#102A43] text-base font-medium shrink-0"
              >
                Search works
              </button>
            </div>
          </form>
        </div>
      </section>

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 space-y-12">
        <Citizen3DExperience
          onReportProblem={() => onNavigateToJanAavashyakta?.()}
          onExploreWorks={(cat) => onNavigateToListing(cat)}
          onOpenMap={onNavigateToMap}
        />
        {error && (
          <div className="bg-white border border-[#B91C1C]/40 rounded-[10px] p-4 flex items-center justify-between gap-4 text-base text-[#B91C1C]">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="px-3.5 py-2 rounded-[6px] border border-[#D9E2E3] bg-white text-[#102A43] text-sm font-medium inline-flex items-center gap-1.5"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Sample complaint walkthrough (explicitly marked as a sample) */}
        <section className="bg-white border border-[#D9E2E3] rounded-[10px] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#D9E2E3]">
            <div>
              <h2 className="text-xl font-semibold text-[#102A43]">
                How a complaint moves from citizen to resolution
              </h2>
              <p className="text-base text-[#334E68] mt-1">
                Every complaint keeps its own reference number until you confirm the work is done.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-[6px] bg-[#F7F9F8] border border-[#D9E2E3] text-sm font-medium text-[#334E68]">
              Sample walkthrough
            </span>
          </div>

          <ol className="divide-y divide-[#D9E2E3] mt-2">
            <li className="py-4 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-6">
              <span className="text-sm font-semibold text-[#159D98] w-28 shrink-0">1. Citizen</span>
              <span className="text-base text-[#102A43]">
                A resident speaks in Marathi: “संभाजीनगरमध्ये पाण्याची कमतरता आहे, तालुका गंगापूर, गाव लासूर.” They review the draft and receive reference <span className="font-mono text-sm">GRV-SAMPLE-01</span>.
              </span>
            </li>
            <li className="py-4 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-6">
              <span className="text-sm font-semibold text-[#159D98] w-28 shrink-0">2. Routing</span>
              <span className="text-base text-[#102A43]">
                NIRIKSHAN checks the category (Drinking water), verifies the village and district, checks for repeat reports, and sends it to the Water Supply inspector for that area.
              </span>
            </li>
            <li className="py-4 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-6">
              <span className="text-sm font-semibold text-[#159D98] w-28 shrink-0">3. Field visit</span>
              <span className="text-base text-[#102A43]">
                The assigned Field Inspector visits the site, updates the repair progress, and uploads a dated inspection photograph.
              </span>
            </li>
            <li className="py-4 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-6">
              <span className="text-sm font-semibold text-[#159D98] w-28 shrink-0">4. Confirmation</span>
              <span className="text-base text-[#102A43]">
                The citizen checks the update using their tracking number and either confirms the problem is solved or reopens the complaint.
              </span>
            </li>
          </ol>
        </section>

        {/* Database-backed public works summary */}
        <section aria-label="Public works summary">
          <div className="mb-4">
            <h2 className="text-xl font-semibold text-[#102A43]">Public works summary</h2>
            <p className="text-base text-[#334E68]">
              Live figures from approved records in the database. Select a row to view the full list.
            </p>
          </div>

          <div className="bg-white border border-[#D9E2E3] rounded-[10px] divide-y divide-[#D9E2E3] sm:divide-y-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:divide-x">
            <button
              type="button"
              onClick={() => onNavigateToListing('ALL', '', 'ALL')}
              className="text-left p-5 hover:bg-[#F7F9F8] transition-colors"
            >
              <div className="text-sm text-[#486581]">Total public works</div>
              <div className="text-2xl font-semibold text-[#102A43] mt-1">
                {loading ? 'Loading...' : projects.length}
              </div>
              <div className="text-sm text-[#0F6E6A] font-medium mt-2">View all works →</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToListing('ALL', '', 'COMPLETED')}
              className="text-left p-5 hover:bg-[#F7F9F8] transition-colors"
            >
              <div className="text-sm text-[#486581]">Completed works</div>
              <div className="text-2xl font-semibold text-[#102A43] mt-1">
                {loading ? 'Loading...' : completedWorksCount}
              </div>
              <div className="text-sm text-[#0F6E6A] font-medium mt-2">View completed →</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToListing('ALL', '', 'ONGOING')}
              className="text-left p-5 hover:bg-[#F7F9F8] transition-colors"
            >
              <div className="text-sm text-[#486581]">Ongoing works</div>
              <div className="text-2xl font-semibold text-[#102A43] mt-1">
                {loading ? 'Loading...' : ongoingWorksCount}
              </div>
              <div className="text-sm text-[#0F6E6A] font-medium mt-2">View ongoing →</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToListing('ALL', '', 'EXPENDITURE')}
              className="text-left p-5 hover:bg-[#F7F9F8] transition-colors"
            >
              <div className="text-sm text-[#486581]">Reported expenditure</div>
              <div className="text-2xl font-semibold text-[#102A43] mt-1">
                {loading ? 'Loading...' : formatINR(totalExpenditure)}
              </div>
              <div className="text-sm text-[#0F6E6A] font-medium mt-2">View expenditure →</div>
            </button>
          </div>
        </section>

        {/* Browse by category (list with thin dividers) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-3">
            <h2 className="text-xl font-semibold text-[#102A43]">Browse by work type</h2>
            <div className="bg-white border border-[#D9E2E3] rounded-[10px] divide-y divide-[#D9E2E3]">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigateToListing(cat.id)}
                  className="w-full text-left px-4 py-3.5 flex items-center justify-between hover:bg-[#F7F9F8] transition-colors"
                >
                  <span className="text-base font-medium text-[#102A43]">{cat.name}</span>
                  <span className="text-sm text-[#486581]">{cat.count} works</span>
                </button>
              ))}
            </div>

            {districtStats.length > 0 && (
              <div className="pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-[#102A43]">Top districts</h3>
                  <button
                    type="button"
                    onClick={onNavigateToMap}
                    className="text-sm font-medium text-[#0F6E6A] hover:underline"
                  >
                    Open map
                  </button>
                </div>
                <div className="bg-white border border-[#D9E2E3] rounded-[10px] divide-y divide-[#D9E2E3]">
                  {districtStats.slice(0, 5).map((d) => (
                    <button
                      key={d.district}
                      type="button"
                      onClick={() => onNavigateToListing(undefined, d.district)}
                      className="w-full text-left px-4 py-3 flex items-center justify-between hover:bg-[#F7F9F8]"
                    >
                      <span className="text-base text-[#102A43]">{d.district}</span>
                      <span className="text-sm text-[#486581]">{d.totalProjects}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Public works table (desktop) & list (mobile) */}
          <div className="lg:col-span-8 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold text-[#102A43]">Recent approved public works</h2>
              <button
                type="button"
                onClick={() => onNavigateToListing()}
                className="text-sm font-medium text-[#0F6E6A] hover:underline"
              >
                See all works
              </button>
            </div>

            {loading ? (
              <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-6 space-y-3">
                <div className="h-6 bg-[#F7F9F8] rounded w-1/2" />
                <div className="h-6 bg-[#F7F9F8] rounded w-full" />
                <div className="h-6 bg-[#F7F9F8] rounded w-5/6" />
              </div>
            ) : featuredProjects.length === 0 ? (
              <div className="bg-white border border-[#D9E2E3] rounded-[10px] p-8 text-base text-[#486581]">
                No public works have been published yet.
              </div>
            ) : (
              <div className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#D9E2E3] bg-[#F7F9F8] text-sm font-semibold text-[#334E68]">
                        <th className="py-3 px-4">Project</th>
                        <th className="py-3 px-4">Location</th>
                        <th className="py-3 px-4">Sanctioned</th>
                        <th className="py-3 px-4">Progress</th>
                        <th className="py-3 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D9E2E3] text-base">
                      {featuredProjects.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => onSelectProject?.(p.id)}
                          className="hover:bg-[#F7F9F8] cursor-pointer transition-colors"
                        >
                          <td className="py-3.5 px-4 font-medium text-[#102A43]">{p.title}</td>
                          <td className="py-3.5 px-4 text-sm text-[#486581]">
                            {[p.villageTown, p.district].filter(Boolean).join(', ')}
                          </td>
                          <td className="py-3.5 px-4 text-sm text-[#102A43]">
                            {p.sanctionedAmount ? formatINR(p.sanctionedAmount) : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-sm text-[#102A43]">
                            {Math.round(p.reportedPhysicalProgressPct || 0)}%
                          </td>
                          <td className="py-3.5 px-4 text-sm text-[#0F6E6A] font-medium">
                            {p.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile List */}
                <div className="md:hidden divide-y divide-[#D9E2E3]">
                  {featuredProjects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectProject?.(p.id)}
                      className="w-full text-left p-4 hover:bg-[#F7F9F8] space-y-1"
                    >
                      <div className="text-base font-medium text-[#102A43]">{p.title}</div>
                      <div className="text-sm text-[#486581]">
                        {[p.villageTown, p.district].filter(Boolean).join(', ')} • {Math.round(p.reportedPhysicalProgressPct || 0)}% • {p.status}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
