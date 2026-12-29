import React, { useEffect, useState, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, Circle, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Layers,
  MapPin,
  Camera,
  Calendar,
  AlertCircle,
  RefreshCw,
  Navigation,
  ShieldCheck,
  Building,
  ChevronRight,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import { ProjectSummaryDto, PhotoEvidenceDto } from '../types/project';
import { formatINR } from '../components/cards/FinancialSummaryCard';
import { fetchProjects, fetchProjectEvidence } from '../api/projects';
import { fetchPublicProjectsApi } from '../api/citizen';
import { useActiveUser } from '../hooks/useActiveUser';
import {
  CANONICAL_PUBLIC_PROJECTS,
  isOtherCategory,
} from '../data/publicProjects';

interface ProjectMapPageProps {
  onSelectProject?: (projectId: string) => void;
  initialProjectId?: string;
  initialCategory?: string;
  initialSearch?: string;
}

const hasValidCoordinates = (p: ProjectSummaryDto): boolean =>
  typeof p.latitude === 'number' &&
  typeof p.longitude === 'number' &&
  Number.isFinite(p.latitude) &&
  Number.isFinite(p.longitude) &&
  Math.abs(p.latitude) <= 90 &&
  Math.abs(p.longitude) <= 180 &&
  !(p.latitude === 0 && p.longitude === 0);

// Haversine formula to compute geodesic distance in meters between two coordinates
export const calculateDistanceMeters = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371e3; // Earth radius in meters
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

// Ground-truth fallback evidence repository derived from canonical project dataset
const FIXTURE_EVIDENCE: Record<string, PhotoEvidenceDto[]> = CANONICAL_PUBLIC_PROJECTS.reduce(
  (acc, p) => {
    acc[p.id] = p.photos || [];
    return acc;
  },
  {} as Record<string, PhotoEvidenceDto[]>
);

// MapController to handle container resize invalidation and camera view animation
const MapResizeController: React.FC<{
  districtCenter: [number, number];
  targetPosition: [number, number] | null;
  targetZoom?: number;
}> = ({ districtCenter, targetPosition, targetZoom }) => {
  const map = useMap();

  useEffect(() => {
    // Invalidate container size across layout settle windows
    map.invalidateSize();
    const timers = [
      setTimeout(() => map.invalidateSize(), 50),
      setTimeout(() => map.invalidateSize(), 150),
      setTimeout(() => map.invalidateSize(), 350),
      setTimeout(() => map.invalidateSize(), 700),
    ];

    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', onResize);
    };
  }, [map]);

  useEffect(() => {
    if (targetPosition) {
      map.flyTo(targetPosition, targetZoom || 15, { duration: 0.8 });
    } else {
      map.setView(districtCenter, 12, { animate: true });
    }
  }, [districtCenter, targetPosition, targetZoom, map]);

  return null;
};

