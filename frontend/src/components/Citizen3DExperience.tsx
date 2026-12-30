import React, { useEffect, useRef, useState } from 'react';
import {
  Droplets,
  Route,
  Zap,
  HeartPulse,
  GraduationCap,
  Trash2,
  Waves,
  ShieldAlert,
  Building2,
  Layers,
  QrCode,
  ArrowRight,
  CheckCircle2,
  Eye,
  Mic,
  MicOff,
  Sparkles,
} from 'lucide-react';
import {
  CATEGORY_WORLD_SPECS,
  CategoryWorld3DScene,
  CategoryWorldKey,
  normalizeCategoryWorldKey,
} from './CategoryWorld3DScene';
import { CitizenIntakeDraft, runCitizenAiIntake } from '../api/agentic';
import { AnimatedCounter, MagneticButton, ScrollReveal, Tilt3DCard } from './Motion3D';

interface Citizen3DExperienceProps {
  onReportProblem: (category?: string) => void;
  onExploreWorks: (category?: string) => void;
  onOpenMap: () => void;
}

const CATEGORY_WORLDS = [
  { key: 'EDUCATION', label: 'Education', desc: 'Every child deserves a better education', icon: GraduationCap },
  { key: 'DRINKING_WATER', label: 'Water Supply', desc: 'Every drop matters — pipelines & supply', icon: Droplets },
  { key: 'HEALTH', label: 'Healthcare', desc: 'Hospitals, PHCs & 112 emergency care', icon: HeartPulse },
  { key: 'WOMEN_SAFETY', label: "Women's Safety", desc: 'Confidential safe contact (112 / 181)', icon: ShieldAlert },
  { key: 'ROADS', label: 'Roads & Transport', desc: 'CC roads, potholes & rural bridges', icon: Route },
  { key: 'SANITATION', label: 'Sanitation & Waste', desc: 'Cleanliness, public toilets & waste', icon: Trash2 },
  { key: 'ELECTRICITY', label: 'Electricity & Lights', desc: 'Streetlights, transformers & hazards', icon: Zap },
  { key: 'ENVIRONMENT', label: 'Environment & Drainage', desc: 'Stormwater drains & green cover', icon: Waves },
  { key: 'GOVERNMENT_SERVICES', label: 'Government Services', desc: 'Civic offices & panchayat bhavans', icon: Building2 },
  { key: 'OTHER', label: 'Other / General Issues', desc: 'All other local civic needs & grievances', icon: Layers },
];

const SIX_STEPS = [
  '1. Voice / Text Intake',
  '2. AI Classification',
  '3. Policy & Privacy Gate',
  '4. Auto Dept Routing',
  '5. Field Photo Proof',
  '6. Verified Closure / Dispute',
];

