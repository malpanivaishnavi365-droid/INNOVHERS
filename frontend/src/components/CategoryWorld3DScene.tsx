import React, { Component, ReactNode, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, OrbitControls, Sparkles } from '@react-three/drei';
import * as THREE from 'three';

export type CategoryWorldKey =
  | 'EDUCATION'
  | 'DRINKING_WATER'
  | 'HEALTH'
  | 'WOMEN_SAFETY'
  | 'ROADS'
  | 'SANITATION'
  | 'ELECTRICITY'
  | 'ENVIRONMENT'
  | 'GOVERNMENT_SERVICES'
  | 'OTHER';

export interface CategoryWorldSpec {
  key: CategoryWorldKey;
  label: string;
  tagline: string;
  color: string;
  accent: string;
  bgGradient: string;
  badgeText: string;
}

export const CATEGORY_WORLD_SPECS: Record<CategoryWorldKey, CategoryWorldSpec> = {
  EDUCATION: {
    key: 'EDUCATION',
    label: 'Education',
    tagline: 'Every child deserves a better education',
    color: '#2563EB',
    accent: '#93C5FD',
    bgGradient: 'from-[#0B1736] via-[#172C66] to-[#1E3A8A]',
    badgeText: 'School & Classroom World',
  },
  DRINKING_WATER: {
    key: 'DRINKING_WATER',
    label: 'Water Supply',
    tagline: 'Every drop matters',
    color: '#06B6D4',
    accent: '#67E8F9',
    bgGradient: 'from-[#07192D] via-[#0B3249] to-[#0E4A63]',
    badgeText: 'Pipeline & Tank World',
  },
  HEALTH: {
    key: 'HEALTH',
    label: 'Healthcare',
    tagline: 'Hospitals, PHCs & emergency readiness (112)',
    color: '#EF4444',
    accent: '#FCA5A5',
    bgGradient: 'from-[#220B12] via-[#45121B] to-[#6B1D26]',
    badgeText: 'Medical & PHC World',
  },
  WOMEN_SAFETY: {
    key: 'WOMEN_SAFETY',
    label: "Women's Safety & Welfare",
    tagline: 'Protected confidential reporting (112 / 181)',
    color: '#EC4899',
    accent: '#F9A8D4',
    bgGradient: 'from-[#240B24] via-[#481441] to-[#6E1D5E]',
    badgeText: 'Safe Shield World',
  },
  ROADS: {
    key: 'ROADS',
    label: 'Roads & Transport',
    tagline: 'Safe roads, bridges & rural connectivity',
    color: '#F97316',
    accent: '#FDBA74',
    bgGradient: 'from-[#211207] via-[#47230B] to-[#6D3510]',
    badgeText: 'Highway & Bridge World',
  },
  SANITATION: {
    key: 'SANITATION',
    label: 'Sanitation & Waste',
    tagline: 'Clean wards, waste collection & drainage',
    color: '#16A34A',
    accent: '#86EFAC',
    bgGradient: 'from-[#072013] via-[#0D3D23] to-[#135A34]',
    badgeText: 'Clean Ward World',
  },
  ELECTRICITY: {
    key: 'ELECTRICITY',
    label: 'Electricity & Lights',
    tagline: 'Streetlights, transformers & hazard safety',
    color: '#EAB308',
    accent: '#FDE047',
    bgGradient: 'from-[#1F1A06] via-[#42360A] to-[#614F0D]',
    badgeText: 'Power & Lighting World',
  },
  ENVIRONMENT: {
    key: 'ENVIRONMENT',
    label: 'Environment & Drainage',
    tagline: 'Stormwater drains, flood resilience & green cover',
    color: '#9333EA',
    accent: '#D8B4FE',
    bgGradient: 'from-[#190B2E] via-[#321559] to-[#4B1F80]',
    badgeText: 'Eco & Drainage World',
  },
  GOVERNMENT_SERVICES: {
    key: 'GOVERNMENT_SERVICES',
    label: 'Government Services & Halls',
    tagline: 'Civic centres, panchayat bhavans & public offices',
    color: '#92400E',
    accent: '#FCD34D',
    bgGradient: 'from-[#1C140A] via-[#3B2811] to-[#593B17]',
    badgeText: 'Civic Office World',
  },
  OTHER: {
    key: 'OTHER',
    label: 'Other / General Issues',
    tagline: 'Flexible intake — never force the wrong category',
    color: '#38C6D9',
    accent: '#CBD5E1',
    bgGradient: 'from-[#101B35] via-[#1B2B4B] to-[#273D66]',
    badgeText: 'Universal Civic World',
  },
};

