import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Filter,
  MapPin,
  Camera,
  ArrowRight,
  GraduationCap,
  HeartPulse,
  Droplets,
  Route,
  Layers,
  RotateCcw,
  CheckCircle2,
  Clock,
  FileCheck,
} from 'lucide-react';
import {
  PublicProjectDetailDto,
  calculateCategoryStats,
  fetchPublicProjectsList,
  isOtherCategory,
} from '../data/publicProjects';
import { formatINR } from '../components/cards/FinancialSummaryCard';
import {
  CitizenHeroBanner,
  CitizenStatusPill,
  CitizenSkeletonCard,
} from '../components/citizen/CitizenPrimitives';
import { CivicTiltCard } from '../components/citizen/CivicTiltCard';

interface PublicProjectListPageProps {
  onSelectProject: (projectId: string) => void;
  onNavigateToMap: (projectId?: string) => void;
  initialCategory?: string;
  initialSearch?: string;
  initialStatus?: string;
}

export const PublicProjectListPage: React.FC<PublicProjectListPageProps> = ({
  onSelectProject,
  onNavigateToMap,
  initialCategory = 'ALL',
  initialSearch = '',
  initialStatus = 'ALL',
}) => {
  const [projects, setProjects] = useState<PublicProjectDetailDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory.toUpperCase());
  const [searchTerm, setSearchTerm] = useState<string>(initialSearch);
  const [selectedDistrict, setSelectedDistrict] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>(initialStatus.toUpperCase());

  useEffect(() => {
    setSelectedCategory(initialCategory.toUpperCase());
  }, [initialCategory]);

  useEffect(() => {
    setSearchTerm(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    setSelectedStatus(initialStatus.toUpperCase());
  }, [initialStatus]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const data = await fetchPublicProjectsList();
        const uniqueMap = new Map<string, PublicProjectDetailDto>();
        data.forEach((p) => {
          if (p && p.id && !uniqueMap.has(p.id)) {
            uniqueMap.set(p.id, p);
          }
        });
        setProjects(Array.from(uniqueMap.values()));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const categoryStats = useMemo(() => calculateCategoryStats(projects), [projects]);

  const formatCategoryLabel = (cat?: string): string => {
    if (!cat) return 'Public Infrastructure';
    return cat
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const categories = [
    { id: 'ALL', name: 'All Public Works', count: categoryStats.TOTAL, icon: <Layers className="h-4 w-4" /> },
    { id: 'EDUCATION', name: 'Education', count: categoryStats.EDUCATION, icon: <GraduationCap className="h-4 w-4" /> },
    { id: 'HEALTH', name: 'Health', count: categoryStats.HEALTH, icon: <HeartPulse className="h-4 w-4" /> },
    { id: 'DRINKING_WATER', name: 'Drinking Water', count: categoryStats.DRINKING_WATER, icon: <Droplets className="h-4 w-4" /> },
    { id: 'ROADS', name: 'Roads', count: categoryStats.ROADS, icon: <Route className="h-4 w-4" /> },
    { id: 'OTHER', name: 'Other', count: categoryStats.OTHER, icon: <Layers className="h-4 w-4" /> },
  ];

  const availableDistricts = useMemo(() => {
    const set = new Set<string>();
    projects.forEach((p) => {
      if (p.district) set.add(p.district);
    });
    return Array.from(set).sort();
  }, [projects]);

  const filteredProjects = useMemo(() => {
    return projects
      .filter((p) => {
        if (selectedCategory !== 'ALL') {
          if (selectedCategory === 'OTHER') {
            if (!isOtherCategory(p.workCategory)) return false;
          } else if (p.workCategory?.toUpperCase() !== selectedCategory) {
            return false;
          }
        }
        if (selectedDistrict !== 'ALL' && p.district !== selectedDistrict) {
          return false;
        }
        if (selectedStatus !== 'ALL') {
          const isCompleted =
            p.status?.toUpperCase() === 'COMPLETED' || (p.reportedPhysicalProgressPct ?? 0) >= 100;
          if (selectedStatus === 'COMPLETED') {
            if (!isCompleted) return false;
          } else if (selectedStatus === 'ONGOING') {
            if (isCompleted) return false;
          } else if (selectedStatus === 'EXPENDITURE') {
            // Show all works sorted by reported expenditure
          } else if (p.status?.toUpperCase() !== selectedStatus) {
            return false;
          }
        }
        if (searchTerm.trim()) {
          const query = searchTerm.toLowerCase();
          const matchesTitle = p.title.toLowerCase().includes(query);
          const matchesCode = p.workCode.toLowerCase().includes(query);
          const matchesDistrict = (p.district || '').toLowerCase().includes(query);
          const matchesBlock = (p.blockTehsil || '').toLowerCase().includes(query);
          const matchesVillage = (p.villageTown || '').toLowerCase().includes(query);
          const matchesLocation = (p.locationDescription || '').toLowerCase().includes(query);
          const matchesCategory = (p.workCategory || '').toLowerCase().includes(query);
          if (
            !matchesTitle &&
            !matchesCode &&
            !matchesDistrict &&
            !matchesBlock &&
            !matchesVillage &&
            !matchesLocation &&
            !matchesCategory
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (selectedStatus === 'EXPENDITURE') {
          return (b.cumulativeExpenditure || 0) - (a.cumulativeExpenditure || 0);
        }
        return 0;
      });
  }, [projects, selectedCategory, selectedDistrict, selectedStatus, searchTerm]);

  const hasActiveFilters =
    selectedCategory !== 'ALL' ||
    selectedDistrict !== 'ALL' ||
    selectedStatus !== 'ALL' ||
    searchTerm.trim() !== '';

  const handleResetFilters = () => {
    setSelectedCategory('ALL');
    setSelectedDistrict('ALL');
    setSelectedStatus('ALL');
    setSearchTerm('');
  };

  const getStatusBadge = (status?: string) => {
    switch (status?.toUpperCase()) {
      case 'COMPLETED':
        return (
          <CitizenStatusPill tone="teal" icon={<CheckCircle2 className="h-3 w-3" />}>
            Completed
          </CitizenStatusPill>
        );
      case 'IN_PROGRESS':
        return (
          <CitizenStatusPill tone="amber" icon={<Clock className="h-3 w-3" />}>
            In Progress
          </CitizenStatusPill>
        );
      case 'SANCTIONED':
      default:
        return (
          <CitizenStatusPill tone="navy" icon={<FileCheck className="h-3 w-3" />}>
            Sanctioned
          </CitizenStatusPill>
        );
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-44 rounded-2xl civic-skeleton" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <CitizenSkeletonCard key={i} lines={4} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Dark Futuristic Civic Banner */}
      <CitizenHeroBanner
        eyebrow="Citizen Transparency Portal"
        title="Category-Wise Public Works Listing"
        description="Browse approved MPLADS development projects across priority sectors. View project details, financial sanctions, reported physical progress, and photographic evidence."
        actions={
          <button
            onClick={() => onNavigateToMap()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold civic-btn-futuristic"
          >
            <MapPin className="h-4 w-4" />
            <span>Open Interactive GIS Map</span>
          </button>
        }
      >
        {/* Category Switcher Tabs with Exact Reconciled Counts */}
        <div className="pt-4 border-t border-white/10 flex flex-wrap gap-2">
          {categories.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all border ${
                  isActive
                    ? 'bg-[#14B8A6] text-[#0B1729] border-[#5EEAD4] shadow-tealGlow'
                    : 'bg-white/10 text-[#E6EDF5] border-white/15 hover:bg-white/15 backdrop-blur-md'
                }`}
              >
                <span className={isActive ? 'text-[#0B1729]' : 'text-[#5EEAD4]'}>{cat.icon}</span>
                <span>{cat.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    isActive ? 'bg-[#0B1729]/15 text-[#0B1729]' : 'bg-white/15 text-white'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>
      </CitizenHeroBanner>

      {/* Search & Filter Bar */}
      <div className="civic-glass rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="relative md:col-span-5">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#0F8B83]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by project name, ID, village, block, or district..."
              className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[#0B1729] placeholder-[#627D98] focus:outline-none focus:border-[#0F8B83] focus:bg-white transition-colors"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-3.5 py-2.5 text-sm text-[#0B1729] focus:outline-none focus:border-[#0F8B83] focus:bg-white transition-colors"
            >
              <option value="ALL">All Districts ({availableDistricts.length})</option>
              {availableDistricts.map((d) => (
                <option key={d} value={d}>
                  District {d}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-3.5 py-2.5 text-sm text-[#0B1729] focus:outline-none focus:border-[#0F8B83] focus:bg-white transition-colors"
            >
              <option value="ALL">All Execution Statuses</option>
              <option value="COMPLETED">Completed Works</option>
              <option value="ONGOING">Ongoing Works</option>
              <option value="EXPENDITURE">Sorted by Reported Expenditure</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="SANCTIONED">Sanctioned</option>
            </select>
          </div>

          <div className="md:col-span-1 flex justify-end">
            {hasActiveFilters && (
              <button
                onClick={handleResetFilters}
                title="Reset filters"
                className="w-full md:w-auto px-3 py-2.5 bg-[#F3F6FA] hover:bg-[#E6FAF7] text-[#486581] hover:text-[#0B6E68] border border-[#D8E2EC] rounded-xl text-xs font-semibold flex items-center justify-center gap-1 transition-colors"
              >
                <RotateCcw className="h-4 w-4" />
                <span className="md:hidden">Reset</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#486581] pt-3 border-t border-[#E6EDF5]">
          <div>
            Showing <strong className="text-[#0B1729] tabular-nums">{filteredProjects.length}</strong> public development work
            {filteredProjects.length === 1 ? '' : 's'}
            {selectedCategory !== 'ALL' && (
              <span>
                {' '}
                in <strong className="text-[#0F8B83]">{categories.find((c) => c.id === selectedCategory)?.name}</strong>
              </span>
            )}
            {selectedDistrict !== 'ALL' && <span> in District {selectedDistrict}</span>}
          </div>
          {selectedCategory === 'OTHER' && (
            <div className="text-[11px] text-[#627D98] italic">
              Displaying all eligible non-standard public infrastructure sectors
            </div>
          )}
        </div>
      </div>

      {/* Project Cards Grid */}
      {filteredProjects.length === 0 ? (
        <div className="civic-panel-3d p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#F3F6FA] border border-[#D8E2EC] flex items-center justify-center mx-auto text-[#0F8B83]">
            <Filter className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-[#0B1729]">
              {selectedCategory === 'HEALTH' ? '0 Public Works in Health' : 'No Public Works Found'}
            </h3>
            <p className="text-sm text-[#486581] max-w-md mx-auto">
              {selectedCategory === 'HEALTH'
                ? 'No development works are currently cataloged under the Health sector for this jurisdiction. All reported counts reconcile strictly with verified records.'
                : 'No development works matched your current search filters. Try adjusting your search term or clearing active filters.'}
            </p>
          </div>
          <button
            onClick={handleResetFilters}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold civic-btn-futuristic"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Reset All Filters</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProjects.map((project: PublicProjectDetailDto) => {
            const hasPhotos = project.photos && project.photos.length > 0;
            const primaryPhoto = hasPhotos ? project.photos[0] : null;
            const isOther = isOtherCategory(project.workCategory);
            const actualCategoryLabel = formatCategoryLabel(project.workCategory);
            const progressPct = Math.min(100, Math.max(0, project.reportedPhysicalProgressPct || 0));

            return (
              <CivicTiltCard
                key={project.id}
                glare
                maxTilt={3.5}
                className="civic-panel-3d flex flex-col justify-between group"
              >
                <div>
                  {/* Card Thumbnail / Evidence Preview */}
                  <div className="relative h-44 bg-gradient-to-br from-[#0B1729] via-[#102A43] to-[#0F4D5A] overflow-hidden flex items-center justify-center">
                    {primaryPhoto &&
                    (primaryPhoto.photoUrl.startsWith('http') || primaryPhoto.photoUrl.startsWith('data:')) ? (
                      <img
                        src={primaryPhoto.photoUrl}
                        alt={primaryPhoto.caption || project.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="text-center p-4 space-y-1.5 text-white relative z-10">
                        <div className="h-11 w-11 rounded-2xl bg-white/10 border border-white/20 backdrop-blur-md flex items-center justify-center mx-auto">
                          <Camera className="h-5 w-5 text-[#5EEAD4]" />
                        </div>
                        <div className="text-xs font-bold text-white">
                          {hasPhotos ? primaryPhoto?.caption || 'Milestone Site Evidence' : 'Photographic Record'}
                        </div>
                        <div className="text-[11px] text-[#9FB3C8]">
                          {hasPhotos ? `${project.photos.length} Verified Photo(s)` : 'Scheduled for milestone upload'}
                        </div>
                      </div>
                    )}

                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#0B1729]/75 via-transparent to-[#0B1729]/30 pointer-events-none"
                    />

                    {/* Category Tag */}
                    <div className="absolute top-3 left-3 flex flex-col gap-1 items-start z-10">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#0B1729]/85 backdrop-blur-md text-[#5EEAD4] border border-white/15">
                        {actualCategoryLabel}
                      </span>
                      {isOther && (
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D]">
                          Sector: Other Works
                        </span>
                      )}
                    </div>

                    {/* Status Badge */}
                    <div className="absolute top-3 right-3 z-10">{getStatusBadge(project.status)}</div>

                    {/* Progress pill */}
                    <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between gap-2 bg-[#0B1729]/80 backdrop-blur-md border border-white/15 rounded-xl px-3 py-1.5 text-[11px] font-semibold text-white">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#14B8A6]" />
                        <span>Reported Physical Progress</span>
                      </span>
                      <span className="font-mono font-bold text-[#5EEAD4] tabular-nums">{progressPct}%</span>
                    </div>
                  </div>

                  {/* Card Content */}
                  <div className="p-5 space-y-3.5">
                    <div className="flex items-center justify-between text-[11px] text-[#627D98]">
                      <span className="font-mono font-semibold bg-[#F3F6FA] border border-[#D8E2EC] px-2 py-0.5 rounded-md text-[#102A43]">
                        {project.workCode}
                      </span>
                      <span>District: {project.district}</span>
                    </div>

                    <h3
                      onClick={() => onSelectProject(project.id)}
                      className="text-base font-bold text-[#0B1729] line-clamp-2 hover:text-[#0F8B83] cursor-pointer transition-colors leading-snug"
                    >
                      {project.title}
                    </h3>

                    <div className="flex items-start gap-1.5 text-xs text-[#486581]">
                      <MapPin className="h-3.5 w-3.5 text-[#0F8B83] shrink-0 mt-0.5" />
                      <span className="line-clamp-1">
                        {project.villageTown ? `${project.villageTown}, ` : ''}
                        {project.blockTehsil ? `Block ${project.blockTehsil}, ` : ''}
                        {project.district}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 p-3 bg-[#F3F6FA] border border-[#E6EDF5] rounded-xl text-xs">
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#627D98]">
                          Sanctioned
                        </span>
                        <strong className="text-[#0B1729] font-bold tabular-nums">
                          {formatINR(project.sanctionedAmount || 0)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#627D98]">
                          Reported Spend
                        </span>
                        <strong className="text-[#0F8B83] font-bold tabular-nums">
                          {formatINR(project.cumulativeExpenditure || 0)}
                        </strong>
                      </div>
                    </div>

                    <div className="w-full bg-[#E6EDF5] rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-[#0F8B83] to-[#14B8A6] h-full rounded-full transition-all duration-500"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5">
                  <button
                    onClick={() => onSelectProject(project.id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#0B1729] hover:bg-[#0F8B83] text-white rounded-xl text-xs font-semibold transition-colors"
                  >
                    <span>View Details</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </CivicTiltCard>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default PublicProjectListPage;
