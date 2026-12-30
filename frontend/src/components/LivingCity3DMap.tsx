import React, { Component, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RefreshCw, Sparkles, Moon, Sun } from 'lucide-react';
import { fetchPublicRequests, PublicRequestItem } from '../api/citizen';
import { CATEGORY_WORLD_SPECS, normalizeCategoryWorldKey } from './CategoryWorld3DScene';

interface LivingCity3DMapProps {
  onSelectComplaint?: (req: PublicRequestItem) => void;
}

interface CityZoneNode {
  req: PublicRequestItem;
  x: number;
  z: number;
  resolved: boolean;
  color: string;
}

class Map3DErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { hasError: boolean }> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

const isResolvedStatus = (status?: string | null): boolean => {
  const s = (status || '').toUpperCase();
  return s === 'RESOLVED' || s === 'COMPLETED' || s === 'CLOSED' || s === 'APPROVED_FOR_CONSIDERATION';
};

const CityBlock: React.FC<{
  node: CityZoneNode;
  selected: boolean;
  onSelect: (req: PublicRequestItem) => void;
}> = ({ node, selected, onSelect }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (meshRef.current && !node.resolved) {
      // Dim subtle pulse for open complaints awaiting officer action
      const mat = meshRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.14 + Math.sin(t * 2.0 + node.x) * 0.06;
    }
    if (beamRef.current && node.resolved) {
      beamRef.current.rotation.y = t * 0.8;
    }
  });

  const height = node.resolved ? 1.55 : 0.72;
  const blockColor = node.resolved ? '#38C6D9' : '#334155';
  const emissive = node.resolved ? '#10B981' : '#F59E0B';

  return (
    <group position={[node.x, 0, node.z]}>
      {/* Base block */}
      <mesh
        ref={meshRef}
        position={[0, height / 2, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(node.req);
        }}
      >
        <boxGeometry args={[0.52, height, 0.52]} />
        <meshStandardMaterial
          color={blockColor}
          emissive={emissive}
          emissiveIntensity={node.resolved ? 0.95 : 0.16}
          roughness={node.resolved ? 0.2 : 0.75}
          metalness={node.resolved ? 0.5 : 0.15}
        />
      </mesh>

      {/* Selection halo */}
      {selected && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.42, 0.56, 32]} />
          <meshBasicMaterial color="#FFFFFF" side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Illuminated beacon spire when resolved by officer */}
      {node.resolved ? (
        <mesh ref={beamRef} position={[0, height + 0.55, 0]}>
          <cylinderGeometry args={[0.04, 0.18, 1.0, 12]} />
          <meshBasicMaterial color="#38C6D9" transparent opacity={0.55} />
        </mesh>
      ) : (
        <mesh position={[0, height + 0.15, 0]}>
          <sphereGeometry args={[0.09, 12, 12]} />
          <meshStandardMaterial color={node.color} emissive={node.color} emissiveIntensity={0.45} />
        </mesh>
      )}
    </group>
  );
};

