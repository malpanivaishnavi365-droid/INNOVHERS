import React, { useEffect, useState, useMemo } from 'react';
import {
  Search,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Activity,
  IndianRupee,
  Layers,
  MapPin,
  Sparkles,
  Mic,
  Route,
  Droplets,
  HeartPulse,
  GraduationCap,
  ShieldCheck,
  Building2,
} from 'lucide-react';
import { formatINR } from '../../components/cards/FinancialSummaryCard';
import {
  PublicProjectDetailDto,
  calculateCategoryStats,
  fetchPublicProjectsList,
} from '../../data/publicProjects';
import { CitizenAiLabSection } from '../../components/CitizenAiLabSection';
import { SmartCityHero3D } from '../../components/citizen/SmartCityHero3D';
import { CivicTiltCard } from '../../components/citizen/CivicTiltCard';
import { CitizenSectionTitle, CitizenStatusPill } from '../../components/citizen/CitizenPrimitives';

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
    { id: 'DRINKING_WATER', name: 'Drinking water', count: categoryStats.DRINKING_WATER, icon: Droplets },
    { id: 'ROADS', name: 'Roads and drains', count: categoryStats.ROADS, icon: Route },
    { id: 'HEALTH', name: 'Health clinics', count: categoryStats.HEALTH, icon: HeartPulse },
    { id: 'EDUCATION', name: 'Schools and education', count: categoryStats.EDUCATION, icon: GraduationCap },
    { id: 'OTHER', name: 'Other public works', count: categoryStats.OTHER, icon: Layers },
  ];

  const featuredProjects = projects.slice(0, 8);
  const maxCategoryCount = Math.max(1, ...categories.map((c) => c.count));
  const maxDistrictCount = Math.max(1, ...districtStats.map((d) => d.totalProjects));

  const journeySteps = [
    {
      step: '01',
      label: 'Citizen',
      icon: Mic,
      text: (
        <>
          A resident speaks in Marathi: “संभाजीनगरमध्ये पाण्याची कमतरता आहे, तालुका गंगापूर, गाव लासूर.” They review the draft and receive reference{' '}
          <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-[#E6FAF7] text-[#0B6E68] border border-[#99E6DC]">
            GRV-SAMPLE-01
          </span>
          .
        </>
      ),
    },
    {
      step: '02',
      label: 'Routing',
      icon: Sparkles,
      text: 'NIRIKSHAN checks the category (Drinking water), verifies the village and district, checks for repeat reports, and sends it to the Water Supply inspector for that area.',
    },
    {
      step: '03',
      label: 'Field visit',
      icon: MapPin,
      text: 'The assigned Field Inspector visits the site, updates the repair progress, and uploads a dated inspection photograph.',
    },
    {
      step: '04',
      label: 'Confirmation',
      icon: ShieldCheck,
      text: 'The citizen checks the update using their tracking number and either confirms the problem is solved or reopens the complaint.',
    },
  ];

  const statusTone = (status?: string): 'teal' | 'amber' | 'navy' | 'neutral' => {
    const s = (status || '').toUpperCase();
    if (s === 'COMPLETED') return 'teal';
    if (s === 'IN_PROGRESS') return 'amber';
    if (s === 'SANCTIONED') return 'navy';
    return 'neutral';
  };

  return (
    <div className="bg-[#F3F6FA] text-[#0B1729]">
      {/* Flagship 3D Smart-City Hero */}
      <section className="relative overflow-hidden bg-[#0B1729] border-b border-[#14B8A6]/30">
        {/* Subtle photographic depth layer */}
        <img
          src="/images/nirikshan-hero.jpg"
          alt="Indian rural public infrastructure development"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-[0.14] mix-blend-luminosity"
        />
        <div
          className="absolute inset-0 bg-gradient-to-br from-[#0B1729] via-[#0E2038]/95 to-[#0A2C3B]/90"
          aria-hidden="true"
        />
        <div className="absolute inset-0 civic-grid-bg opacity-35 pointer-events-none" aria-hidden="true" />
        <div
          className="absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-[#14B8A6]/15 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        {/* Mobile/tablet background 3D smart-city layer */}
        <div className="absolute inset-0 lg:hidden opacity-45 pointer-events-none">
          <SmartCityHero3D />
        </div>

        <div className="relative max-w-[1320px] mx-auto px-4 sm:px-6 py-12 md:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Left Copy & Search */}
            <div className="lg:col-span-6 space-y-6 animate-fade-up">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#102A43]/80 border border-[#14B8A6]/35 backdrop-blur-md">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#14B8A6] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#2DD4BF]" />
                </span>
                <span className="text-xs font-semibold tracking-wide text-[#5EEAD4]">
                  Public grievance redressal and works transparency
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl xl:text-[2.85rem] font-extrabold text-white leading-[1.12] tracking-tight">
                Report a local problem,{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#2DD4BF] to-[#14B8A6]">
                  follow every step,
                </span>{' '}
                and check public works in your area.
              </h1>

              <p className="text-base sm:text-[17px] text-[#CBD5E1] leading-relaxed max-w-xl">
                Speak or type in Marathi, Hindi, or English. Your complaint is checked, sent to the right department officer, and kept open until you confirm it is solved.
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateToJanAavashyakta?.()}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-base font-semibold civic-btn-futuristic"
                >
                  <span>Report a problem</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateToTrack?.()}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/25 backdrop-blur-md text-base font-medium transition-all"
                >
                  <span>Track my complaint</span>
                </button>
              </div>

              <form onSubmit={handleSearchSubmit} className="pt-2 max-w-xl">
                <label
                  htmlFor="home-project-search"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#9FB3C8] mb-2"
                >
                  Search approved public works
                </label>
                <div className="civic-glass-dark rounded-2xl p-2 flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="h-4 w-4 text-[#5EEAD4] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="home-project-search"
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Search by project, village, district, or work code"
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-white/10 bg-[#0B1729]/75 text-sm sm:text-base text-white placeholder-[#829AB1] focus:border-[#14B8A6] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#E6FAF7] text-[#0B1729] text-sm sm:text-base font-semibold shrink-0 transition-colors"
                  >
                    Search works
                  </button>
                </div>
              </form>
            </div>

            {/* Right Interactive 3D Smart-City Scene */}
            <div className="hidden lg:block lg:col-span-6 relative h-[430px] xl:h-[470px]">
              <div className="absolute inset-0 rounded-3xl overflow-hidden border border-[#14B8A6]/25 bg-gradient-to-b from-[#102A43]/35 to-[#0B1729]/60 backdrop-blur-sm shadow-glassDark">
                <SmartCityHero3D />

                {/* Subtle glass floating telemetry readouts derived strictly from live DB state */}
                <div className="absolute top-4 left-4 civic-glass-dark rounded-xl px-3.5 py-2.5 animate-float-slow">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5EEAD4]">
                    Approved Works
                  </div>
                  <div className="text-xl font-extrabold text-white mt-0.5 tabular-nums">
                    {loading ? '—' : projects.length}
                  </div>
                </div>

                <div
                  className="absolute bottom-4 right-4 civic-glass-dark rounded-xl px-3.5 py-2.5 animate-float-slow"
                  style={{ animationDelay: '1.8s' }}
                >
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5EEAD4]">
                    Districts Covered
                  </div>
                  <div className="text-xl font-extrabold text-white mt-0.5 tabular-nums">
                    {loading ? '—' : districtStats.length}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onNavigateToMap}
                  className="absolute bottom-4 left-4 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0F8B83]/90 hover:bg-[#14B8A6] text-white text-xs font-semibold border border-[#5EEAD4]/40 backdrop-blur-md transition-colors"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Open live GIS map</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-12 space-y-14">
        {error && (
          <div className="civic-panel-3d border-[#FCA5A5] bg-[#FEF2F2] p-4 flex flex-wrap items-center justify-between gap-4 text-sm text-[#991B1B]">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="px-4 py-2 rounded-xl border border-[#FCA5A5] bg-white hover:bg-[#FEE2E2] text-[#991B1B] text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Database-backed public works summary — 3D glass KPI cards */}
        <section aria-label="Public works summary" className="space-y-5">
          <CitizenSectionTitle
            eyebrow="Live Transparency Metrics"
            title="Public works summary"
            subtitle="Live figures from approved records in the database. Select a card to view the full list."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                label: 'Total public works',
                value: loading ? 'Loading...' : projects.length,
                cta: 'View all works',
                status: 'ALL',
                icon: Layers,
                accent: 'from-[#0B1729] to-[#102A43]',
                iconBg: 'bg-[#EBF2FA] text-[#102A43]',
              },
              {
                label: 'Completed works',
                value: loading ? 'Loading...' : completedWorksCount,
                cta: 'View completed',
                status: 'COMPLETED',
                icon: CheckCircle2,
                accent: 'from-[#0F8B83] to-[#14B8A6]',
                iconBg: 'bg-[#E6FAF7] text-[#0B6E68]',
              },
              {
                label: 'Ongoing works',
                value: loading ? 'Loading...' : ongoingWorksCount,
                cta: 'View ongoing',
                status: 'ONGOING',
                icon: Activity,
                accent: 'from-[#0F8B83] to-[#38BDF8]',
                iconBg: 'bg-[#E0F2FE] text-[#0369A1]',
              },
              {
                label: 'Reported expenditure',
                value: loading ? 'Loading...' : formatINR(totalExpenditure),
                cta: 'View expenditure',
                status: 'EXPENDITURE',
                icon: IndianRupee,
                accent: 'from-[#102A43] to-[#0F8B83]',
                iconBg: 'bg-[#F3F6FA] text-[#0B1729]',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <CivicTiltCard
                  key={card.status}
                  glare
                  maxTilt={5}
                  className="civic-panel-3d group"
                >
                  <button
                    type="button"
                    onClick={() => onNavigateToListing('ALL', '', card.status)}
                    className="w-full h-full text-left p-5 flex flex-col justify-between gap-4"
                  >
                    <div
                      className={`h-1 w-12 rounded-full bg-gradient-to-r ${card.accent}`}
                      aria-hidden="true"
                    />
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wider text-[#627D98]">
                          {card.label}
                        </div>
                        <div className="text-2xl xl:text-[1.75rem] font-extrabold text-[#0B1729] mt-1.5 tabular-nums tracking-tight">
                          {card.value}
                        </div>
                      </div>
                      <div className={`h-10 w-10 rounded-xl ${card.iconBg} flex items-center justify-center shrink-0`}>
                        <Icon className="h-5 w-5" />
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1 text-sm font-semibold text-[#0F8B83] group-hover:translate-x-0.5 transition-transform">
                      <span>{card.cta}</span>
                      <ArrowRight className="h-4 w-4" />
                    </div>
                  </button>
                </CivicTiltCard>
              );
            })}
          </div>
        </section>

        {/* Sample complaint walkthrough (explicitly marked as a sample) */}
        <section className="civic-panel-3d p-6 md:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-5 border-b border-[#E6EDF5]">
            <div className="space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#0F8B83]">
                End-to-End Accountability
              </div>
              <h2 className="text-xl md:text-2xl font-bold text-[#0B1729]">
                How a complaint moves from citizen to resolution
              </h2>
              <p className="text-sm sm:text-base text-[#486581]">
                Every complaint keeps its own reference number until you confirm the work is done.
              </p>
            </div>
            <CitizenStatusPill tone="navy">Sample walkthrough</CitizenStatusPill>
          </div>

          <ol className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {journeySteps.map((item, idx) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.step}
                  className="relative rounded-2xl bg-[#F3F6FA] border border-[#D8E2EC] p-5 space-y-3 hover:border-[#14B8A6]/60 hover:bg-white transition-all duration-200"
                >
                  <div className="flex items-center justify-between">
                    <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#0B1729] to-[#102A43] text-[#2DD4BF] flex items-center justify-center shadow-sm">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-xs font-bold text-[#0F8B83]">
                      {item.step}
                    </span>
                  </div>
                  <div className="text-base font-bold text-[#0B1729]">
                    {idx + 1}. {item.label}
                  </div>
                  <p className="text-sm text-[#334E68] leading-relaxed">{item.text}</p>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Browse by category & district visualizations + recent public works */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-4 space-y-6">
            <div className="civic-panel-3d p-5 space-y-4">
              <CitizenSectionTitle eyebrow="Infrastructure Sectors" title="Browse by work type" />
              <div className="space-y-2.5">
                {categories.map((cat) => {
                  const Icon = cat.icon;
                  const pct = Math.round((cat.count / maxCategoryCount) * 100);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => onNavigateToListing(cat.id)}
                      className="w-full text-left p-3 rounded-xl bg-[#F3F6FA] hover:bg-[#E6FAF7]/70 border border-transparent hover:border-[#99E6DC] transition-all space-y-2 group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#0B1729]">
                          <span className="h-8 w-8 rounded-lg bg-white border border-[#D8E2EC] text-[#0F8B83] flex items-center justify-center group-hover:bg-[#0F8B83] group-hover:text-white transition-colors">
                            <Icon className="h-4 w-4" />
                          </span>
                          {cat.name}
                        </span>
                        <span className="text-xs font-bold text-[#486581] tabular-nums">
                          {cat.count} works
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#D8E2EC]/80 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#0F8B83] to-[#14B8A6] transition-all duration-500"
                          style={{ width: `${cat.count > 0 ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {districtStats.length > 0 && (
              <div className="civic-panel-3d p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-[#0F8B83]" />
                    <h3 className="text-base font-bold text-[#0B1729]">Top districts</h3>
                  </div>
                  <button
                    type="button"
                    onClick={onNavigateToMap}
                    className="text-xs font-semibold text-[#0F8B83] hover:text-[#0B6E68] inline-flex items-center gap-1"
                  >
                    <span>Open map</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="space-y-2">
                  {districtStats.slice(0, 5).map((d) => {
                    const pct = Math.round((d.totalProjects / maxDistrictCount) * 100);
                    return (
                      <button
                        key={d.district}
                        type="button"
                        onClick={() => onNavigateToListing(undefined, d.district)}
                        className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#F3F6FA] hover:bg-white border border-transparent hover:border-[#D8E2EC] transition-all space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-semibold text-[#0B1729]">{d.district}</span>
                          <span className="text-xs font-bold text-[#0F8B83] tabular-nums">
                            {d.totalProjects}
                          </span>
                        </div>
                        <div className="h-1 w-full rounded-full bg-[#D8E2EC] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#102A43]"
                            style={{ width: `${Math.max(10, pct)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Public works table (desktop) & cards (mobile) */}
          <div className="lg:col-span-8 space-y-4">
            <CitizenSectionTitle
              eyebrow="Verified Public Registry"
              title="Recent approved public works"
              right={
                <button
                  type="button"
                  onClick={() => onNavigateToListing()}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-[#0F8B83] hover:text-[#0B6E68]"
                >
                  <span>See all works</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              }
            />

            {loading ? (
              <div className="civic-panel-3d p-6 space-y-3">
                {[1, 2, 3, 4].map((k) => (
                  <div key={k} className="h-10 rounded-xl civic-skeleton" />
                ))}
              </div>
            ) : featuredProjects.length === 0 ? (
              <div className="civic-panel-3d p-10 text-center text-base text-[#486581]">
                No public works have been published yet.
              </div>
            ) : (
              <div className="civic-panel-3d overflow-hidden">
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#D8E2EC] bg-[#F3F6FA] text-xs font-bold uppercase tracking-wider text-[#486581]">
                        <th className="py-3.5 px-4">Project</th>
                        <th className="py-3.5 px-4">Location</th>
                        <th className="py-3.5 px-4">Sanctioned</th>
                        <th className="py-3.5 px-4">Progress</th>
                        <th className="py-3.5 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6EDF5] text-sm">
                      {featuredProjects.map((p) => {
                        const pct = Math.min(100, Math.max(0, Math.round(p.reportedPhysicalProgressPct || 0)));
                        return (
                          <tr
                            key={p.id}
                            onClick={() => onSelectProject?.(p.id)}
                            className="hover:bg-[#E6FAF7]/45 cursor-pointer transition-colors group"
                          >
                            <td className="py-3.5 px-4 font-semibold text-[#0B1729] group-hover:text-[#0F8B83] transition-colors">
                              {p.title}
                            </td>
                            <td className="py-3.5 px-4 text-[#486581]">
                              {[p.villageTown, p.district].filter(Boolean).join(', ')}
                            </td>
                            <td className="py-3.5 px-4 font-medium text-[#0B1729] tabular-nums whitespace-nowrap">
                              {p.sanctionedAmount ? formatINR(p.sanctionedAmount) : '—'}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <div className="w-16 h-1.5 rounded-full bg-[#D8E2EC] overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#0F8B83] to-[#14B8A6]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-xs font-bold text-[#0B1729] tabular-nums">
                                  {pct}%
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <CitizenStatusPill tone={statusTone(p.status)}>
                                {p.status}
                              </CitizenStatusPill>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile List */}
                <div className="md:hidden divide-y divide-[#E6EDF5]">
                  {featuredProjects.map((p) => {
                    const pct = Math.min(100, Math.max(0, Math.round(p.reportedPhysicalProgressPct || 0)));
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onSelectProject?.(p.id)}
                        className="w-full text-left p-4 hover:bg-[#F3F6FA] space-y-2.5 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-bold text-[#0B1729] leading-snug">
                            {p.title}
                          </div>
                          <CitizenStatusPill tone={statusTone(p.status)}>
                            {p.status}
                          </CitizenStatusPill>
                        </div>
                        <div className="text-xs text-[#486581]">
                          {[p.villageTown, p.district].filter(Boolean).join(', ')}
                          {p.sanctionedAmount ? ` • ${formatINR(p.sanctionedAmount)}` : ''}
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-[#D8E2EC] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#0F8B83] to-[#14B8A6]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs font-bold text-[#0B1729] tabular-nums">{pct}%</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Citizen AI Verification Lab preserved */}
        <CitizenAiLabSection />
      </div>
    </div>
  );
};