export function normalizeCategoryWorldKey(raw?: string | null): CategoryWorldKey {
  const k = (raw || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (k.includes('EDU') || k.includes('SCHOOL')) return 'EDUCATION';
  if (k.includes('WATER') && !k.includes('LOGGING')) return 'DRINKING_WATER';
  if (k.includes('HEALTH') || k.includes('HOSP') || k.includes('MED')) return 'HEALTH';
  if (k.includes('WOMEN') || k.includes('SAFETY') || k.includes('SECURITY')) return 'WOMEN_SAFETY';
  if (k.includes('ROAD') || k.includes('BRIDGE') || k.includes('TRANSPORT')) return 'ROADS';
  if (k.includes('SANITAT') || k.includes('GARBAGE') || k.includes('WASTE')) return 'SANITATION';
  if (k.includes('ELECTR') || k.includes('POWER') || k.includes('LIGHT')) return 'ELECTRICITY';
  if (k.includes('ENV') || k.includes('DRAIN') || k.includes('SEWER') || k.includes('FLOOD')) return 'ENVIRONMENT';
  if (k.includes('GOV') || k.includes('COMMUN') || k.includes('INFRA') || k.includes('HALL')) return 'GOVERNMENT_SERVICES';
  return 'OTHER';
}

class WebGLErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { hasError: boolean }> {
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

const CategorySculpture: React.FC<{ worldKey: CategoryWorldKey; color: string; accent: string }> = ({
  worldKey,
  color,
  accent,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.45;
    }
  });

  return (
    <Float speed={1.8} rotationIntensity={0.25} floatIntensity={0.45}>
      <group ref={groupRef}>
        {/* Ground civic platform ring */}
        <mesh position={[0, -1.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.25, 1.55, 48]} />
          <meshStandardMaterial color={accent} emissive={color} emissiveIntensity={0.55} side={THREE.DoubleSide} />
        </mesh>

        {worldKey === 'DRINKING_WATER' && (
          <>
            <mesh position={[0, 0.35, 0]}>
              <cylinderGeometry args={[0.72, 0.72, 0.7, 24]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.35} roughness={0.25} metalness={0.4} />
            </mesh>
            {[0, 1, 2, 3].map((i) => {
              const a = (i * Math.PI) / 2;
              return (
                <mesh key={i} position={[Math.cos(a) * 0.48, -0.45, Math.sin(a) * 0.48]}>
                  <cylinderGeometry args={[0.07, 0.09, 1.1, 12]} />
                  <meshStandardMaterial color={accent} metalness={0.5} />
                </mesh>
              );
            })}
            <mesh position={[0, 1.05, 0]}>
              <sphereGeometry args={[0.24, 20, 20]} />
              <meshStandardMaterial color="#E0F2FE" emissive={color} emissiveIntensity={0.8} />
            </mesh>
          </>
        )}

        {worldKey === 'EDUCATION' && (
          <>
            <mesh position={[0, -0.25, 0]}>
              <boxGeometry args={[1.45, 0.9, 1.0]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.25} />
            </mesh>
            <mesh position={[0, 0.55, 0]} rotation={[0, Math.PI / 4, 0]}>
              <coneGeometry args={[1.1, 0.65, 4]} />
              <meshStandardMaterial color={accent} emissive={color} emissiveIntensity={0.3} />
            </mesh>
            <mesh position={[0, 1.15, 0]}>
              <torusGeometry args={[0.38, 0.07, 12, 32]} />
              <meshStandardMaterial color="#FFFFFF" emissive={accent} emissiveIntensity={0.7} />
            </mesh>
          </>
        )}

        {worldKey === 'HEALTH' && (
          <>
            <mesh position={[0, 0.1, 0]}>
              <boxGeometry args={[0.45, 1.55, 0.35]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.65} />
            </mesh>
            <mesh position={[0, 0.1, 0]}>
              <boxGeometry args={[1.55, 0.45, 0.35]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.65} />
            </mesh>
            <mesh rotation={[Math.PI / 3, 0.4, 0]}>
              <torusGeometry args={[1.15, 0.05, 12, 48]} />
              <meshStandardMaterial color={accent} emissive={color} emissiveIntensity={0.5} />
            </mesh>
          </>
        )}

        {worldKey === 'WOMEN_SAFETY' && (
          <>
            <mesh position={[0, 0.1, 0]}>
              <octahedronGeometry args={[0.92, 0]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.45} metalness={0.35} roughness={0.2} />
            </mesh>
            <mesh rotation={[Math.PI / 2.4, 0.3, 0]}>
              <torusGeometry args={[1.28, 0.06, 16, 48]} />
              <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.7} />
            </mesh>
            <mesh rotation={[-Math.PI / 2.4, -0.3, 0]}>
              <torusGeometry args={[1.28, 0.05, 16, 48]} />
              <meshStandardMaterial color="#FFFFFF" emissive={color} emissiveIntensity={0.5} />
            </mesh>
          </>
        )}

        {worldKey === 'ROADS' && (
          <>
            <mesh position={[0, -0.35, 0]}>
              <boxGeometry args={[2.1, 0.18, 0.9]} />
              <meshStandardMaterial color="#334155" metalness={0.3} />
            </mesh>
            <mesh position={[0, -0.24, 0]}>
              <boxGeometry args={[1.7, 0.03, 0.12]} />
              <meshStandardMaterial color={accent} emissive={color} emissiveIntensity={0.8} />
            </mesh>
            <mesh position={[0, -0.1, 0]} rotation={[0, 0, 0]}>
              <torusGeometry args={[0.92, 0.09, 14, 36, Math.PI]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} />
            </mesh>
          </>
        )}

        {worldKey === 'SANITATION' && (
          <>
            <mesh rotation={[0.4, 0.2, 0]}>
              <torusKnotGeometry args={[0.62, 0.18, 80, 12]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.45} roughness={0.25} />
            </mesh>
            <mesh position={[0, -0.65, 0]}>
              <cylinderGeometry args={[0.55, 0.45, 0.45, 16]} />
              <meshStandardMaterial color={accent} emissive={color} emissiveIntensity={0.25} />
            </mesh>
          </>
        )}

        {worldKey === 'ELECTRICITY' && (
          <>
            <mesh position={[0, 0, 0]}>
              <coneGeometry args={[0.55, 1.9, 4]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.35} wireframe />
            </mesh>
            <mesh position={[0, 0.95, 0]}>
              <sphereGeometry args={[0.28, 24, 24]} />
              <meshStandardMaterial color="#FEF9C3" emissive={color} emissiveIntensity={1.1} />
            </mesh>
            <mesh position={[0, 0.45, 0]}>
              <boxGeometry args={[1.35, 0.08, 0.08]} />
              <meshStandardMaterial color={accent} emissive={color} emissiveIntensity={0.7} />
            </mesh>
          </>
        )}

        {worldKey === 'ENVIRONMENT' && (
          <>
            <mesh position={[0, 0.35, 0]}>
              <dodecahedronGeometry args={[0.72, 0]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
            </mesh>
            <mesh position={[0, -0.55, 0]}>
              <cylinderGeometry args={[0.16, 0.22, 0.9, 12]} />
              <meshStandardMaterial color="#78350F" />
            </mesh>
            <mesh position={[0, 0.35, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[1.15, 0.05, 12, 48]} />
              <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.6} />
            </mesh>
          </>
        )}

        {worldKey === 'GOVERNMENT_SERVICES' && (
          <>
            <mesh position={[0, -0.65, 0]}>
              <boxGeometry args={[1.65, 0.24, 1.15]} />
              <meshStandardMaterial color={accent} />
            </mesh>
            {[-0.55, 0, 0.55].map((x) => (
              <mesh key={x} position={[x, 0, 0]}>
                <cylinderGeometry args={[0.1, 0.12, 1.1, 16]} />
                <meshStandardMaterial color="#F8FAFC" />
              </mesh>
            ))}
            <mesh position={[0, 0.65, 0]}>
              <sphereGeometry args={[0.55, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.45} />
            </mesh>
          </>
        )}

        {worldKey === 'OTHER' && (
          <>
            <mesh>
              <icosahedronGeometry args={[0.85, 0]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.45} wireframe />
            </mesh>
            <mesh>
              <icosahedronGeometry args={[0.52, 0]} />
              <meshStandardMaterial color={accent} emissive={color} emissiveIntensity={0.6} />
            </mesh>
          </>
        )}
      </group>
    </Float>
  );
};

interface CategoryWorld3DSceneProps {
  category: string;
  heightClass?: string;
  interactiveLabel?: string;
}

export const CategoryWorld3DScene: React.FC<CategoryWorld3DSceneProps> = ({
  category,
  heightClass = 'h-56 sm:h-64',
  interactiveLabel,
}) => {
  const worldKey = useMemo(() => normalizeCategoryWorldKey(category), [category]);
  const spec = CATEGORY_WORLD_SPECS[worldKey];
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    try {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      setReducedMotion(mq.matches);
    } catch {
      // ignore
    }
  }, []);

  const fallback = (
    <div
      className={`w-full ${heightClass} rounded-[14px] bg-gradient-to-br ${spec.bgGradient} border border-white/15 flex flex-col items-center justify-center p-4 text-center text-white`}
    >
      <div
        className="h-12 w-12 rounded-full border-2 flex items-center justify-center mb-2"
        style={{ borderColor: spec.accent, backgroundColor: `${spec.color}33` }}
      >
        <span className="h-4 w-4 rounded-full" style={{ backgroundColor: spec.accent }} />
      </div>
      <div className="text-sm font-bold">{spec.label}</div>
      <div className="text-xs text-white/80 mt-0.5">{spec.tagline}</div>
    </div>
  );

  if (reducedMotion) return fallback;

  return (
    <div
      className={`relative w-full ${heightClass} rounded-[14px] overflow-hidden bg-gradient-to-br ${spec.bgGradient} border border-white/15 shadow-inner`}
    >
      <WebGLErrorBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <Canvas camera={{ position: [0, 0.9, 3.8], fov: 42 }} dpr={[1, 1.5]}>
            <ambientLight intensity={0.75} />
            <directionalLight position={[4, 6, 4]} intensity={1.3} color="#FFFFFF" />
            <pointLight position={[-3, 2, -2]} intensity={0.9} color={spec.accent} />
            <CategorySculpture worldKey={worldKey} color={spec.color} accent={spec.accent} />
            <Sparkles count={24} scale={3.6} size={2.2} speed={0.4} color={spec.accent} />
            <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={0.8} />
          </Canvas>
        </Suspense>
      </WebGLErrorBoundary>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-[#070B19]/90 via-[#070B19]/50 to-transparent flex items-end justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-white">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: spec.accent }} />
            <span>{spec.badgeText}</span>
          </div>
          <div className="text-sm font-bold text-white mt-1">{spec.label}</div>
          <div className="text-[11px] text-[#CBD5E1]">{spec.tagline}</div>
        </div>
        {interactiveLabel && (
          <span className="text-[10px] font-semibold px-2 py-1 rounded bg-white/15 text-[#38C6D9]">
            {interactiveLabel}
          </span>
        )}
      </div>
    </div>
  );
};