export const LivingCity3DMap: React.FC<LivingCity3DMapProps> = ({ onSelectComplaint }) => {
  const [complaints, setComplaints] = useState<PublicRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReq, setSelectedReq] = useState<PublicRequestItem | null>(null);
  const [lastSynced, setLastSynced] = useState<string>('');

  const loadLiveComplaints = async () => {
    try {
      const res = await fetchPublicRequests({ size: 40 });
      const list = res.content || [];
      setComplaints(list);
      setLastSynced(new Date().toLocaleTimeString());
      if (list.length > 0) {
        setSelectedReq((prev) => (prev ? list.find((c) => c.referenceId === prev.referenceId) || list[0] : list[0]));
      }
    } catch {
      // keep existing state on transient poll error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLiveComplaints();
    const timer = window.setInterval(loadLiveComplaints, 8000);
    return () => window.clearInterval(timer);
  }, []);

  const nodes: CityZoneNode[] = useMemo(() => {
    // Map Nanded coordinates (19.1383, 77.3210) or deterministic grid positions
    const NANDED_LAT = 19.1383;
    const NANDED_LON = 77.321;
    const cols = Math.max(4, Math.ceil(Math.sqrt(Math.max(1, complaints.length))));

    return complaints.map((req, idx) => {
      const spec = CATEGORY_WORLD_SPECS[normalizeCategoryWorldKey(req.category)];
      let x = ((idx % cols) - (cols - 1) / 2) * 1.15;
      let z = (Math.floor(idx / cols) - (cols - 1) / 2) * 1.15;

      if (typeof req.latitude === 'number' && typeof req.longitude === 'number' && Number.isFinite(req.latitude) && Number.isFinite(req.longitude)) {
        const dx = (req.longitude - NANDED_LON) * 60;
        const dz = (NANDED_LAT - req.latitude) * 60;
        x = Math.max(-4.5, Math.min(4.5, dx));
        z = Math.max(-4.5, Math.min(4.5, dz));
      }

      return {
        req,
        x,
        z,
        resolved: isResolvedStatus(req.status),
        color: spec.color,
      };
    });
  }, [complaints]);

  const resolvedCount = useMemo(() => nodes.filter((n) => n.resolved).length, [nodes]);
  const openCount = nodes.length - resolvedCount;

  const fallback = (
    <div className="h-[460px] rounded-[14px] bg-[#070B19] text-white flex items-center justify-center p-6 text-sm">
      Living City 3D view requires WebGL. Switch to 2D Nanded GIS Map above if your browser disables WebGL.
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Live Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#101B35] text-white rounded-[12px] px-4 py-3 border border-[#2457C5]/40">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#38C6D9]">
            <Sparkles className="h-4 w-4" />
            <span>Living City 3D Map (Nanded)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
            <Moon className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>Dimmed Open Zones: <strong className="text-white">{openCount}</strong></span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#CBD5E1]">
            <Sun className="h-3.5 w-3.5 text-[#10B981]" />
            <span>Illuminated Resolved Zones: <strong className="text-[#38C6D9]">{resolvedCount}</strong></span>
          </span>
        </div>
        <button
          type="button"
          onClick={loadLiveComplaints}
          className="px-3 py-1.5 rounded-[8px] bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{lastSynced ? `Live Synced ${lastSynced}` : 'Sync Live Status'}</span>
        </button>
      </div>

      {/* 3D Canvas + Selected Zone Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 h-[460px] rounded-[14px] overflow-hidden bg-[#070B19] border border-[#2457C5]/40 relative">
          <Map3DErrorBoundary fallback={fallback}>
            <Suspense fallback={fallback}>
              <Canvas camera={{ position: [0, 5.2, 7.2], fov: 45 }} dpr={[1, 1.5]}>
                <color attach="background" args={['#070B19']} />
                <ambientLight intensity={0.45} />
                <directionalLight position={[6, 10, 4]} intensity={0.85} color="#CBD5E1" />
                <pointLight position={[0, 4, 0]} intensity={0.8} color="#38C6D9" />
                <gridHelper args={[12, 16, '#1E3A8A', '#101B35']} />
                {nodes.map((node) => (
                  <CityBlock
                    key={node.req.referenceId}
                    node={node}
                    selected={selectedReq?.referenceId === node.req.referenceId}
                    onSelect={(req) => {
                      setSelectedReq(req);
                      onSelectComplaint?.(req);
                    }}
                  />
                ))}
                <OrbitControls enablePan={false} minDistance={4} maxDistance={13} maxPolarAngle={Math.PI / 2.2} />
              </Canvas>
            </Suspense>
          </Map3DErrorBoundary>
          <div className="pointer-events-none absolute bottom-3 left-3 px-3 py-1.5 rounded-lg bg-[#070B19]/80 border border-white/10 text-[11px] text-[#CBD5E1]">
            Drag to orbit · Scroll to zoom · Click any city zone to inspect · Resolved zones light up automatically
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#DCE4F2] rounded-[14px] p-4 flex flex-col justify-between space-y-3">
          {!selectedReq ? (
            <div className="text-sm text-[#64748B]">
              {loading ? 'Loading live city complaint zones...' : 'No citizen complaints found yet.'}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold text-[#2457C5]">{selectedReq.referenceId}</span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    isResolvedStatus(selectedReq.status)
                      ? 'bg-[#ECFDF5] text-[#15803D]'
                      : 'bg-[#FEF3C7] text-[#B45309]'
                  }`}
                >
                  {isResolvedStatus(selectedReq.status) ? 'ILLUMINATED · RESOLVED' : `DIMMED · ${selectedReq.status}`}
                </span>
              </div>
              <h3 className="text-sm font-bold text-[#101B35]">{selectedReq.title}</h3>
              <p className="text-xs text-[#475569] line-clamp-3">{selectedReq.description}</p>
              <div className="text-xs text-[#334155] space-y-1 pt-2 border-t border-[#E2E8F0]">
                <div><strong>Category:</strong> {selectedReq.category}</div>
                <div><strong>Locality:</strong> {selectedReq.villageLocality}, {selectedReq.district}</div>
                <div><strong>Department:</strong> {selectedReq.assignedDepartmentCode || 'Auto-routing'}</div>
              </div>
            </div>
          )}
          <div className="text-[11px] text-[#64748B] bg-[#F6F8FC] rounded-lg p-2.5 border border-[#DCE4F2]">
            Auto-refreshes every 8 seconds. When an officer resolves a grievance, its city zone lights up in cyan/emerald.
          </div>
        </div>
      </div>
    </div>
  );
};