export const ProjectMapPage: React.FC<ProjectMapPageProps> = ({
  onSelectProject,
  initialProjectId,
  initialCategory = 'ALL',
  initialSearch = '',
}) => {
  const activeUser = useActiveUser();
  const isPrivilegedUser = activeUser.role !== 'GUEST' && activeUser.role !== 'FIELD_INSPECTOR';

  // Read target project ID from prop OR URL search parameter
  const queryProjectId = useMemo(() => {
    if (initialProjectId) return initialProjectId;
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('project') || undefined;
    } catch {
      return undefined;
    }
  }, [initialProjectId]);

  const [projects, setProjects] = useState<ProjectSummaryDto[]>([]);
  const [districtFilter, setDistrictFilter] = useState<string>(() => {
    if (queryProjectId) {
      const match = CANONICAL_PUBLIC_PROJECTS.find(
        (p) => p.id === queryProjectId || p.workCode === queryProjectId
      );
      if (match?.district) return match.district;
    }
    return 'Varanasi';
  });
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>(() =>
    initialProjectId ? 'ALL' : (initialCategory || 'ALL').toUpperCase()
  );
  const [searchQuery, setSearchQuery] = useState<string>(initialSearch || '');
  const [selectedBufferRadius, setSelectedBufferRadius] = useState<number>(50); // meters
  const [mapTileProvider, setMapTileProvider] = useState<'voyager' | 'osm'>('osm');

  const [selectedProject, setSelectedProject] = useState<ProjectSummaryDto | null>(() => {
    if (queryProjectId) {
      const match = CANONICAL_PUBLIC_PROJECTS.find(
        (p) => p.id === queryProjectId || p.workCode === queryProjectId
      );
      if (match) return match;
    }
    return null;
  });
  const [photos, setPhotos] = useState<PhotoEvidenceDto[]>([]);
  const [selectedPhoto, setSelectedPhoto] = useState<PhotoEvidenceDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [photosLoading, setPhotosLoading] = useState<boolean>(false);

  // Sync when queryProjectId or initialProjectId changes
  useEffect(() => {
    if (queryProjectId) {
      setCategoryFilter('ALL');
      setStatusFilter('ALL');
      setSearchQuery('');
      const match = CANONICAL_PUBLIC_PROJECTS.find(
        (p) => p.id === queryProjectId || p.workCode === queryProjectId
      );
      if (match) {
        if (match.district && match.district !== districtFilter) {
          setDistrictFilter(match.district);
        }
        setSelectedProject(match);
        setSelectedPhoto(null);
      }
    }
  }, [queryProjectId]);

  useEffect(() => {
    if (!initialProjectId) {
      setCategoryFilter((initialCategory || 'ALL').toUpperCase());
    }
  }, [initialCategory, initialProjectId]);

  useEffect(() => {
    if (!initialProjectId) {
      setSearchQuery(initialSearch || '');
    }
  }, [initialSearch, initialProjectId]);

  // Default coordinate center by district
  const districtCenter: [number, number] = useMemo(() => {
    return districtFilter === 'Gorakhpur' ? [26.7606, 83.3732] : [25.3176, 82.9739];
  }, [districtFilter]);

  // Load project markers
  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res =
          activeUser.role === 'GUEST'
            ? await fetchPublicProjectsApi({ district: districtFilter, size: 50 })
            : await fetchProjects({ district: districtFilter, size: 50 });
        if (res.content && res.content.length > 0) {
          const uniqueMap = new Map<string, ProjectSummaryDto>();
          res.content.forEach((item) => {
            if (item && item.id && !uniqueMap.has(item.id)) {
              uniqueMap.set(item.id, item);
            }
          });
          setProjects(Array.from(uniqueMap.values()));
        } else {
          // If response empty, fall back to verified canonical dataset for district
          const districtMatches = CANONICAL_PUBLIC_PROJECTS.filter((p) => p.district === districtFilter);
          setProjects(districtMatches);
        }
      } catch {
        // Guest user or offline: load verified public baseline projects
        const districtMatches = CANONICAL_PUBLIC_PROJECTS.filter((p) => p.district === districtFilter);
        setProjects(districtMatches);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [districtFilter]);

  // Preserve selected project on load without overwriting with projects[0]
  useEffect(() => {
    if (projects.length > 0) {
      if (selectedProject) {
        const matchInCurrent = projects.find(
          (p) => p.id === selectedProject.id || p.workCode === selectedProject.workCode
        );
        if (matchInCurrent) {
          setSelectedProject(matchInCurrent);
          return;
        }
      }

      if (queryProjectId) {
        const targetMatch = projects.find(
          (p) => p.id === queryProjectId || p.workCode === queryProjectId
        );
        if (targetMatch) {
          setSelectedProject(targetMatch);
          return;
        }
      }

      // Only default to first project if NO specific project was targeted
      if (!queryProjectId && !selectedProject) {
        setSelectedProject(projects[0]);
        setSelectedPhoto(null);
      }
    }
  }, [projects, queryProjectId]);

  // Load photographs for the selected project
  useEffect(() => {
    if (!selectedProject) {
      setPhotos([]);
      setSelectedPhoto(null);
      return;
    }

    const loadEvidence = async () => {
      setPhotosLoading(true);
      setSelectedPhoto(null);
      try {
        const evidence = await fetchProjectEvidence(selectedProject.id);
        if (evidence && evidence.photos && evidence.photos.length > 0) {
          setPhotos(evidence.photos);
        } else if (FIXTURE_EVIDENCE[selectedProject.id]) {
          setPhotos(FIXTURE_EVIDENCE[selectedProject.id]);
        } else {
          setPhotos([]);
        }
      } catch {
        // Guest user or offline: resolve from fixture repository
        const fallback = FIXTURE_EVIDENCE[selectedProject.id] || [];
        setPhotos(fallback);
      } finally {
        setPhotosLoading(false);
      }
    };

    loadEvidence();
  }, [selectedProject]);

  // Filter projects strictly from actual loaded records by category, status, and search query
  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (categoryFilter !== 'ALL') {
        if (categoryFilter === 'OTHER') {
          if (!isOtherCategory(p.workCategory)) return false;
        } else if ((p.workCategory || '').trim().toUpperCase() !== categoryFilter) {
          return false;
        }
      }

      if (statusFilter !== 'ALL' && p.status?.toUpperCase() !== statusFilter) {
        return false;
      }

      if (q) {
        const matches =
          (p.title || '').toLowerCase().includes(q) ||
          (p.workCode || '').toLowerCase().includes(q) ||
          (p.villageTown || '').toLowerCase().includes(q) ||
          (p.blockTehsil || '').toLowerCase().includes(q) ||
          (p.district || '').toLowerCase().includes(q) ||
          (p.workCategory || '').toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [projects, categoryFilter, statusFilter, searchQuery]);

  // Only projects with valid GPS coordinates may produce map markers
  const mappableProjects = useMemo(
    () => filteredProjects.filter(hasValidCoordinates),
    [filteredProjects]
  );

  // Keep selectedProject synchronized with filteredProjects
  useEffect(() => {
    if (loading) return;
    if (filteredProjects.length === 0) {
      if (selectedProject !== null) {
        setSelectedProject(null);
        setSelectedPhoto(null);
      }
      return;
    }
    if (selectedProject && !filteredProjects.some((p) => p.id === selectedProject.id)) {
      setSelectedProject(filteredProjects[0]);
      setSelectedPhoto(null);
    }
  }, [filteredProjects, loading, selectedProject]);

  // Check if selected project has valid coordinates
  const isSelectedProjectGeoValid = useMemo(() => {
    return (
      selectedProject !== null &&
      selectedProject.latitude !== null &&
      selectedProject.latitude !== undefined &&
      selectedProject.longitude !== null &&
      selectedProject.longitude !== undefined &&
      !isNaN(selectedProject.latitude) &&
      !isNaN(selectedProject.longitude)
    );
  }, [selectedProject]);

  // Target coordinates for map camera navigation
  const targetMapPosition: [number, number] | null = useMemo(() => {
    if (selectedPhoto && selectedPhoto.latitude && selectedPhoto.longitude) {
      return [selectedPhoto.latitude, selectedPhoto.longitude];
    }
    if (isSelectedProjectGeoValid && selectedProject?.latitude && selectedProject?.longitude) {
      return [selectedProject.latitude, selectedProject.longitude];
    }
    return null;
  }, [selectedProject, selectedPhoto, isSelectedProjectGeoValid]);

  // Update URL search parameters when a project is selected
  const handleSelectProjectAndSyncUrl = (p: ProjectSummaryDto) => {
    setSelectedProject(p);
    setSelectedPhoto(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'map');
      url.searchParams.set('project', p.id);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  // Public project category badge and color configuration
  const getCategoryConfig = (category: string | undefined) => {
    const norm = (category || '').toUpperCase();
    if (norm.includes('EDUCATION')) {
      return {
        key: 'EDUCATION',
        label: 'Education',
        color: '#0F8B83', // civic teal
        bg: 'bg-[#E6FAF7]',
        text: 'text-[#0B6E68]',
        border: 'border-[#99E6DC]',
      };
    }
    if (norm.includes('WATER')) {
      return {
        key: 'DRINKING_WATER',
        label: 'Drinking Water',
        color: '#0284C7', // civic azure
        bg: 'bg-[#E0F2FE]',
        text: 'text-[#0369A1]',
        border: 'border-[#BAE6FD]',
      };
    }
    if (norm.includes('ROAD')) {
      return {
        key: 'ROADS',
        label: 'Roads & Infrastructure',
        color: '#D97706', // amber
        bg: 'bg-[#FEF3C7]',
        text: 'text-[#92400E]',
        border: 'border-[#FCD34D]',
      };
    }
    if (norm.includes('HEALTH')) {
      return {
        key: 'HEALTH',
        label: 'Health & Family Welfare',
        color: '#DC2626', // coral red
        bg: 'bg-[#FEE2E2]',
        text: 'text-[#991B1B]',
        border: 'border-[#FCA5A5]',
      };
    }
    return {
      key: 'OTHER',
      label: 'Other Community Works',
      color: '#486581', // slate navy
      bg: 'bg-[#F3F6FA]',
      text: 'text-[#102A43]',
      border: 'border-[#D8E2EC]',
    };
  };

  // Internal AI Verification Priority Alert configuration
  const getPriorityAlertConfig = (priorityLevel: string | undefined) => {
    switch (priorityLevel?.toUpperCase()) {
      case 'CRITICAL':
        return {
          label: 'Critical Verification Priority',
          color: '#B91C1C', // terracotta
          fillColor: '#B91C1C',
          bg: 'bg-[#FEE2E2]',
          text: 'text-[#991B1B]',
          border: 'border-[#FCA5A5]',
        };
      case 'HIGH':
        return {
          label: 'High Verification Priority',
          color: '#DC2626', // crimson red
          fillColor: '#EF4444',
          bg: 'bg-[#FEE2E2]',
          text: 'text-[#991B1B]',
          border: 'border-[#FCA5A5]',
        };
      case 'MODERATE':
      case 'MEDIUM':
        return {
          label: 'Moderate Verification Priority',
          color: '#D97706', // amber / ochre
          fillColor: '#F59E0B',
          bg: 'bg-[#FEF3C7]',
          text: 'text-[#92400E]',
          border: 'border-[#FCD34D]',
        };
      case 'LOW':
        return {
          label: 'Low Verification Priority',
          color: '#16A34A', // green
          fillColor: '#22C55E',
          bg: 'bg-[#DCFCE7]',
          text: 'text-[#0B6E68]',
          border: 'border-[#86EFAC]',
        };
      case 'NOT_EVALUATED':
      default:
        return {
          label: 'Not Evaluated / Insufficient Evidence',
          color: '#6B736D', // neutral slate
          fillColor: '#9CA3AF',
          bg: 'bg-[#F3F4F6]',
          text: 'text-[#4B5563]',
          border: 'border-[#D1D5DB]',
        };
    }
  };

  // Project status badge and color configuration
  const getStatusConfig = (status: string | undefined) => {
    switch (status?.toUpperCase()) {
      case 'COMPLETED':
        return {
          label: 'Completed',
          color: '#0F8B83',
          bg: 'bg-[#E6FAF7]',
          text: 'text-[#0B6E68]',
          border: 'border-[#99E6DC]',
        };
      case 'IN_PROGRESS':
        return {
          label: 'In Progress',
          color: '#D97706',
          bg: 'bg-[#FEF3C7]',
          text: 'text-[#92400E]',
          border: 'border-[#FCD34D]',
        };
      case 'SANCTIONED':
      default:
        return {
          label: 'Sanctioned',
          color: '#102A43',
          bg: 'bg-[#EBF2FA]',
          text: 'text-[#102A43]',
          border: 'border-[#C6D8EB]',
        };
    }
  };

  const photoOffsetMeters = useMemo(() => {
    if (
      selectedProject &&
      selectedProject.latitude &&
      selectedProject.longitude &&
      selectedPhoto &&
      selectedPhoto.latitude &&
      selectedPhoto.longitude
    ) {
      return calculateDistanceMeters(
        selectedProject.latitude,
        selectedProject.longitude,
        selectedPhoto.latitude,
        selectedPhoto.longitude
      );
    }
    return null;
  }, [selectedProject, selectedPhoto]);

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Command-Style GIS Header */}
      <div className="relative overflow-hidden rounded-2xl bg-[#0B1729] text-white border border-[#14B8A6]/25 shadow-civic3d p-6 md:p-7 space-y-5">
        <div className="absolute inset-0 civic-grid-bg opacity-35 pointer-events-none" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="absolute -top-20 right-16 h-56 w-56 rounded-full bg-[#14B8A6]/18 blur-3xl pointer-events-none"
        />
        <div className="relative space-y-4">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2DD4BF]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6]" />
                Citizen GIS Transparency System
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
                Public GIS Map &amp; Evidence Explorer
              </h1>
              <p className="text-xs md:text-sm text-[#CBD5E1] max-w-2xl">
                Interactive geospatial visualization of sanctioned MPLADS development assets. Inspect official GPS locations, proximity boundary buffers, and field photographic evidence.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs shrink-0">
              <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-[#99F6E4] font-semibold tabular-nums">
                {mappableProjects.length} / {filteredProjects.length} Mapped
              </span>
            </div>
          </div>

          {/* District & Status Filters Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-white/10">
            {/* District Selector */}
            <div className="flex items-center space-x-1.5 bg-white/10 backdrop-blur-md border border-white/15 rounded-xl px-3 py-1.5 text-xs">
              <MapPin className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <label className="text-[#CBD5E1] font-medium">District:</label>
              <select
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                className="bg-transparent font-bold text-white focus:outline-none cursor-pointer [&>option]:text-[#0B1729]"
              >
                <option value="Varanasi">Varanasi, UP</option>
                <option value="Gorakhpur">Gorakhpur, UP</option>
              </select>
            </div>

            {/* Category Filter */}
            <div className="flex items-center space-x-1.5 bg-white/10 backdrop-blur-md border border-white/15 rounded-xl px-3 py-1.5 text-xs">
              <Layers className="h-3.5 w-3.5 text-[#5EEAD4]" />
              <label className="text-[#CBD5E1] font-medium">Category:</label>
              <select
                aria-label="Category filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-transparent font-bold text-white focus:outline-none cursor-pointer [&>option]:text-[#0B1729]"
              >
                <option value="ALL">All Categories</option>
                <option value="EDUCATION">Education</option>
                <option value="HEALTH">Health</option>
                <option value="DRINKING_WATER">Drinking Water</option>
                <option value="ROADS">Roads</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            {/* Search Filter */}
            <div className="flex items-center space-x-1.5 bg-[#0B1729]/70 border border-white/20 rounded-xl px-3 py-1.5 text-xs">
              <input
                type="text"
                aria-label="Search map projects"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search work code, village..."
                className="bg-transparent text-white placeholder-[#829AB1] focus:outline-none w-44"
              />
            </div>

            {/* Execution Status Filter */}
            <div className="flex items-center space-x-1.5 bg-white/10 backdrop-blur-md border border-white/15 rounded-xl px-3 py-1.5 text-xs">
              <Layers className="h-3.5 w-3.5 text-[#FCD34D]" />
              <label className="text-[#CBD5E1] font-medium">Status:</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-transparent font-bold text-white focus:outline-none cursor-pointer [&>option]:text-[#0B1729]"
              >
                <option value="ALL">All ({projects.length})</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
                <option value="SANCTIONED">Sanctioned</option>
              </select>
            </div>

            {/* Buffer Selector */}
            <div className="flex items-center space-x-1 bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-1 text-xs">
              <span className="text-[10px] text-[#CBD5E1] px-1.5 font-medium">Buffer:</span>
              {[50, 100, 250].map((radius) => (
                <button
                  key={radius}
                  onClick={() => setSelectedBufferRadius(radius)}
                  className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold transition ${
                    selectedBufferRadius === radius
                      ? 'bg-[#14B8A6] text-[#0B1729]'
                      : 'text-[#CBD5E1] hover:text-white hover:bg-white/10'
                  }`}
                >
                  {radius}m
                </button>
              ))}
            </div>

            {/* Map Tile Layer Selector */}
            <div className="flex items-center space-x-1 bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-1 text-xs">
              <span className="text-[10px] text-[#CBD5E1] px-1.5 font-medium">Basemap:</span>
              <button
                onClick={() => setMapTileProvider('voyager')}
                className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold transition ${
                  mapTileProvider === 'voyager'
                    ? 'bg-[#14B8A6] text-[#0B1729]'
                    : 'text-[#CBD5E1] hover:text-white hover:bg-white/10'
                }`}
                title="CartoDB Voyager: Crisp high-detail road networks, village settlements & landmarks"
              >
                Detailed Roads
              </button>
              <button
                onClick={() => setMapTileProvider('osm')}
                className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold transition ${
                  mapTileProvider === 'osm'
                    ? 'bg-[#14B8A6] text-[#0B1729]'
                    : 'text-[#CBD5E1] hover:text-white hover:bg-white/10'
                }`}
                title="Standard OpenStreetMap basemap"
              >
                Standard OSM
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Two-Panel Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANEL: Leaflet Map Container (Col 7 / 58%) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="relative h-[520px] sm:h-[600px] w-full rounded-2xl overflow-hidden border border-[#D8E2EC] shadow-civic3d bg-[#E6EDF5]">
            {loading && (
              <div className="absolute inset-0 bg-[#FFFFFF]/95 z-30 flex items-center justify-center text-xs text-[#486581]">
                <RefreshCw className="h-5 w-5 animate-spin mr-2 text-[#0F8B83]" />
                <span>Loading geospatial asset coordinates...</span>
              </div>
            )}

            {/* Missing GPS Notice Banner across the Map Container */}
            {selectedProject && !isSelectedProjectGeoValid && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-[#FEF3C7] border border-[#FCD34D] px-4 py-2 rounded-xl shadow-md text-xs flex items-center gap-2 text-[#92400E] max-w-md text-center">
                <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0" />
                <span className="font-medium">
                  Exact map location is not available for this project ({selectedProject.workCode}).
                </span>
                {onSelectProject && (
                  <button
                    onClick={() => onSelectProject(selectedProject.id)}
                    className="underline font-bold text-[#0F8B83] shrink-0 ml-1"
                  >
                    Details →
                  </button>
                )}
              </div>
            )}

            <MapContainer
              center={districtCenter}
              zoom={13}
              scrollWheelZoom={true}
              className="h-full w-full"
              style={{ background: '#F3F6FA' }}
            >
              {/* Detailed Real-World Basemap Tile Layer */}
              {mapTileProvider === 'voyager' ? (
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>'
                  url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
                  subdomains={['a', 'b', 'c', 'd']}
                  maxZoom={20}
                />
              ) : (
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  subdomains={['a', 'b', 'c']}
                  maxZoom={19}
                />
              )}

              {/* Dynamic Camera & Resize Invalidator Controller */}
              <MapResizeController
                districtCenter={districtCenter}
                targetPosition={targetMapPosition}
                targetZoom={selectedPhoto ? 16 : 15}
              />

              {/* Render verified markers only for filtered projects with valid coordinates */}
              {mappableProjects.map((p) => {

                const isSelected = selectedProject?.id === p.id;
                const catConfig = getCategoryConfig(p.workCategory);
                const statusConfig = getStatusConfig(p.status);
                const priorityConfig = getPriorityAlertConfig(p.latestAssessment?.priorityLevel);
                const pos: [number, number] = [p.latitude as number, p.longitude as number];

                return (
                  <React.Fragment key={p.id}>
                    {/* Proximity Buffer Circle */}
                    {isSelected && (
                      <Circle
                        center={pos}
                        radius={selectedBufferRadius}
                        pathOptions={{
                          color: catConfig.color,
                          fillColor: catConfig.color,
                          fillOpacity: 0.12,
                          weight: 1.5,
                          dashArray: '4, 4',
                        }}
                      />
                    )}

                    {/* Outer Selection Highlight Ring */}
                    {isSelected && (
                      <CircleMarker
                        center={pos}
                        radius={14}
                        pathOptions={{
                          color: '#0F8B83',
                          fillColor: 'transparent',
                          weight: 2,
                          dashArray: '3, 3',
                        }}
                      />
                    )}

                    {/* Internal AI Verification Priority Alert Halo (Rendered ONLY for Authorized Internal Roles) */}
                    {isPrivilegedUser && p.latestAssessment && (
                      <CircleMarker
                        center={pos}
                        radius={isSelected ? 18 : 13}
                        pathOptions={{
                          color: priorityConfig.color,
                          fillColor: priorityConfig.fillColor,
                          fillOpacity: 0.22,
                          weight: 2,
                          dashArray: '2, 3',
                        }}
                      />
                    )}

                    {/* Official Public Project Coordinate Marker Pin (Color-coded by Public Category) */}
                    <CircleMarker
                      center={pos}
                      radius={isSelected ? 9 : 7}
                      eventHandlers={{
                        click: () => {
                          handleSelectProjectAndSyncUrl(p);
                        },
                      }}
                      pathOptions={{
                        color: '#FFFFFF',
                        fillColor: catConfig.color,
                        fillOpacity: 1,
                        weight: 2,
                      }}
                    >
                      <Popup className="custom-leaflet-popup">
                        <div className="p-1 space-y-1.5 text-[#0B1729] max-w-xs font-sans">
                          <div className="flex items-center justify-between gap-2 border-b border-[#D8E2EC] pb-1">
                            <span className="font-mono text-xs font-bold text-[#0F8B83]">{p.workCode}</span>
                            <div className="flex items-center gap-1">
                              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${catConfig.bg} ${catConfig.text}`}>
                                {catConfig.label}
                              </span>
                              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${statusConfig.bg} ${statusConfig.text}`}>
                                {statusConfig.label}
                              </span>
                            </div>
                          </div>

                          {/* Internal AI Verification Priority Alert Badge (Visible ONLY to Authorized Internal Roles) */}
                          {isPrivilegedUser && p.latestAssessment && (
                            <div className={`p-1.5 rounded ${priorityConfig.bg} border ${priorityConfig.border} flex items-center justify-between text-[10px]`}>
                              <span className={`font-bold ${priorityConfig.text}`}>
                                AI Priority: {p.latestAssessment.priorityLevel}
                              </span>
                              {p.latestAssessment.verificationPriorityScore != null && (
                                <span className="font-mono font-semibold text-[#0B1729]">
                                  VPS: {p.latestAssessment.verificationPriorityScore.toFixed(1)}
                                </span>
                              )}
                            </div>
                          )}

                          <div className="text-xs font-semibold text-[#0B1729] line-clamp-2 leading-tight">
                            {p.title}
                          </div>
                          <div className="text-[11px] text-[#486581] space-y-0.5">
                            <div>
                              Location: <span className="text-[#0B1729] font-medium">{p.villageTown || 'N/A'}, {p.blockTehsil || p.district}</span>
                            </div>
                            <div>
                              Sanctioned: <span className="text-[#0B1729] font-semibold">{formatINR(p.sanctionedAmount)}</span> • Progress: <span className="text-[#0F8B83] font-semibold">{p.reportedPhysicalProgressPct ?? 0}%</span>
                            </div>
                          </div>
                          <div className="pt-1 flex items-center justify-between border-t border-[#D8E2EC]">
                            <button
                              onClick={() => {
                                handleSelectProjectAndSyncUrl(p);
                              }}
                              className="bg-[#0F8B83] hover:bg-[#0B6E68] text-white text-[10px] font-semibold px-2.5 py-1 rounded-lg transition"
                            >
                              Explore Evidence →
                            </button>
                            {onSelectProject && activeUser.role !== 'FIELD_INSPECTOR' && (
                              <button
                                onClick={() => onSelectProject(p.id)}
                                className="text-[10px] font-semibold text-[#0F8B83] hover:underline"
                              >
                                View Details →
                              </button>
                            )}
                          </div>
                        </div>
                      </Popup>
                    </CircleMarker>
                  </React.Fragment>
                );
              })}

              {/* Active Photograph Location Pin & Geodesic Offset Line */}
              {selectedPhoto && selectedPhoto.latitude && selectedPhoto.longitude && selectedProject?.latitude && selectedProject?.longitude && (
                <>
                  {/* Offset Line connecting official project location to photograph location */}
                  <Polyline
                    positions={[
                      [selectedProject.latitude, selectedProject.longitude],
                      [selectedPhoto.latitude, selectedPhoto.longitude],
                    ]}
                    pathOptions={{
                      color: '#B91C1C',
                      weight: 2,
                      dashArray: '4, 4',
                      opacity: 0.9,
                    }}
                  />

                  {/* Photo EXIF Pin */}
                  <CircleMarker
                    center={[selectedPhoto.latitude, selectedPhoto.longitude]}
                    radius={9}
                    pathOptions={{
                      color: '#FFFFFF',
                      fillColor: '#B91C1C', // terracotta
                      fillOpacity: 1,
                      weight: 2.5,
                    }}
                  >
                    <Popup className="custom-leaflet-popup">
                      <div className="p-1 space-y-1 text-[#0B1729] max-w-xs font-sans text-xs">
                        <div className="font-bold text-[#B91C1C] flex items-center gap-1.5">
                          <Camera className="h-3.5 w-3.5" />
                          <span>Photo Capture Location</span>
                        </div>
                        <div className="text-[11px] text-[#486581]">
                          Stage: <strong className="text-[#0B1729]">{selectedPhoto.stageName || 'Field'}</strong>
                        </div>
                        <div className="text-[11px] text-[#486581]">
                          GPS: {selectedPhoto.latitude.toFixed(4)}° N, {selectedPhoto.longitude.toFixed(4)}° E
                        </div>
                        {photoOffsetMeters !== null && (
                          <div className="text-[11px] font-mono text-[#0F8B83] pt-1 border-t border-[#D8E2EC]">
                            Offset: {photoOffsetMeters}m from official site coordinate
                          </div>
                        )}
                      </div>
                    </Popup>
                  </CircleMarker>
                </>
              )}
            </MapContainer>

            {/* Dynamic Map Legend based on User Role */}
            <div className="absolute bottom-3 right-3 z-20 civic-glass p-3 rounded-2xl text-xs space-y-2 min-w-[220px] max-w-[260px]">
              {/* Category Pins Key (Public & Internal) */}
              <div className="space-y-1.5">
                <div className="font-bold text-[#0B1729] text-[10px] uppercase tracking-wider">
                  Project Category Key
                </div>
                <div className="space-y-1 text-[11px]">
                  <div className="flex items-center space-x-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0F8B83] border border-white shadow-xs" />
                    <span className="text-[#102A43]">Education</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0284C7] border border-white shadow-xs" />
                    <span className="text-[#102A43]">Drinking Water</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#D97706] border border-white shadow-xs" />
                    <span className="text-[#102A43]">Roads &amp; Infrastructure</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#486581] border border-white shadow-xs" />
                    <span className="text-[#102A43]">Other Community Works</span>
                  </div>
                </div>
              </div>

              {/* Internal AI Alert Key (Rendered ONLY for Authorized Internal Roles) */}
              {isPrivilegedUser && (
                <div className="pt-1.5 border-t border-[#D8E2EC] space-y-1">
                  <div className="font-bold text-[#0B1729] text-[10px] uppercase tracking-wider flex items-center justify-between gap-3">
                    <span>AI Alert Indicators</span>
                    <span className="text-[9px] text-[#0F8B83] font-mono whitespace-nowrap">Internal</span>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex items-center space-x-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626] border border-dashed border-[#991B1B]" />
                      <span className="text-[#DC2626] font-semibold">High Verification Priority</span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#D97706] border border-dashed border-[#92400E]" />
                      <span className="text-[#D97706] font-semibold">Medium Priority Alert</span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A] border border-dashed border-[#0B6E68]" />
                      <span className="text-[#16A34A] font-semibold">Low Priority (Routine)</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Auxiliary Legend Information */}
              <div className="pt-1.5 border-t border-[#D8E2EC] space-y-1 text-[10px] text-[#486581]">
                {selectedPhoto && selectedPhoto.latitude && (
                  <div className="flex items-center space-x-1.5 text-[#B91C1C] font-semibold">
                    <span className="h-2 w-2 rounded-full bg-[#B91C1C]" />
                    <span>Photo GPS ({photoOffsetMeters}m offset)</span>
                  </div>
                )}
                <div>Dotted ring: {selectedBufferRadius}m proximity buffer</div>
              </div>
            </div>
          </div>

          {/* Quick Project Selector Strip */}
          <div className="civic-panel-3d p-4">
            <div className="text-[11px] font-semibold text-[#486581] mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <span>
                Public Works in {districtFilter} ({filteredProjects.length} matching • {mappableProjects.length} mapped)
              </span>
              <span className="text-[10px] text-[#627D98]">Click a work to pan &amp; inspect evidence</span>
            </div>
            {filteredProjects.length === 0 ? (
              <div className="text-xs text-[#486581] bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl px-3.5 py-2.5">
                No public works found for the selected category or filters. Map markers: 0.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {filteredProjects.map((p) => {
                  const isSelected = selectedProject?.id === p.id;
                  const catConfig = getCategoryConfig(p.workCategory);
                  return (
                    <button
                      key={p.id}
                      onClick={() => {
                        handleSelectProjectAndSyncUrl(p);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition flex items-center space-x-1.5 border ${
                        isSelected
                          ? 'bg-[#0B1729] text-white border-[#0B1729] shadow-sm'
                          : 'bg-[#F3F6FA] text-[#102A43] border-[#D8E2EC] hover:border-[#0F8B83]/50 hover:bg-white'
                      }`}
                    >
                      <span className="font-mono text-[10px]">{p.workCode}</span>
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: isSelected ? '#2DD4BF' : catConfig.color }}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Selected Project & Public Evidence Explorer (Col 5 / 42%) */}
        <div className="lg:col-span-5 space-y-4">
          {selectedProject ? (
            <div className="civic-panel-3d p-5 space-y-4">
              {/* Project Identity Header */}
              <div className="space-y-2 border-b border-[#E6EDF5] pb-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#0B6E68] bg-[#E6FAF7] px-2.5 py-0.5 rounded-lg border border-[#99E6DC]">
                    {selectedProject.workCode}
                  </span>
                  {(() => {
                    const cfg = getStatusConfig(selectedProject.status);
                    return (
                      <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
                        {cfg.label}
                      </span>
                    );
                  })()}
                </div>
                <h3 className="text-base font-bold text-[#0B1729] leading-snug">
                  {selectedProject.title}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#486581]">
                  <span className="bg-[#F3F6FA] px-2 py-0.5 rounded-md border border-[#D8E2EC] text-[10px] font-semibold text-[#102A43]">
                    {selectedProject.workCategory?.replace(/_/g, ' ')}
                  </span>
                  <span>•</span>
                  <span>{selectedProject.district}, {selectedProject.state}</span>
                </div>
              </div>

              {/* Geographic Hierarchy & Coordinates or Missing GPS Notice */}
              {isSelectedProjectGeoValid ? (
                <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="font-bold text-[#0B1729] flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 text-[#0F8B83]">
                      <Building className="h-3.5 w-3.5" />
                      <span>Jurisdiction &amp; Site Coordinates</span>
                    </span>
                    <span className="text-[10px] font-mono text-[#627D98]">WGS-84</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-[#486581]">
                    <div>
                      <span className="block text-[10px] text-[#627D98]">Block / Tehsil:</span>
                      <span className="font-semibold text-[#0B1729]">{selectedProject.blockTehsil || 'Not recorded'}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#627D98]">Village / Town:</span>
                      <span className="font-semibold text-[#0B1729]">{selectedProject.villageTown || 'Not recorded'}</span>
                    </div>
                    <div className="col-span-2 pt-1.5 border-t border-[#D8E2EC]">
                      <span className="block text-[10px] text-[#627D98]">Official Project Geotag:</span>
                      <span className="font-mono font-semibold text-[#0F8B83]">
                        {selectedProject.latitude ? `${selectedProject.latitude.toFixed(4)}° N, ${selectedProject.longitude?.toFixed(4)}° E` : 'Coordinates pending verification'}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-lg p-3.5 text-xs space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#92400E]">
                    <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0" />
                    <span>Exact map location is not available for this project.</span>
                  </div>
                  <div className="text-[11px] text-[#486581] space-y-1">
                    <div>
                      <strong>District:</strong> {selectedProject.district}
                    </div>
                    <div>
                      <strong>Block / Tehsil:</strong> {selectedProject.blockTehsil || 'Not recorded'}
                    </div>
                    <div>
                      <strong>Village / Town:</strong> {selectedProject.villageTown || 'Not recorded'}
                    </div>
                  </div>
                  <p className="text-[10px] text-[#627D98] italic pt-1 border-t border-[#FCD34D]/60">
                    GPS survey coordinates have not yet been recorded. No substitute location has been placed.
                  </p>
                  {onSelectProject && (
                    <button
                      onClick={() => onSelectProject(selectedProject.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F8B83] hover:underline pt-1"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      <span>Return to Project Details</span>
                    </button>
                  )}
                </div>
              )}

              {/* Financial Summary & Physical Progress */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-3.5 space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#627D98]">Sanctioned Cost</div>
                  <div className="text-base font-extrabold text-[#0B1729] tabular-nums">
                    {formatINR(selectedProject.sanctionedAmount)}
                  </div>
                  <div className="text-[10px] text-[#0F8B83] font-semibold">
                    Disbursed: {formatINR(selectedProject.cumulativeExpenditure)}
                  </div>
                </div>

                <div className="bg-[#E6FAF7]/65 border border-[#99E6DC] rounded-xl p-3.5 space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#0B6E68]">Reported Progress</div>
                  <div className="text-base font-extrabold text-[#0B1729] tabular-nums">
                    {selectedProject.reportedPhysicalProgressPct ?? 0}%
                  </div>
                  <div className="w-full bg-white rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-gradient-to-r from-[#0F8B83] to-[#14B8A6] h-full rounded-full"
                      style={{ width: `${Math.min(100, Math.max(0, selectedProject.reportedPhysicalProgressPct || 0))}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Public Timeline */}
              <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-3.5 space-y-2 text-xs">
                <div className="font-bold text-[#0B1729] flex items-center gap-1.5 text-[11px]">
                  <Calendar className="h-3.5 w-3.5 text-[#0F8B83]" />
                  <span>Public Execution Schedule</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#486581]">
                  <div>
                    <span className="block text-[10px] text-[#627D98]">Recommended Date:</span>
                    <span className="font-semibold text-[#0B1729]">{selectedProject.recommendedDate || 'Not available'}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#627D98]">Sanction Date:</span>
                    <span className="font-semibold text-[#0B1729]">{selectedProject.sanctionDate || 'Not available'}</span>
                  </div>
                  <div className="col-span-2 pt-1.5 border-t border-[#D8E2EC]">
                    <span className="block text-[10px] text-[#627D98]">Stipulated Completion Date:</span>
                    <span className="font-semibold text-[#0B1729]">{selectedProject.stipulatedCompletionDate || 'Not available'}</span>
                  </div>
                </div>
              </div>

              {/* Public Photographic Evidence Section */}
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#0B1729] uppercase tracking-wider flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5 text-[#0F8B83]" />
                    <span>Project Evidence &amp; Site Photos</span>
                  </h4>
                  <span className="text-[10px] font-semibold text-[#486581]">
                    {photosLoading ? 'Loading photos...' : `${photos.length} Record${photos.length === 1 ? '' : 's'}`}
                  </span>
                </div>

                {photosLoading ? (
                  <div className="p-6 text-center text-xs text-[#486581] bg-[#F3F6FA] rounded-lg border border-[#D8E2EC]">
                    <RefreshCw className="h-4 w-4 animate-spin mx-auto text-[#0F8B83] mb-1.5" />
                    <span>Verifying photo evidence vault...</span>
                  </div>
                ) : photos.length === 0 ? (
                  <div className="p-5 text-center text-xs text-[#486581] bg-[#F3F6FA] rounded-lg border border-[#D8E2EC] space-y-1">
                    <AlertCircle className="h-5 w-5 mx-auto text-[#627D98]" />
                    <div className="font-semibold text-[#0B1729] text-[11px]">No Photographic Evidence Uploaded Yet</div>
                    <p className="text-[10px] text-[#627D98] max-w-xs mx-auto">
                      Photographic inspections are conducted at designated milestone stages. Field records will be published upon verified officer upload.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {photos.map((photo, idx) => {
                      const isPhotoActive = selectedPhoto?.id === photo.id;
                      const hasValidGps = photo.hasExif && photo.latitude !== null && photo.longitude !== null;

                      return (
                        <div
                          key={photo.id || idx}
                          onClick={() => {
                            if (hasValidGps) {
                              setSelectedPhoto(isPhotoActive ? null : photo);
                            }
                          }}
                          className={`p-3 rounded-lg border transition cursor-pointer text-xs space-y-2 ${
                            isPhotoActive
                              ? 'bg-[#FEE2E2] border-[#B91C1C] shadow-sm'
                              : 'bg-[#F3F6FA] border-[#D8E2EC] hover:bg-[#E6EDF5]'
                          }`}
                        >
                          {/* Image Preview Container */}
                          <div className="relative rounded-lg overflow-hidden bg-[#E8E4DA] border border-[#CBD5E1] h-36 flex items-center justify-center">
                            {photo.photoUrl.startsWith('http') || photo.photoUrl.startsWith('data:') ? (
                              <img
                                src={photo.photoUrl}
                                alt={photo.caption || 'Project evidence photograph'}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="text-center p-3 space-y-1.5 text-[#0B1729]">
                                <Camera className="h-8 w-8 mx-auto text-[#0F8B83]" />
                                <div className="font-bold text-[11px] text-[#0B1729]">
                                  {photo.caption || 'Milestone Verification Photograph'}
                                </div>
                                <div className="text-[10px] font-mono text-[#486581]">
                                  Vault Ref: {photo.photoUrl.split('/').pop()}
                                </div>
                              </div>
                            )}

                            {/* Construction Stage Overlay */}
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-bold bg-[#0B1729] text-white">
                              Stage: {photo.stageName || 'INSPECTION'}
                            </span>

                            {/* GPS Tag Overlay Badge */}
                            <div className="absolute top-2 right-2">
                              {hasValidGps ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#E6FAF7] text-[#0B6E68] border border-[#99E6DC] shadow-sm">
                                  GPS Tagged
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-medium bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] shadow-sm">
                                  No GPS Metadata
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Caption & Metadata */}
                          <div className="space-y-1">
                            <p className="text-xs font-semibold text-[#0B1729] line-clamp-2">
                              {photo.caption || 'Field inspection photo'}
                            </p>
                            <div className="flex items-center justify-between text-[10px] text-[#486581]">
                              <span>
                                Captured: {photo.capturedAt ? new Date(photo.capturedAt).toLocaleDateString('en-IN') : 'Recorded on site'}
                              </span>
                              {photo.azimuthDegrees !== null && photo.azimuthDegrees !== undefined && (
                                <span>Bearing: {photo.azimuthDegrees}°</span>
                              )}
                            </div>

                            {hasValidGps && (
                              <div className="pt-1 flex items-center justify-between text-[10px] border-t border-[#D8E2EC]/60">
                                <span className="text-[#0F8B83] font-medium flex items-center gap-1">
                                  <Navigation className="h-3 w-3" />
                                  <span>
                                    {selectedProject.latitude && selectedProject.longitude && photo.latitude && photo.longitude
                                      ? `${calculateDistanceMeters(
                                          selectedProject.latitude,
                                          selectedProject.longitude,
                                          photo.latitude,
                                          photo.longitude
                                        )}m from site coordinate`
                                      : 'Geotagged'}
                                  </span>
                                </span>
                                <span className="font-semibold text-[#B91C1C] hover:underline flex items-center gap-0.5">
                                  {isPhotoActive ? 'Location Highlighted' : 'Show Location on Map →'}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* View Full Project Details Action (Blocked for Field Inspectors per Field Isolation Policy) */}
              {onSelectProject && activeUser.role !== 'FIELD_INSPECTOR' && (
                <button
                  onClick={() => onSelectProject(selectedProject.id)}
                  className="w-full py-3 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 mt-2 civic-btn-futuristic"
                >
                  <span>{isPrivilegedUser ? 'Open Complete Internal Dossier' : 'View Full Project Details'}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}

              {/* Public Security and Transparency Guarantee */}
              <div className="p-3.5 bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl text-[10px] text-[#486581] space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-[#0B1729]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0F8B83]" />
                  <span>Public Transparency &amp; Data Integrity Policy</span>
                </div>
                <p className="leading-relaxed">
                  NIRIKSHAN publishes authorized project descriptions, financial milestones, and verified field photographs. Internal risk algorithms, inspection scores, and contractor grades are protected under government cybersecurity standards.
                </p>
              </div>
            </div>
          ) : (
            <div className="civic-panel-3d p-8 text-center text-xs text-[#486581] space-y-2">
              <MapPin className="h-8 w-8 mx-auto text-[#0F8B83]" />
              <div className="font-bold text-sm text-[#0B1729]">Select a Public Work on the Map</div>
              <p className="max-w-xs mx-auto text-[11px] leading-relaxed">
                Click any status pin on the GIS map or select a work code from the district selector to view public evidence, progress records, and site photos.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProjectMapPage;