export const Citizen3DExperience: React.FC<Citizen3DExperienceProps> = ({
  onReportProblem,
  onExploreWorks,
  onOpenMap,
}) => {
  const [showAwakenIntro, setShowAwakenIntro] = useState<boolean>(() => {
    try {
      return !sessionStorage.getItem('nirikshan_eye_awakened');
    } catch {
      return false;
    }
  });
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [activeStep, setActiveStep] = useState(3);
  const [selectedWorldKey, setSelectedWorldKey] = useState<CategoryWorldKey>('DRINKING_WATER');
  const [voiceLang, setVoiceLang] = useState<'mr' | 'hi' | 'en'>('mr');
  const [listening, setListening] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [voiceDraft, setVoiceDraft] = useState<CitizenIntakeDraft | null>(null);
  const [processingVoice, setProcessingVoice] = useState(false);
  const recognitionRef = useRef<any>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const handleAnalyzeAndSwitchWorld = async (text: string, lang: 'mr' | 'hi' | 'en') => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setProcessingVoice(true);
    setVoiceStatus('AI analysing complaint & switching 3D Category World...');
    try {
      const res = await runCitizenAiIntake(trimmed, lang);
      const nextWorld = normalizeCategoryWorldKey(res.draft.category);
      setSelectedWorldKey(nextWorld);
      setVoiceDraft(res.draft);
      setVoiceStatus(`Switched 3D World to ${CATEGORY_WORLD_SPECS[nextWorld].label} (${Math.round((res.classification.confidence || 0.8) * 100)}% AI confidence).`);
    } catch {
      setVoiceStatus('Could not classify automatically; select a 3D world below or proceed to form.');
    } finally {
      setProcessingVoice(false);
    }
  };

  const handleSpeakWorldChange = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceStatus('Browser speech recognition is unavailable here; type your issue below to switch 3D world.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = voiceLang === 'mr' ? 'mr-IN' : voiceLang === 'hi' ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || '';
      setVoiceText(transcript);
      handleAnalyzeAndSwitchWorld(transcript, voiceLang);
    };
    rec.onerror = () => {
      setListening(false);
      setVoiceStatus('Microphone speech not captured; you can type your issue below.');
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    setVoiceStatus(`Listening in ${voiceLang === 'mr' ? 'Marathi' : voiceLang === 'hi' ? 'Hindi' : 'English'}...`);
    rec.start();
  };

  const handleLaunchReportWithWorld = (catOverride?: string) => {
    const targetCat = catOverride || selectedWorldKey;
    try {
      sessionStorage.setItem('nirikshan_preselected_category', targetCat);
      if (voiceDraft) {
        sessionStorage.setItem('nirikshan_voice_world_draft', JSON.stringify(voiceDraft));
      }
    } catch {
      // ignore
    }
    onReportProblem(targetCat);
  };

  const dismissIntro = () => {
    try {
      sessionStorage.setItem('nirikshan_eye_awakened', '1');
    } catch {
      // ignore
    }
    setShowAwakenIntro(false);
  };

  // Interactive 3D Civic Network Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const nodes = Array.from({ length: 26 }, (_, i) => ({
      x: (Math.sin(i * 1.7) * 0.42 + 0.5) * 600,
      y: (Math.cos(i * 2.3) * 0.38 + 0.5) * 260,
      z: ((i % 5) + 1) * 0.35,
      vx: Math.cos(i) * 0.25,
      vy: Math.sin(i) * 0.25,
    }));

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 10 || n.x > w - 10) n.vx *= -1;
        if (n.y < 10 || n.y > h - 10) n.vy *= -1;
      }

      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < 130) {
            ctx.strokeStyle = `rgba(56, 198, 217, ${Math.max(0.08, 1 - dist / 130) * 0.45})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }

      nodes.forEach((n, idx) => {
        ctx.fillStyle = idx % 3 === 0 ? '#38C6D9' : '#FFFFFF';
        ctx.beginPath();
        ctx.arc(n.x, n.y, 2.2 + n.z * 1.4, 0, Math.PI * 2);
        ctx.fill();
      });

      animId = window.requestAnimationFrame(render);
    };
    animId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(animId);
  }, []);

  return (
    <div style={{ fontFamily: "'Inter', system-ui, sans-serif" }} className="space-y-6">
      {/* The Eye Awakens Intro */}
      {showAwakenIntro && (
        <div className="fixed inset-0 z-[100] bg-[#101B35]/95 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-[18px] bg-[#101B35] border border-[#38C6D9]/40 p-7 text-center text-white shadow-2xl space-y-5">
            <div className="mx-auto h-16 w-16 rounded-full bg-[#2457C5]/30 border border-[#38C6D9] flex items-center justify-center shadow-[0_0_30px_rgba(56,198,217,0.35)]">
              <Eye className="h-8 w-8 text-[#38C6D9] animate-pulse" />
            </div>
            <div className="text-xs font-semibold uppercase tracking-[0.22em] text-[#38C6D9]">
              The Eye Awakens
            </div>
            <h2
              className="text-2xl sm:text-3xl font-extrabold tracking-tight"
              style={{ fontFamily: "'Manrope', sans-serif" }}
            >
              YOUR VOICE. OUR RESPONSIBILITY.
            </h2>
            <p className="text-sm text-[#CBD5E1]">
              NIRIKSHAN connects citizens, AI policy verification, and district field officers in transparent real time.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={dismissIntro}
                className="px-5 py-2.5 rounded-[10px] bg-[#2457C5] hover:bg-[#38C6D9] hover:text-[#101B35] text-white text-sm font-bold transition-colors"
              >
                Enter Citizen Portal
              </button>
              <button
                type="button"
                onClick={dismissIntro}
                className="px-4 py-2.5 rounded-[10px] border border-white/25 text-xs font-semibold text-[#CBD5E1] hover:text-white"
              >
                Skip Intro
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive 3D Civic Network Hero */}
      <section
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width - 0.5) * 6;
          const y = ((e.clientY - rect.top) / rect.height - 0.5) * -6;
          setTilt({ x, y });
        }}
        onMouseLeave={() => setTilt({ x: 0, y: 0 })}
        className="relative overflow-hidden rounded-[16px] bg-gradient-to-br from-[#101B35] via-[#152852] to-[#2457C5] text-white p-6 md:p-8 shadow-lg border border-[#2457C5]/40"
        style={{
          transform: `perspective(1100px) rotateX(${tilt.y}deg) rotateY(${tilt.x}deg)`,
          transition: 'transform 160ms ease-out',
        }}
      >
        <canvas
          ref={canvasRef}
          width={640}
          height={260}
          className="absolute inset-0 w-full h-full opacity-55 pointer-events-none"
        />
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-[#38C6D9]/40 text-xs font-semibold text-[#38C6D9]">
              <Eye className="h-3.5 w-3.5" />
              <span>NIRIKSHAN 3D Civic Intelligence Portal</span>
            </div>
            <h1
              className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight"
              style={{ fontFamily: "'Manrope', sans-serif" }}
            >
              YOUR VOICE. <span className="text-[#38C6D9]">OUR RESPONSIBILITY.</span>
            </h1>
            <p className="text-sm text-[#E2E8F0] max-w-2xl">
              Transforming public grievances into meaningful action through intelligent technology, transparent governance, and accountable administration.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <MagneticButton
                type="button"
                onClick={() => handleLaunchReportWithWorld()}
                className="px-5 py-2.5 rounded-[10px] bg-[#38C6D9] hover:bg-white text-[#101B35] text-sm font-extrabold inline-flex items-center gap-2 transition-colors"
              >
                <span>Raise a Grievance</span>
                <ArrowRight className="h-4 w-4" />
              </MagneticButton>
              <MagneticButton
                type="button"
                onClick={() => onExploreWorks()}
                className="px-4 py-2.5 rounded-[10px] bg-white/10 hover:bg-white/20 border border-white/20 text-white text-sm font-semibold"
              >
                Explore NIRIKSHAN
              </MagneticButton>
              <MagneticButton
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.setItem('nirikshan_initial_section', 'track');
                  } catch {
                    // ignore
                  }
                  onReportProblem();
                }}
                className="px-4 py-2.5 rounded-[10px] bg-white/10 hover:bg-white/20 border border-white/20 text-white text-sm font-semibold"
              >
                Track Your Complaint
              </MagneticButton>
              <MagneticButton
                type="button"
                onClick={onOpenMap}
                className="px-4 py-2.5 rounded-[10px] bg-white/10 hover:bg-white/20 border border-[#38C6D9]/40 text-[#38C6D9] text-sm font-semibold"
              >
                Live GIS Map
              </MagneticButton>
            </div>
            <div className="flex flex-wrap gap-5 pt-2 text-xs text-[#CBD5E1]">
              <div><strong className="text-white text-sm"><AnimatedCounter value={10} /></strong> Category Worlds</div>
              <div><strong className="text-[#38C6D9] text-sm"><AnimatedCounter value={6} /></strong> Step Tracking</div>
              <div><strong className="text-white text-sm"><AnimatedCounter value={3} /></strong> Languages (MR / HI / EN)</div>
            </div>
          </div>

          {/* QR Ticket Card */}
          <div className="lg:col-span-4 bg-white/10 backdrop-blur-md border border-white/20 rounded-[14px] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#38C6D9]">
                QR Ticket &amp; Live Tracking
              </span>
              <QrCode className="h-5 w-5 text-[#38C6D9]" />
            </div>
            <div className="text-xs text-[#E2E8F0]">
              Every grievance &amp; public work generates a tamper-evident Reference ID and scannable QR ticket for instant status updates.
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono bg-[#101B35]/70 rounded-lg px-3 py-2 border border-white/10">
              <span>REF: JA-2026-LIVE</span>
              <span className="text-[#38C6D9]">6-STEP TRACKED</span>
            </div>
          </div>
        </div>
      </section>

      {/* 6-Step Tracker */}
      <section className="bg-[#F6F8FC] border border-[#DCE4F2] rounded-[14px] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#101B35]" style={{ fontFamily: "'Manrope', sans-serif" }}>
            6-Step Transparent Grievance Lifecycle
          </h2>
          <span className="text-xs font-semibold text-[#2457C5]">Click any step to preview</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {SIX_STEPS.map((label, idx) => {
            const done = idx <= activeStep;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setActiveStep(idx)}
                className={`p-3 rounded-[10px] border text-left transition-all ${
                  done
                    ? 'bg-[#2457C5] border-[#2457C5] text-white shadow-sm'
                    : 'bg-white border-[#DCE4F2] text-[#334155] hover:border-[#38C6D9]'
                }`}
              >
                <CheckCircle2 className={`h-4 w-4 mb-1.5 ${done ? 'text-[#38C6D9]' : 'text-[#94A3B8]'}`} />
                <div className="text-xs font-semibold leading-snug">{label}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 10 Category Worlds + Speak & the World Changes */}
      <section className="bg-[#F6F8FC] border border-[#DCE4F2] rounded-[14px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#101B35]" style={{ fontFamily: "'Manrope', sans-serif" }}>
              10 Civic Category Worlds &amp; Speak-to-Switch 3D
            </h2>
            <p className="text-xs text-[#475569]">
              Speak in Marathi, Hindi, or English — the 3D world morphs to your issue and pre-fills your complaint form.
            </p>
          </div>
          <div className="inline-flex rounded-[8px] border border-[#DCE4F2] bg-white p-0.5 text-xs">
            {([
              ['mr', 'मराठी'],
              ['hi', 'हिन्दी'],
              ['en', 'English'],
            ] as const).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => setVoiceLang(code)}
                className={`px-2.5 py-1 rounded-[6px] font-semibold transition-colors ${
                  voiceLang === code ? 'bg-[#2457C5] text-white' : 'text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Speak & the World Changes Bar + Live Three.js 3D Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-5">
            <CategoryWorld3DScene
              category={selectedWorldKey}
              heightClass="h-60 sm:h-64"
              interactiveLabel="Three.js 3D · Drag to Orbit"
            />
          </div>
          <div className="lg:col-span-7 bg-white border border-[#DCE4F2] rounded-[14px] p-4 flex flex-col justify-between space-y-3">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2457C5]">
                  <Sparkles className="h-3.5 w-3.5 text-[#38C6D9]" />
                  <span>Speak &amp; the World Changes</span>
                </span>
                <span className="text-[11px] font-semibold text-[#475569]">
                  Active World: {CATEGORY_WORLD_SPECS[selectedWorldKey].label}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={voiceText}
                  onChange={(e) => setVoiceText(e.target.value)}
                  placeholder="Speak or type e.g. 'आमच्या गावात ३ दिवसांपासून पाणी नाही' / 'Broken road near school'"
                  className="flex-1 rounded-[8px] border border-[#CBD5E1] px-3 py-2 text-xs text-[#101B35] focus:outline-none focus:border-[#2457C5]"
                />
                <button
                  type="button"
                  onClick={handleSpeakWorldChange}
                  className={`px-3.5 py-2 rounded-[8px] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                    listening
                      ? 'bg-[#EF4444] text-white'
                      : 'bg-[#101B35] hover:bg-[#2457C5] text-white'
                  }`}
                >
                  {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5 text-[#38C6D9]" />}
                  <span>{listening ? 'Stop' : 'Speak'}</span>
                </button>
                <button
                  type="button"
                  disabled={processingVoice || !voiceText.trim()}
                  onClick={() => handleAnalyzeAndSwitchWorld(voiceText, voiceLang)}
                  className="px-3.5 py-2 rounded-[8px] bg-[#2457C5] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold shrink-0"
                >
                  {processingVoice ? 'Switching...' : 'Switch 3D'}
                </button>
              </div>
              {voiceStatus && (
                <div className="text-xs text-[#0F6E6A] bg-[#E6F4F3] border border-[#0F6E6A]/20 rounded-[8px] px-3 py-2">
                  {voiceStatus}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => handleLaunchReportWithWorld()}
                className="px-4 py-2 rounded-[8px] bg-[#2457C5] hover:bg-[#101B35] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <span>{voiceDraft ? 'Auto-Fill & Report in This World' : `Report in ${CATEGORY_WORLD_SPECS[selectedWorldKey].label}`}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onExploreWorks(selectedWorldKey)}
                className="px-3.5 py-2 rounded-[8px] border border-[#CBD5E1] text-xs font-semibold text-[#101B35] hover:bg-[#F8FAFC]"
              >
                Explore {CATEGORY_WORLD_SPECS[selectedWorldKey].label} Works
              </button>
            </div>
          </div>
        </div>

        <ScrollReveal>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {CATEGORY_WORLDS.map((cat) => {
              const Icon = cat.icon;
              const active = selectedWorldKey === cat.key;
              const spec = CATEGORY_WORLD_SPECS[cat.key as CategoryWorldKey];
              return (
                <Tilt3DCard
                  key={cat.key}
                  onClick={() => setSelectedWorldKey(cat.key as CategoryWorldKey)}
                  onDoubleClick={() => handleLaunchReportWithWorld(cat.key)}
                  className={`cursor-pointer group rounded-[12px] p-3.5 text-left transition-colors shadow-sm border ${
                    active
                      ? 'bg-[#101B35] border-[#38C6D9] text-white'
                      : 'bg-white hover:bg-[#101B35] border-[#DCE4F2] hover:border-[#38C6D9]'
                  }`}
                >
                  <Icon
                    className="h-5 w-5 mb-2 transition-colors"
                    style={{ color: active ? spec.accent : spec.color }}
                  />
                  <div className={`text-xs font-bold ${active ? 'text-white' : 'text-[#101B35] group-hover:text-white'}`}>
                    {cat.label}
                  </div>
                  <div className={`text-[11px] mt-0.5 leading-snug ${active ? 'text-[#CBD5E1]' : 'text-[#64748B] group-hover:text-[#CBD5E1]'}`}>
                    {cat.desc}
                  </div>
                </Tilt3DCard>
              );
            })}
          </div>
        </ScrollReveal>
      </section>
    </div>
  );
};
