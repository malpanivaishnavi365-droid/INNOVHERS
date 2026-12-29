import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  MapPin,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck,
  Camera,
  ShieldCheck,
  Compass,
  AlertCircle,
  IndianRupee,
  ChevronRight,
  Home,
  AlertTriangle,
} from 'lucide-react';
import {
  PublicProjectDetailDto,
  CANONICAL_PUBLIC_PROJECTS,
  fetchPublicProjectsList,
  isOtherCategory,
} from '../data/publicProjects';
import { formatINR } from '../components/cards/FinancialSummaryCard';
import { QrCodeSvg } from '../components/QrCodeSvg';
import {
  CitizenStatusPill,
  CitizenSkeletonCard,
} from '../components/citizen/CitizenPrimitives';

interface PublicProjectDetailPageProps {
  projectId: string;
  onBack: () => void;
  onNavigateToMap: (projectId?: string) => void;
  onNavigateToHome?: () => void;
  onNavigateToObservation?: (projectId: string) => void;
}

const calculateDistanceMeters = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
};

export const PublicProjectDetailPage: React.FC<PublicProjectDetailPageProps> = ({
  projectId,
  onBack,
  onNavigateToMap,
  onNavigateToHome,
  onNavigateToObservation,
}) => {
  const [project, setProject] = useState<PublicProjectDetailDto | undefined>(() =>
    CANONICAL_PUBLIC_PROJECTS.find((p) => p.id === projectId || p.workCode === projectId)
  );
  const [loading, setLoading] = useState<boolean>(!project);
  const [photoStageFilter, setPhotoStageFilter] = useState<'ALL' | 'BEFORE' | 'DURING' | 'AFTER'>('ALL');

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const list = await fetchPublicProjectsList();
        const match = list.find((p) => p.id === projectId || p.workCode === projectId);
        if (isMounted && match) {
          setProject(match);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    load();
    return () => {
      isMounted = false;
    };
  }, [projectId]);

  if (loading) {
    return (
      <div className="space-y-6 my-4">
        <div className="h-44 rounded-2xl civic-skeleton" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <CitizenSkeletonCard lines={4} />
            <CitizenSkeletonCard lines={4} />
          </div>
          <CitizenSkeletonCard lines={6} />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="civic-panel-3d p-12 text-center space-y-4 my-6">
        <div className="h-14 w-14 rounded-2xl bg-[#FEE2E2] text-[#991B1B] flex items-center justify-center mx-auto">
          <AlertCircle className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-[#0B1729]">Project Not Found</h2>
        <p className="text-sm text-[#486581] max-w-md mx-auto">
          The requested public project record ({projectId}) could not be located in the citizen registry.
        </p>
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold civic-btn-futuristic"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Public Works Listing</span>
        </button>
      </div>
    );
  }

  const formatCategoryLabel = (cat?: string): string => {
    if (!cat) return 'Public Infrastructure';
    return cat
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const isOther = isOtherCategory(project.workCategory);
  const actualCategoryLabel = formatCategoryLabel(project.workCategory);
  const hasValidCoordinates =
    project.latitude !== null &&
    project.latitude !== undefined &&
    project.longitude !== null &&
    project.longitude !== undefined &&
    !isNaN(project.latitude) &&
    !isNaN(project.longitude);

  const getStatusBadge = (status?: string) => {
    switch (status?.toUpperCase()) {
      case 'COMPLETED':
        return (
          <CitizenStatusPill tone="teal" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
            Work Completed
          </CitizenStatusPill>
        );
      case 'IN_PROGRESS':
        return (
          <CitizenStatusPill tone="amber" icon={<Clock className="h-3.5 w-3.5" />}>
            Under Execution
          </CitizenStatusPill>
        );
      case 'SANCTIONED':
      default:
        return (
          <CitizenStatusPill tone="navy" icon={<FileCheck className="h-3.5 w-3.5" />}>
            Sanction Approved
          </CitizenStatusPill>
        );
    }
  };

  const progressPct = Math.min(100, Math.max(0, project.reportedPhysicalProgressPct || 0));
  const expenditurePct =
    project.sanctionedAmount && project.sanctionedAmount > 0
      ? Math.round(((project.cumulativeExpenditure || 0) / project.sanctionedAmount) * 100)
      : 0;

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Breadcrumbs */}
      <nav className="flex flex-wrap items-center gap-2 text-xs text-[#486581]">
        <button
          onClick={onNavigateToHome || onBack}
          className="hover:text-[#0F8B83] flex items-center gap-1 transition-colors font-medium"
        >
          <Home className="h-3.5 w-3.5" />
          <span>Home</span>
        </button>
        <ChevronRight className="h-3.5 w-3.5 text-[#829AB1]" />
        <button onClick={onBack} className="hover:text-[#0F8B83] transition-colors font-medium">
          Public Works
        </button>
        <ChevronRight className="h-3.5 w-3.5 text-[#829AB1]" />
        <span className="font-semibold text-[#0B1729] font-mono">{project.workCode}</span>
      </nav>

      {/* Dark Navy Dossier Hero Header */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0B1729] text-white border border-[#14B8A6]/25 shadow-civic3d p-6 md:p-8 space-y-5">
        <div className="absolute inset-0 civic-grid-bg opacity-35 pointer-events-none" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="absolute -top-20 right-10 h-56 w-56 rounded-full bg-[#14B8A6]/20 blur-3xl pointer-events-none"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-3 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold bg-white/10 border border-white/20 px-2.5 py-1 rounded-lg text-[#5EEAD4]">
                {project.workCode}
              </span>
              {getStatusBadge(project.status)}
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#14B8A6]/20 text-[#99F6E4] border border-[#5EEAD4]/35">
                {actualCategoryLabel}
              </span>
              {isOther && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D]">
                  Sector: Other Works
                </span>
              )}
            </div>

            <h1 className="text-xl md:text-3xl font-extrabold text-white leading-snug tracking-tight">
              {project.title}
            </h1>

            {project.description && (
              <p className="text-sm text-[#CBD5E1] leading-relaxed max-w-3xl">
                {project.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-xl text-xs font-semibold transition-colors backdrop-blur-md"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Listing</span>
            </button>
            <button
              onClick={() => onNavigateToMap(project.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold civic-btn-futuristic"
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>Locate on Map</span>
            </button>
          </div>
        </div>
      </section>

      {/* Primary Dossier Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Two Columns */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card A: Physical Execution & Verification Status */}
          <div className="civic-panel-3d p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6EDF5] pb-3.5">
              <h2 className="text-base font-bold text-[#0B1729] flex items-center gap-2">
                <CheckCircle2 className="h-4.5 w-4.5 text-[#0F8B83]" />
                <span>Physical Execution &amp; Verification Status</span>
              </h2>
              <span className="text-sm font-extrabold text-[#0F8B83] tabular-nums">
                {project.reportedPhysicalProgressPct ?? 0}% Reported
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs text-[#486581]">
                <span>Executing Agency Reported Completion</span>
                <span className="font-bold text-[#0B1729] tabular-nums">
                  {project.reportedPhysicalProgressPct ?? 0}%
                </span>
              </div>
              <div className="w-full bg-[#E6EDF5] rounded-full h-3 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-[#0F8B83] to-[#14B8A6] h-full rounded-full transition-all duration-700"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#F3F6FA] border border-[#D8E2EC] space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B1729]">
                <ShieldCheck className="h-4 w-4 text-[#0F8B83]" />
                <span>Independent Verification Assessment:</span>
              </div>
              <p className="text-xs sm:text-sm text-[#334E68] leading-relaxed">
                {project.independentVerificationStatus ||
                  'Field inspection scheduled in accordance with MoSPI verification protocols. Physical milestone audit in progress.'}
              </p>
              {project.verificationReportDate && (
                <div className="text-[11px] text-[#627D98] pt-2 border-t border-[#D8E2EC]">
                  Last verified on: <strong className="text-[#0B1729]">{project.verificationReportDate}</strong>
                </div>
              )}
            </div>
          </div>

          {/* Card B: Administrative & Geographic Location */}
          <div className="civic-panel-3d p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EDF5] pb-3.5">
              <h2 className="text-base font-bold text-[#0B1729] flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#0F8B83]" />
                <span>Administrative &amp; Geographic Location</span>
              </h2>
              {hasValidCoordinates ? (
                <CitizenStatusPill tone="teal" icon={<CheckCircle2 className="h-3 w-3" />}>
                  GPS Recorded
                </CitizenStatusPill>
              ) : (
                <CitizenStatusPill tone="amber" icon={<AlertTriangle className="h-3 w-3" />}>
                  GPS Pending
                </CitizenStatusPill>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              {[
                { label: 'State', value: project.state || 'Uttar Pradesh' },
                { label: 'District', value: project.district },
                { label: 'Block / Tehsil', value: project.blockTehsil || 'N/A' },
                { label: 'Village / Town', value: project.villageTown || 'N/A' },
              ].map((item) => (
                <div key={item.label} className="p-3 bg-[#F3F6FA] rounded-xl border border-[#E6EDF5]">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#627D98]">
                    {item.label}
                  </span>
                  <strong className="text-[#0B1729] text-sm">{item.value}</strong>
                </div>
              ))}
            </div>

            {project.locationDescription && (
              <div className="text-xs text-[#486581] bg-[#F3F6FA] p-3.5 rounded-xl border border-[#E6EDF5]">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#627D98] mb-0.5">
                  Specific Site Description
                </span>
                <span className="text-[#0B1729] font-medium">{project.locationDescription}</span>
              </div>
            )}

            {hasValidCoordinates ? (
              <div className="p-3.5 bg-[#E6FAF7] border border-[#99E6DC] rounded-xl text-xs flex items-center gap-3">
                <MapPin className="h-4 w-4 text-[#0F8B83] shrink-0" />
                <div>
                  <div className="font-bold text-[#0B6E68]">Official Sanction Coordinates</div>
                  <div className="font-mono text-[#0B1729] text-[11px]">
                    Lat: {project.latitude?.toFixed(5)}° N • Lon: {project.longitude?.toFixed(5)}° E
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-[#FEF3C7]/60 border border-[#FCD34D] rounded-xl text-xs space-y-1">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-[#92400E]">
                      Exact map location is not available for this project.
                    </div>
                    <div className="text-[11px] text-[#78350F] mt-0.5">
                      GPS coordinates are pending formal sanction survey. Administrative location:{' '}
                      {project.villageTown ? `${project.villageTown}, ` : ''}
                      {project.blockTehsil ? `Block ${project.blockTehsil}, ` : ''}
                      {project.district}.
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Card C: Approved Photographic Evidence Gallery */}
          <div className="civic-panel-3d p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EDF5] pb-3.5">
              <div>
                <h2 className="text-base font-bold text-[#0B1729] flex items-center gap-2">
                  <Camera className="h-4 w-4 text-[#0F8B83]" />
                  <span>Approved Milestone Photographic Evidence</span>
                </h2>
                <p className="text-xs text-[#486581] mt-0.5">
                  Geotagged site inspection records uploaded by authorized field officers
                </p>
              </div>
              <CitizenStatusPill tone="navy">
                {project.photos.length} Record{project.photos.length === 1 ? '' : 's'}
              </CitizenStatusPill>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {[
                { key: 'ALL', label: 'All Stages' },
                { key: 'BEFORE', label: 'Before Construction' },
                { key: 'DURING', label: 'During Construction' },
                { key: 'AFTER', label: 'After Construction' },
              ].map((st) => (
                <button
                  key={st.key}
                  onClick={() => setPhotoStageFilter(st.key as 'ALL' | 'BEFORE' | 'DURING' | 'AFTER')}
                  className={`px-3.5 py-1.5 rounded-full font-semibold border transition ${
                    photoStageFilter === st.key
                      ? 'bg-[#0B1729] text-white border-[#0B1729]'
                      : 'bg-[#F3F6FA] text-[#486581] border-[#D8E2EC] hover:border-[#0F8B83]/50 hover:text-[#0B1729]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {(() => {
              const stageMatches = (stageName?: string | null) => {
                if (photoStageFilter === 'ALL') return true;
                const s = (stageName || '').toUpperCase();
                if (photoStageFilter === 'BEFORE') return s.includes('BEFORE') || s.includes('PRE');
                if (photoStageFilter === 'AFTER')
                  return s.includes('AFTER') || s.includes('COMPLET') || s.includes('FINISH');
                return (
                  !s.includes('BEFORE') &&
                  !s.includes('PRE') &&
                  !s.includes('AFTER') &&
                  !s.includes('COMPLET') &&
                  !s.includes('FINISH')
                );
              };
              const visiblePhotos = project.photos.filter((ph) => stageMatches(ph.stageName));
              if (visiblePhotos.length === 0) {
                return (
                  <div className="p-8 text-center bg-[#F3F6FA] border border-dashed border-[#D8E2EC] rounded-2xl space-y-2">
                    <Camera className="h-8 w-8 text-[#627D98] mx-auto opacity-75" />
                    <div className="text-sm font-bold text-[#0B1729]">
                      {project.photos.length === 0
                        ? 'Photographic Record Scheduled'
                        : 'No Photographs for Selected Stage'}
                    </div>
                    <p className="text-xs text-[#486581] max-w-sm mx-auto">
                      Photographs are grouped by Before, During, and After construction stages. GPS metadata alone does not independently prove construction authenticity.
                    </p>
                  </div>
                );
              }
              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {visiblePhotos.map((photo, idx) => {
                    const hasGps = photo.hasExif && photo.latitude !== null && photo.longitude !== null;
                    const distanceOffset =
                      hasGps && project.latitude && project.longitude
                        ? calculateDistanceMeters(
                            project.latitude,
                            project.longitude,
                            photo.latitude!,
                            project.longitude!
                          )
                        : null;

                    return (
                      <div
                        key={photo.id || idx}
                        className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#14B8A6] transition-all group"
                      >
                        <div>
                          <div className="relative h-44 bg-gradient-to-br from-[#0B1729] to-[#102A43] flex items-center justify-center overflow-hidden">
                            {photo.photoUrl.startsWith('http') || photo.photoUrl.startsWith('data:') ? (
                              <img
                                src={photo.photoUrl}
                                alt={photo.caption || 'Project evidence photograph'}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              />
                            ) : (
                              <div className="text-center p-4 space-y-1 text-white">
                                <Camera className="h-8 w-8 mx-auto text-[#5EEAD4]" />
                                <div className="text-xs font-bold">{photo.caption || 'Milestone Record'}</div>
                                <div className="text-[10px] font-mono text-[#9FB3C8]">
                                  Vault: {photo.photoUrl.split('/').pop()}
                                </div>
                              </div>
                            )}

                            <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#0B1729]/85 backdrop-blur-md text-[#5EEAD4] border border-white/15">
                              Stage: {photo.stageName || 'INSPECTION'}
                            </span>

                            <div className="absolute top-2.5 right-2.5">
                              {hasGps ? (
                                <CitizenStatusPill tone="teal" icon={<CheckCircle2 className="h-3 w-3" />}>
                                  GPS Tag Verified
                                </CitizenStatusPill>
                              ) : (
                                <CitizenStatusPill tone="amber" icon={<Clock className="h-3 w-3" />}>
                                  GPS Unavailable
                                </CitizenStatusPill>
                              )}
                            </div>
                          </div>

                          <div className="p-4 space-y-2 text-xs">
                            <p className="text-xs font-bold text-[#0B1729] line-clamp-2">
                              {photo.caption || 'Field verification photograph'}
                            </p>

                            <div className="space-y-1 text-[11px] text-[#486581] pt-2 border-t border-[#D8E2EC]">
                              <div className="flex items-center justify-between">
                                <span className="text-[#627D98]">Captured:</span>
                                <span className="font-mono text-[#0B1729]">
                                  {photo.capturedAt
                                    ? new Date(photo.capturedAt).toLocaleString('en-IN', {
                                        dateStyle: 'medium',
                                        timeStyle: 'short',
                                      })
                                    : 'Recorded on site'}
                                </span>
                              </div>

                              {hasGps && (
                                <div className="space-y-0.5 pt-1">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[#627D98]">Photo Coordinates:</span>
                                    <span className="font-mono text-[#0B1729] text-[10px]">
                                      {photo.latitude?.toFixed(5)}°, {photo.longitude?.toFixed(5)}°
                                    </span>
                                  </div>

                                  {distanceOffset !== null && (
                                    <div className="flex items-center justify-between">
                                      <span className="text-[#627D98]">Site Distance Offset:</span>
                                      <span
                                        className={`font-semibold text-[10px] ${
                                          distanceOffset <= 50
                                            ? 'text-[#0F8B83]'
                                            : distanceOffset <= 100
                                            ? 'text-[#B45309]'
                                            : 'text-[#B91C1C]'
                                        }`}
                                      >
                                        {distanceOffset}m from site{' '}
                                        {distanceOffset <= 50 ? '(Within 50m tolerance)' : ''}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}

                              {photo.azimuthDegrees !== undefined && (
                                <div className="flex items-center justify-between pt-0.5">
                                  <span className="text-[#627D98] flex items-center gap-1">
                                    <Compass className="h-3 w-3 text-[#0F8B83]" />
                                    Azimuth Bearing:
                                  </span>
                                  <span className="font-mono text-[#0B1729] text-[10px]">
                                    {photo.azimuthDegrees}°
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Right Column: Financial, Timeline, Governance & QR */}
        <div className="space-y-6">
          {/* Card D: Financial Overview */}
          <div className="civic-panel-3d p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#0B1729] flex items-center gap-2 border-b border-[#E6EDF5] pb-3">
              <IndianRupee className="h-4 w-4 text-[#0F8B83]" />
              <span>Financial Overview</span>
            </h2>

            <div className="space-y-3">
              <div className="p-3.5 bg-[#F3F6FA] rounded-xl border border-[#E6EDF5]">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#627D98]">
                  Administrative Sanction Cost
                </span>
                <span className="text-lg font-extrabold text-[#0B1729] tabular-nums">
                  {formatINR(project.sanctionedAmount || 0)}
                </span>
              </div>

              <div className="p-3.5 bg-[#E6FAF7]/70 rounded-xl border border-[#99E6DC] space-y-2">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#0B6E68]">
                  Reported Cumulative Expenditure
                </span>
                <span className="text-lg font-extrabold text-[#0B6E68] tabular-nums">
                  {formatINR(project.cumulativeExpenditure || 0)}
                </span>
                <div className="w-full bg-white rounded-full h-1.5 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#0F8B83] to-[#14B8A6] rounded-full"
                    style={{ width: `${Math.min(100, Math.max(0, expenditurePct))}%` }}
                  />
                </div>
                <div className="text-[11px] text-[#334E68]">
                  Utilization: <strong className="text-[#0B1729]">{expenditurePct}%</strong> of sanctioned funds
                </div>
              </div>

              {project.estimatedCost && project.estimatedCost !== project.sanctionedAmount && (
                <div className="p-3.5 bg-[#F3F6FA] rounded-xl border border-[#E6EDF5]">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#627D98]">
                    Original Estimated Cost
                  </span>
                  <span className="text-sm font-bold text-[#334E68] tabular-nums">
                    {formatINR(project.estimatedCost)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Card E: Public Project Timeline */}
          <div className="civic-panel-3d p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#0B1729] flex items-center gap-2 border-b border-[#E6EDF5] pb-3">
              <Calendar className="h-4 w-4 text-[#0F8B83]" />
              <span>Public Project Timeline</span>
            </h2>

            <div className="relative pl-6 space-y-4 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-[#D8E2EC]">
              {[
                { label: 'MP Recommendation', value: project.recommendedDate || 'Not Available', color: 'bg-[#0F8B83]' },
                { label: 'Administrative Sanction', value: project.sanctionDate || 'Not Available', color: 'bg-[#0F8B83]' },
                { label: 'Work Order / Commencement', value: project.workOrderDate || 'Recorded on Site', color: 'bg-[#14B8A6]' },
                { label: 'Stipulated Completion Date', value: project.stipulatedCompletionDate || 'Not Specified', color: 'bg-[#B45309]' },
                {
                  label: 'Final Handover / Completion',
                  value: project.actualCompletionDate || (project.status === 'COMPLETED' ? 'Completed' : 'Under Execution'),
                  color: project.status === 'COMPLETED' ? 'bg-[#0F8B83]' : 'bg-[#BCCCDC]',
                },
              ].map((step) => (
                <div key={step.label} className="relative">
                  <span
                    className={`absolute -left-6 top-1 w-3 h-3 rounded-full ${step.color} ring-4 ring-white`}
                  />
                  <div className="text-xs">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#627D98] block">
                      {step.label}
                    </span>
                    <strong className="text-[#0B1729] text-sm">{step.value}</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Card F: Reported vs Independently Verified */}
          <div className="civic-panel-3d p-5 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-[#0B1729] flex items-center gap-2 border-b border-[#E6EDF5] pb-2.5">
              <ShieldCheck className="h-4 w-4 text-[#0F8B83]" />
              <span>Reported vs. Independently Verified</span>
            </h2>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#486581]">Verification Status:</span>
                <CitizenStatusPill tone="amber">
                  {project.cumulativeExpenditure && project.cumulativeExpenditure > 0
                    ? 'Payment Released (Agency Reported)'
                    : project.reportedPhysicalProgressPct && project.reportedPhysicalProgressPct > 0
                    ? 'Agency Reported'
                    : 'Verification Pending'}
                </CitizenStatusPill>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#486581]">Source:</span>
                <span className="font-semibold text-[#0B1729]">Implementing Agency / Public Record</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#486581]">Last Updated:</span>
                <span className="font-mono text-[#0B1729]">{project.sanctionDate || 'Not available'}</span>
              </div>
            </div>
            <p className="text-[11px] text-[#486581] bg-[#F3F6FA] p-3 rounded-xl border border-[#E6EDF5] leading-relaxed">
              Payment release and agency-reported completion are <strong>not</strong> independent physical verification. Independent Field Verification is shown only when supported by an authorized inspection record.
            </p>
          </div>

          {/* Card G: Financial & Delay Explainer */}
          <div className="civic-panel-3d p-5 space-y-2.5 text-xs">
            <h2 className="text-sm font-bold text-[#0B1729] flex items-center gap-2 border-b border-[#E6EDF5] pb-2.5">
              <IndianRupee className="h-4 w-4 text-[#B45309]" />
              <span>Financial &amp; Delay Explainer</span>
            </h2>
            <div className="space-y-2 text-[11px] text-[#486581] leading-relaxed">
              <div>
                <strong className="text-[#0B1729]">Sanctioned Amount:</strong> {formatINR(project.sanctionedAmount)} (upper fiscal ceiling approved by District Authority).
              </div>
              <div>
                <strong className="text-[#0B1729]">Reported Expenditure:</strong> {formatINR(project.cumulativeExpenditure)} (funds reported released/spent; does not automatically equal remaining payable balance or physical progress).
              </div>
              <div>
                <strong className="text-[#0B1729]">Approved Deadline:</strong>{' '}
                {project.stipulatedCompletionDate || 'Not available in public record'}
                {project.actualCompletionDate ? ` • Actual Completion: ${project.actualCompletionDate}` : ''}
              </div>
            </div>
          </div>

          {/* Card H: Asset Handover & Maintenance */}
          <div className="civic-panel-3d p-5 space-y-2.5 text-xs">
            <h2 className="text-sm font-bold text-[#0B1729] border-b border-[#E6EDF5] pb-2.5">
              Asset Handover &amp; Maintenance
            </h2>
            <div className="space-y-1.5 text-[11px] text-[#486581]">
              <div className="flex justify-between gap-2">
                <span>Implementing Agency:</span>
                <strong className="text-[#0B1729] text-right">{project.implementingAgencyName || 'Not available'}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span>User / Maintenance Agency:</span>
                <strong className="text-[#0B1729]">Not available in public record</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span>Handover Date &amp; Register Ref:</span>
                <strong className="text-[#0B1729]">Not available</strong>
              </div>
            </div>
          </div>

          {/* Card I: QR Code */}
          <div className="civic-panel-3d p-5 text-xs text-[#486581] space-y-3">
            <div className="font-bold text-[#0B1729] text-sm">Public Project QR Link</div>
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="p-2 rounded-xl bg-[#F3F6FA] border border-[#D8E2EC] shrink-0">
                <QrCodeSvg
                  value={`${typeof window !== 'undefined' ? window.location.origin : ''}/?tab=detail&project=${encodeURIComponent(project.id)}`}
                  size={112}
                  label={`QR Code for ${project.workCode}`}
                />
              </div>
              <div className="space-y-1.5 text-[11px]">
                <div className="font-mono text-[10px] break-all bg-[#F3F6FA] p-2.5 rounded-xl border border-[#E6EDF5] text-[#0B1729]">
                  {`${typeof window !== 'undefined' ? window.location.origin : ''}/?tab=detail&project=${project.id}`}
                </div>
                <p className="leading-relaxed">
                  Generated for public citizen access without tokens. Does not claim an official QR board is physically installed at the site.
                </p>
              </div>
            </div>
          </div>

          {/* Card J: Separate Ground Observation CTA */}
          {onNavigateToObservation && (
            <button
              onClick={() => onNavigateToObservation(project.id)}
              className="w-full py-3 px-4 bg-[#0B1729] hover:bg-[#0F8B83] text-white rounded-xl text-xs font-bold transition-colors shadow-civic3d"
            >
              Report Factual Ground Observation on This Work →
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default PublicProjectDetailPage;
