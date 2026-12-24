import React, { useEffect, useState, useMemo } from 'react';
import {
  Search,
  FolderKanban,
  MapPin,
  GraduationCap,
  HeartPulse,
  Droplets,
  Route,
  Layers,
  ArrowRight,
  IndianRupee,
  CheckCircle2,
  Clock,
  Mic,
  FilePlus2,
  Eye,
  Megaphone,
  Building2,
  RefreshCw,
  AlertCircle,
  Camera,
} from 'lucide-react';
import { formatINR } from '../../components/cards/FinancialSummaryCard';
import {
  PublicProjectDetailDto,
  calculateCategoryStats,
  fetchPublicProjectsList,
} from '../../data/publicProjects';
import { CitizenAiLabSection } from '../../components/CitizenAiLabSection';

interface GuestDashboardProps {
  onNavigateToMap: () => void;
  onNavigateToListing: (category?: string, searchTerm?: string) => void;
  onSelectProject?: (projectId: string) => void;
  onNavigateToJanAavashyakta?: () => void;
  onNavigateToTrack?: () => void;
}

interface DistrictStat {
  district: string;
  state: string;
  totalProjects: number;
  totalSanctionedAmount: number;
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
        if (p && p.id && !uniqueMap.has(p.id)) {
          uniqueMap.set(p.id, p);
        }
      });
      setProjects(Array.from(uniqueMap.values()));
    } catch {
      setError('Unable to load public project records from the server. Please check your connection.');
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
        (p) =>
          p.status?.toUpperCase() === 'COMPLETED' ||
          (p.reportedPhysicalProgressPct ?? 0) >= 100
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
        existing.totalSanctionedAmount += p.sanctionedAmount || 0;
        existing.totalExpenditure += p.cumulativeExpenditure || 0;
      } else {
        map.set(dist, {
          district: dist,
          state: st,
          totalProjects: 1,
          totalSanctionedAmount: p.sanctionedAmount || 0,
          totalExpenditure: p.cumulativeExpenditure || 0,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.totalProjects - a.totalProjects);
  }, [projects]);

  const announcements = useMemo(() => {
    const items: string[] = [
      'Jan Aavashyakta Multilingual Voice & Text Intake active in Marathi, Hindi & English.',
      'Only District-Reviewer-approved project progress and verified photographs are published on this portal.',
    ];
    if (projects.length > 0) {
      const latest = projects[0];
      items.unshift(
        `Public Work Update: ${latest.title} (${latest.district}) — ${Math.round(
          latest.reportedPhysicalProgressPct || 0
        )}% reported progress.`
      );
    }
    return items;
  }, [projects]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigateToListing(undefined, searchInput.trim());
  };

  const categories = [
    {
      id: 'EDUCATION',
      name: 'Education',
      count: categoryStats.EDUCATION,
      icon: <GraduationCap className="h-5 w-5 text-[#17365D]" />,
      description: 'Schools, classrooms, libraries & learning facilities',
    },
    {
      id: 'HEALTH',
      name: 'Health',
      count: categoryStats.HEALTH,
      icon: <HeartPulse className="h-5 w-5 text-[#B91C1C]" />,
      description: 'Primary health centres, clinics & medical equipment',
    },
    {
      id: 'DRINKING_WATER',
      name: 'Drinking Water',
      count: categoryStats.DRINKING_WATER,
      icon: <Droplets className="h-5 w-5 text-[#0755B8]" />,
      description: 'Piped water supply, borewells & overhead tanks',
    },
    {
      id: 'ROADS',
      name: 'Roads',
      count: categoryStats.ROADS,
      icon: <Route className="h-5 w-5 text-[#B45309]" />,
      description: 'Village roads, culverts, drains & connectivity works',
    },
    {
      id: 'OTHER',
      name: 'Other Public Works',
      count: categoryStats.OTHER,
      icon: <Layers className="h-5 w-5 text-[#15803D]" />,
      description: 'Community halls, street lighting & public assets',
    },
  ];

  const featuredProjects = projects.slice(0, 6);

  return (
    <div className="space-y-8 pb-10">
      {/* 1. Hero Section with Photographic Banner */}
      <section className="relative overflow-hidden bg-[#17365D] border-b-4 border-[#E99A32]">
        <img
          src="/images/nirikshan-hero.jpg"
          alt="Indian rural public infrastructure development"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#17365D]/92 via-[#17365D]/82 to-[#17365D]/65" />

        <div className="relative max-w-7xl mx-auto px-4 md:px-6 py-12 md:py-16 space-y-6">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded bg-white/10 border border-white/20 text-xs font-semibold text-[#FDE68A]">
              <span>Citizen Public Transparency &amp; Service Portal</span>
            </div>
            <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white">
              Welcome to NIRIKSHAN
            </h2>
            <p className="text-sm md:text-base text-slate-200 leading-relaxed">
              Track verified public development works in your village and district, inspect approved expenditure and photographs, or submit a multilingual voice or text grievance under Jan Aavashyakta.
            </p>
          </div>

          <form onSubmit={handleSearchSubmit} className="max-w-3xl">
            <div className="flex flex-col sm:flex-row gap-2 bg-white p-1.5 rounded shadow-lg border border-white/20">
              <div className="relative flex-1 flex items-center">
                <Search className="h-4 w-4 text-[#475569] absolute left-3" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search by project, village, district or work code..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm text-[#1E293B] bg-transparent focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="px-6 py-2.5 bg-[#0755B8] hover:bg-[#064596] text-white text-sm font-bold rounded transition shrink-0"
              >
                Search Works
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* 2. Announcement Strip */}
      <section className="max-w-7xl mx-auto px-4 md:px-6 -mt-4">
        <div className="bg-[#FFFFFF] border border-[#E2E8F0] rounded shadow-sm px-4 py-2.5 flex flex-col md:flex-row md:items-center gap-2 md:gap-4 text-xs">
          <div className="inline-flex items-center space-x-1.5 font-bold text-[#17365D] bg-[#FFF7ED] border border-[#FED7AA] px-2.5 py-1 rounded shrink-0">
            <Megaphone className="h-3.5 w-3.5 text-[#E99A32]" />
            <span>Public Notices</span>
          </div>
          <div className="flex-1 overflow-x-auto whitespace-nowrap text-[#334155] space-x-6 py-0.5">
            {announcements.map((item, idx) => (
              <span key={idx} className="inline-flex items-center space-x-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#E99A32]" />
                <span>{item}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 md:px-6 space-y-8">
        {error && (
          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded p-4 flex items-center justify-between text-xs text-[#B91C1C]">
            <div className="flex items-center space-x-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="px-3 py-1 bg-white border border-[#FECACA] rounded font-semibold inline-flex items-center space-x-1"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* 3. Database-Backed Statistics Section */}
        <section aria-label="Public Works Statistics">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E2E8F0] border-t-4 border-t-[#17365D] rounded p-4 shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#475569] uppercase tracking-wider mb-1.5">
                <span>Total Public Works</span>
                <FolderKanban className="h-4 w-4 text-[#17365D]" />
              </div>
              <div className="text-3xl font-extrabold text-[#1E293B]">
                {loading ? '—' : projects.length}
              </div>
              <div className="text-xs text-[#475569] mt-1">Registered public works in database</div>
            </div>

            <div className="bg-white border border-[#E2E8F0] border-t-4 border-t-[#15803D] rounded p-4 shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#475569] uppercase tracking-wider mb-1.5">
                <span>Completed Works</span>
                <CheckCircle2 className="h-4 w-4 text-[#15803D]" />
              </div>
              <div className="text-3xl font-extrabold text-[#15803D]">
                {loading ? '—' : completedWorksCount}
              </div>
              <div className="text-xs text-[#475569] mt-1">Approved &amp; completed assets</div>
            </div>

            <div className="bg-white border border-[#E2E8F0] border-t-4 border-t-[#E99A32] rounded p-4 shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#475569] uppercase tracking-wider mb-1.5">
                <span>Ongoing Works</span>
                <Clock className="h-4 w-4 text-[#B45309]" />
              </div>
              <div className="text-3xl font-extrabold text-[#B45309]">
                {loading ? '—' : ongoingWorksCount}
              </div>
              <div className="text-xs text-[#475569] mt-1">Active implementation &amp; verification</div>
            </div>

            <div className="bg-white border border-[#E2E8F0] border-t-4 border-t-[#0755B8] rounded p-4 shadow-sm">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#475569] uppercase tracking-wider mb-1.5">
                <span>Total Reported Expenditure</span>
                <IndianRupee className="h-4 w-4 text-[#0755B8]" />
              </div>
              <div className="text-2xl font-extrabold text-[#0755B8]">
                {loading ? '—' : formatINR(totalExpenditure)}
              </div>
              <div className="text-xs text-[#475569] mt-1">Cumulative reported spend</div>
            </div>
          </div>
        </section>

        {/* 4. Citizen Engagement Section */}
        <section className="bg-white border border-[#E2E8F0] rounded p-5 md:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
            <div>
              <h3 className="text-base font-bold text-[#17365D]">
                Citizen Services &amp; Jan Aavashyakta
              </h3>
              <p className="text-xs text-[#475569]">
                Submit local development needs, file voice complaints in Marathi, Hindi or English, or track status.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => onNavigateToJanAavashyakta?.()}
              className="text-left p-4 rounded border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0755B8] hover:bg-[#EFF6FF] transition space-y-2"
            >
              <div className="h-9 w-9 rounded bg-[#17365D] text-white flex items-center justify-center">
                <FilePlus2 className="h-4 w-4" />
              </div>
              <div className="font-bold text-sm text-[#17365D]">Jan Aavashyakta</div>
              <p className="text-xs text-[#475569]">
                Submit a public development request for your village or ward.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToJanAavashyakta?.()}
              className="text-left p-4 rounded border border-[#E2E8F0] bg-[#FFF7ED] hover:border-[#E99A32] transition space-y-2"
            >
              <div className="h-9 w-9 rounded bg-[#E99A32] text-white flex items-center justify-center">
                <Mic className="h-4 w-4" />
              </div>
              <div className="font-bold text-sm text-[#9A3412]">Voice Complaint</div>
              <p className="text-xs text-[#7C2D12]">
                Speak in Marathi, Hindi or English with automatic village &amp; category extraction.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToTrack?.()}
              className="text-left p-4 rounded border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0755B8] hover:bg-[#EFF6FF] transition space-y-2"
            >
              <div className="h-9 w-9 rounded bg-[#0755B8] text-white flex items-center justify-center">
                <Eye className="h-4 w-4" />
              </div>
              <div className="font-bold text-sm text-[#17365D]">Track Grievance</div>
              <p className="text-xs text-[#475569]">
                Track submitted requests or report ground observations on works.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToListing()}
              className="text-left p-4 rounded border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#15803D] hover:bg-[#F0FDF4] transition space-y-2"
            >
              <div className="h-9 w-9 rounded bg-[#15803D] text-white flex items-center justify-center">
                <FolderKanban className="h-4 w-4" />
              </div>
              <div className="font-bold text-sm text-[#14532D]">Explore Public Projects</div>
              <p className="text-xs text-[#475569]">
                Browse approved project progress, expenditure and site photos.
              </p>
            </button>
          </div>

          {/* Intelligent Agentic Grievance Redressal Ecosystem */}
          <div className="bg-[#F8FAFC] border border-[#DCE3EC] rounded-lg p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#0755B8]">
                  Agentic AI Grievance Redressal Ecosystem
                </div>
                <p className="text-xs text-[#475569] mt-0.5">
                  Beyond submit-and-wait: NIRIKSHAN acts like an expert grievance officer — understanding Marathi, Hindi &amp; English voice/text complaints, consulting similar past cases (RAG), detecting duplicates, enforcing safety &amp; policy rules, predicting SLA delays, and autonomously routing to the right department with human review for high-risk or uncertain cases.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToJanAavashyakta?.()}
                className="shrink-0 px-4 py-2 bg-[#0755B8] hover:bg-[#064596] text-white rounded text-xs font-semibold transition inline-flex items-center space-x-1.5"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>Open AI Grievance Officer</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
              {[
                {
                  step: 'Voice-Enabled Messy Complaint Structuring',
                  desc: 'Converts spoken or messy Marathi, Hindi & English complaints into verified structured drafts with village & category extraction.',
                },
                {
                  step: 'Vector RAG Memory (Past Precedents)',
                  desc: 'Consults 384-dimensional vector memory of 800+ historical grievances and resolutions to surface relevant precedents.',
                },
                {
                  step: 'Proactive SLA Breach Alerts',
                  desc: 'Predicts resolution delay risk and remaining SLA hours early so bottlenecks are flagged before delays occur.',
                },
                {
                  step: 'Autonomous Execution with Policy Gates',
                  desc: 'Autonomously executes department routing, status updates & notifications while holding sensitive or uncertain cases for human review.',
                },
              ].map((item) => (
                <div key={item.step} className="bg-white border border-[#E2E8F0] rounded p-3">
                  <div className="font-bold text-[#17365D]">{item.step}</div>
                  <div className="text-[10px] text-[#64748B] mt-1 leading-relaxed">{item.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Public Service Categories */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#17365D]">Public Service Categories</h3>
            <button
              type="button"
              onClick={() => onNavigateToListing()}
              className="text-xs font-semibold text-[#0755B8] hover:underline inline-flex items-center space-x-1"
            >
              <span>View All ({categoryStats.TOTAL})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigateToListing(cat.id)}
                className="text-left bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#0755B8] p-4 rounded shadow-sm transition flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="p-2 rounded bg-[#F1F5F9] border border-[#E2E8F0]">{cat.icon}</div>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#EFF6FF] text-[#0755B8] border border-[#BFDBFE]">
                      {cat.count} {cat.count === 1 ? 'Work' : 'Works'}
                    </span>
                  </div>
                  <div className="font-bold text-sm text-[#1E293B]">{cat.name}</div>
                  <p className="text-[11px] text-[#475569] leading-relaxed">{cat.description}</p>
                </div>
                <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-between text-xs font-semibold text-[#0755B8]">
                  <span>Explore</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* 6. Public Transparency Project Cards (Approved Fields Only — No VPS/DCI) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#17365D]">
              Public Transparency — Recent Public Works
            </h3>
            <button
              type="button"
              onClick={() => onNavigateToListing()}
              className="text-xs font-semibold text-[#0755B8] hover:underline"
            >
              Browse Complete Directory →
            </button>
          </div>

          {featuredProjects.length === 0 && !loading ? (
            <div className="bg-white border border-[#E2E8F0] rounded p-6 text-center text-xs text-[#475569]">
              No public project snapshots available yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {featuredProjects.map((p) => {
                const progress = Math.min(100, Math.max(0, Math.round(p.reportedPhysicalProgressPct || 0)));
                const approvedPhoto = p.photos && p.photos.length > 0 ? p.photos[0] : null;
                return (
                  <div
                    key={p.id}
                    className="bg-white border border-[#E2E8F0] rounded shadow-sm overflow-hidden flex flex-col justify-between"
                  >
                    {approvedPhoto && approvedPhoto.photoUrl && /^(https?:|\/|data:)/.test(approvedPhoto.photoUrl) ? (
                      <img
                        src={approvedPhoto.photoUrl}
                        alt={approvedPhoto.caption || p.title}
                        className="h-36 w-full object-cover border-b border-[#E2E8F0]"
                      />
                    ) : approvedPhoto ? (
                      <div className="h-24 bg-[#F0FDF4] border-b border-[#BBF7D0] flex items-center justify-center text-[11px] text-[#15803D] px-3 text-center space-x-1.5">
                        <Camera className="h-4 w-4 shrink-0" />
                        <span>
                          Approved Site Evidence ({approvedPhoto.stageName || 'Verified'})
                          {approvedPhoto.hasExif ? ' • EXIF GPS Verified' : ''}
                        </span>
                      </div>
                    ) : (
                      <div className="h-24 bg-[#F8FAFC] border-b border-[#E2E8F0] flex items-center justify-center text-[11px] text-[#64748B] space-x-1.5">
                        <Camera className="h-4 w-4" />
                        <span>Approved site photographs pending</span>
                      </div>
                    )}

                    <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="font-mono font-bold text-[#0755B8]">{p.workCode}</span>
                          <span className="px-2 py-0.5 rounded font-semibold bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]">
                            {p.status || 'ONGOING'}
                          </span>
                        </div>
                        <h4 className="font-bold text-sm text-[#1E293B] line-clamp-2">{p.title}</h4>
                        <div className="text-xs text-[#475569] flex items-center space-x-1">
                          <MapPin className="h-3.5 w-3.5 text-[#E99A32] shrink-0" />
                          <span className="truncate">
                            {[p.villageTown, p.district].filter(Boolean).join(', ')}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-[#E2E8F0] text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[#475569]">Sanctioned Amount</span>
                          <span className="font-bold text-[#1E293B]">{formatINR(p.sanctionedAmount || 0)}</span>
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="text-[#475569]">Reported Progress</span>
                            <span className="font-bold text-[#17365D]">{progress}%</span>
                          </div>
                          <div className="h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#0755B8]"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                        </div>
                        {onSelectProject && (
                          <button
                            type="button"
                            onClick={() => onSelectProject(p.id)}
                            className="w-full mt-1 py-1.5 text-xs font-semibold text-[#0755B8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded transition"
                          >
                            View Public Details
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 6B. NIRIKSHAN AI Verification Lab (Public Sandbox Demo) */}
        <CitizenAiLabSection />

        {/* 7. District-Wise Statistics & GIS Map Explorer */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded p-5 shadow-sm space-y-3 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3 mb-3">
                <h3 className="text-sm font-bold text-[#17365D] flex items-center space-x-2">
                  <Building2 className="h-4 w-4 text-[#0755B8]" />
                  <span>District-Wise Public Works Summary</span>
                </h3>
                <span className="text-[11px] text-[#475569]">Database-Backed Records</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] text-[#475569] uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="py-2.5 px-3">District</th>
                      <th className="py-2.5 px-2">State</th>
                      <th className="py-2.5 px-2">Works</th>
                      <th className="py-2.5 px-2">Sanctioned</th>
                      <th className="py-2.5 px-2">Reported Spend</th>
                      <th className="py-2.5 px-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {districtStats.map((d) => (
                      <tr key={d.district} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-3 font-semibold text-[#1E293B]">{d.district}</td>
                        <td className="py-2.5 px-2 text-[#475569]">{d.state}</td>
                        <td className="py-2.5 px-2 font-mono font-bold text-[#1E293B]">{d.totalProjects}</td>
                        <td className="py-2.5 px-2 text-[#475569]">{formatINR(d.totalSanctionedAmount)}</td>
                        <td className="py-2.5 px-2 font-semibold text-[#15803D]">{formatINR(d.totalExpenditure)}</td>
                        <td className="py-2.5 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => onNavigateToListing(undefined, d.district)}
                            className="text-[11px] font-semibold text-[#0755B8] hover:underline"
                          >
                            View Works →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#17365D] text-white rounded p-5 shadow-sm flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="h-10 w-10 rounded bg-white/10 border border-white/20 flex items-center justify-center text-[#E99A32]">
                <MapPin className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-white">Interactive Public GIS Map</h3>
              <p className="text-xs text-slate-200 leading-relaxed">
                Explore geotagged public project locations, approved site photographs, and district coverage on the interactive map.
              </p>
            </div>

            <button
              type="button"
              onClick={onNavigateToMap}
              className="w-full py-2.5 bg-[#E99A32] hover:bg-[#D98822] text-white rounded text-xs font-bold shadow-sm transition flex items-center justify-center space-x-2"
            >
              <span>Open Public GIS Map</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};

export default GuestDashboard;
