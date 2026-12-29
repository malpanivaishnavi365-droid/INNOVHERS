import React, { useEffect, useRef } from 'react';

interface SmartCityHero3DProps {
  className?: string;
}

interface Building {
  gx: number;
  gy: number;
  w: number;
  d: number;
  h: number;
  baseH: number;
  glow?: string;
  accent?: boolean;
  phase: number;
}

interface PulseArc {
  from: number;
  to: number;
  t: number;
  speed: number;
  color: string;
}

/**
 * Purely decorative, zero-dependency HTML5 Canvas 3D isometric smart-city visualization.
 * Includes pointer-tracked subtle parallax tilt, pulsing infrastructure telemetry nodes,
 * and automatic static rendering when `prefers-reduced-motion: reduce` is enabled.
 */
export const SmartCityHero3D: React.FC<SmartCityHero3DProps> = ({ className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let width = 0;
    let height = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Deterministic isometric city block layout (no Math.random jitter on re-render)
    const buildings: Building[] = [
      // Central civic hub tower
      { gx: 0, gy: 0, w: 1.15, d: 1.15, h: 128, baseH: 128, glow: '#14B8A6', accent: true, phase: 0.2 },
      // Ring 1 — key public infrastructure towers
      { gx: -2.2, gy: -0.6, w: 0.9, d: 0.9, h: 82, baseH: 82, glow: '#2DD4BF', accent: true, phase: 1.1 },
      { gx: 2.1, gy: -1.1, w: 0.95, d: 0.95, h: 94, baseH: 94, glow: '#0F8B83', accent: true, phase: 2.0 },
      { gx: -0.8, gy: 2.1, w: 1.0, d: 0.85, h: 72, baseH: 72, glow: '#38BDF8', accent: true, phase: 2.8 },
      { gx: 1.9, gy: 1.7, w: 0.85, d: 0.9, h: 66, baseH: 66, glow: '#14B8A6', accent: true, phase: 3.6 },
      { gx: -0.3, gy: -2.3, w: 0.95, d: 0.9, h: 76, baseH: 76, glow: '#5EEAD4', accent: true, phase: 4.4 },
      // Surrounding district fabric
      { gx: -3.5, gy: 0.8, w: 0.8, d: 0.8, h: 42, baseH: 42, phase: 0.5 },
      { gx: -2.8, gy: 2.2, w: 0.85, d: 0.75, h: 36, baseH: 36, phase: 1.7 },
      { gx: -3.2, gy: -2.1, w: 0.75, d: 0.85, h: 48, baseH: 48, phase: 2.4 },
      { gx: -1.8, gy: -3.4, w: 0.85, d: 0.8, h: 34, baseH: 34, phase: 3.1 },
      { gx: 1.1, gy: -3.2, w: 0.8, d: 0.8, h: 52, baseH: 52, phase: 3.9 },
      { gx: 3.4, gy: -2.4, w: 0.75, d: 0.8, h: 38, baseH: 38, phase: 4.7 },
      { gx: 3.6, gy: 0.2, w: 0.85, d: 0.9, h: 58, baseH: 58, phase: 5.1 },
      { gx: 3.1, gy: 2.9, w: 0.75, d: 0.75, h: 30, baseH: 30, phase: 0.9 },
      { gx: 0.5, gy: 3.5, w: 0.85, d: 0.75, h: 44, baseH: 44, phase: 1.5 },
      { gx: -1.9, gy: 3.6, w: 0.75, d: 0.75, h: 28, baseH: 28, phase: 2.9 },
      { gx: 1.3, gy: 0.2, w: 0.6, d: 0.6, h: 46, baseH: 46, phase: 0.3 },
      { gx: -1.3, gy: 0.7, w: 0.6, d: 0.6, h: 52, baseH: 52, phase: 2.1 },
      { gx: -1.1, gy: -1.2, w: 0.65, d: 0.65, h: 58, baseH: 58, phase: 3.4 },
      { gx: 0.9, gy: -1.5, w: 0.62, d: 0.62, h: 40, baseH: 40, phase: 4.1 },
    ];

    const arcs: PulseArc[] = [
      { from: 0, to: 1, t: 0.1, speed: 0.0045, color: '#2DD4BF' },
      { from: 0, to: 2, t: 0.4, speed: 0.0038, color: '#14B8A6' },
      { from: 0, to: 3, t: 0.7, speed: 0.0042, color: '#38BDF8' },
      { from: 0, to: 4, t: 0.2, speed: 0.0035, color: '#5EEAD4' },
      { from: 0, to: 5, t: 0.55, speed: 0.0048, color: '#14B8A6' },
      { from: 1, to: 5, t: 0.3, speed: 0.0032, color: '#2DD4BF' },
      { from: 2, to: 4, t: 0.8, speed: 0.0036, color: '#5EEAD4' },
      { from: 3, to: 4, t: 0.5, speed: 0.0039, color: '#38BDF8' },
    ];

    const particles = Array.from({ length: 28 }, (_, i) => ({
      gx: ((i * 73) % 100) / 10 - 5,
      gy: ((i * 41) % 100) / 10 - 5,
      z: 30 + ((i * 29) % 130),
      r: 1.1 + (i % 3) * 0.55,
      speed: 0.0008 + (i % 5) * 0.00025,
      phase: i * 0.65,
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const project = (gx: number, gy: number, gz: number, timeSec: number) => {
      const p = pointerRef.current;
      const scale = Math.min(width, height) / 10.6;
      const rot = 0.785 + p.x * 0.14 + Math.sin(timeSec * 0.18) * 0.04;
      const tilt = 0.52 + p.y * 0.07;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);
      const rx = gx * cosR - gy * sinR;
      const ry = gx * sinR + gy * cosR;
      const cx = width * 0.5;
      const cy = height * 0.59;
      return {
        x: cx + rx * scale,
        y: cy + ry * scale * tilt - gz * (scale / 58),
        depth: ry,
      };
    };

    const drawIsoBox = (b: Building, timeSec: number) => {
      const hw = b.w / 2;
      const hd = b.d / 2;
      const breath = prefersReduced ? 0 : Math.sin(timeSec * 1.15 + b.phase) * (b.accent ? 4.5 : 1.5);
      const h = b.baseH + breath;

      const b0 = project(b.gx - hw, b.gy - hd, 0, timeSec);
      const b1 = project(b.gx + hw, b.gy - hd, 0, timeSec);
      const b2 = project(b.gx + hw, b.gy + hd, 0, timeSec);
      const b3 = project(b.gx - hw, b.gy + hd, 0, timeSec);

      const t0 = project(b.gx - hw, b.gy - hd, h, timeSec);
      const t1 = project(b.gx + hw, b.gy - hd, h, timeSec);
      const t2 = project(b.gx + hw, b.gy + hd, h, timeSec);
      const t3 = project(b.gx - hw, b.gy + hd, h, timeSec);

      const topGrad = ctx.createLinearGradient(t0.x, t0.y, t2.x, t2.y);
      if (b.accent) {
        topGrad.addColorStop(0, 'rgba(45, 212, 191, 0.85)');
        topGrad.addColorStop(1, 'rgba(15, 139, 131, 0.58)');
      } else {
        topGrad.addColorStop(0, 'rgba(30, 58, 92, 0.9)');
        topGrad.addColorStop(1, 'rgba(16, 42, 67, 0.78)');
      }

      // Draw side faces sorted by depth
      const faces = [
        { pts: [b0, b1, t1, t0], shade: b.accent ? 'rgba(13, 88, 92, 0.78)' : 'rgba(13, 30, 52, 0.88)' },
        { pts: [b1, b2, t2, t1], shade: b.accent ? 'rgba(15, 118, 114, 0.68)' : 'rgba(19, 44, 72, 0.85)' },
        { pts: [b2, b3, t3, t2], shade: b.accent ? 'rgba(11, 56, 72, 0.82)' : 'rgba(11, 25, 44, 0.92)' },
        { pts: [b3, b0, t0, t3], shade: b.accent ? 'rgba(16, 74, 86, 0.72)' : 'rgba(15, 34, 58, 0.86)' },
      ].sort((a, c) => {
        const da = (a.pts[0].depth + a.pts[1].depth) / 2;
        const dc = (c.pts[0].depth + c.pts[1].depth) / 2;
        return da - dc;
      });

      // Only draw front-facing sides
      faces.slice(2).forEach((f) => {
        ctx.beginPath();
        ctx.moveTo(f.pts[0].x, f.pts[0].y);
        ctx.lineTo(f.pts[1].x, f.pts[1].y);
        ctx.lineTo(f.pts[2].x, f.pts[2].y);
        ctx.lineTo(f.pts[3].x, f.pts[3].y);
        ctx.closePath();
        ctx.fillStyle = f.shade;
        ctx.fill();
        ctx.strokeStyle = b.accent ? 'rgba(45, 212, 191, 0.38)' : 'rgba(148, 184, 218, 0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Subtle glowing window strips on accent towers
        if (b.accent) {
          for (let row = 0.22; row < 0.88; row += 0.2) {
            const lx1 = f.pts[0].x + (f.pts[3].x - f.pts[0].x) * row;
            const ly1 = f.pts[0].y + (f.pts[3].y - f.pts[0].y) * row;
            const lx2 = f.pts[1].x + (f.pts[2].x - f.pts[1].x) * row;
            const ly2 = f.pts[1].y + (f.pts[2].y - f.pts[1].y) * row;
            ctx.beginPath();
            ctx.moveTo(lx1 + (lx2 - lx1) * 0.14, ly1 + (ly2 - ly1) * 0.14);
            ctx.lineTo(lx1 + (lx2 - lx1) * 0.86, ly1 + (ly2 - ly1) * 0.86);
            ctx.strokeStyle = 'rgba(94, 234, 212, 0.32)';
            ctx.lineWidth = 1.1;
            ctx.stroke();
          }
        }
      });

      // Roof cap
      ctx.beginPath();
      ctx.moveTo(t0.x, t0.y);
      ctx.lineTo(t1.x, t1.y);
      ctx.lineTo(t2.x, t2.y);
      ctx.lineTo(t3.x, t3.y);
      ctx.closePath();
      ctx.fillStyle = topGrad;
      ctx.fill();
      ctx.strokeStyle = b.accent ? 'rgba(153, 246, 228, 0.72)' : 'rgba(148, 184, 218, 0.24)';
      ctx.lineWidth = b.accent ? 1.2 : 0.8;
      ctx.stroke();

      // Beacon halo on accent nodes
      if (b.accent) {
        const topCenter = project(b.gx, b.gy, h + 6, timeSec);
        const pulse = prefersReduced ? 0.5 : (Math.sin(timeSec * 2.4 + b.phase) + 1) / 2;
        const rad = 12 + pulse * 14;
        const glowGrad = ctx.createRadialGradient(topCenter.x, topCenter.y, 1, topCenter.x, topCenter.y, rad);
        glowGrad.addColorStop(0, b.glow || '#14B8A6');
        glowGrad.addColorStop(1, 'rgba(20, 184, 166, 0)');
        ctx.fillStyle = glowGrad;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(topCenter.x, topCenter.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        ctx.fillStyle = '#CCFBF1';
        ctx.beginPath();
        ctx.arc(topCenter.x, topCenter.y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const draw = (nowMs: number) => {
      const timeSec = nowMs * 0.001;
      const p = pointerRef.current;
      p.x += (p.tx - p.x) * 0.06;
      p.y += (p.ty - p.y) * 0.06;

      ctx.clearRect(0, 0, width, height);

      // Ambient teal aura behind the skyline
      const aura = ctx.createRadialGradient(width * 0.5, height * 0.54, 10, width * 0.5, height * 0.54, Math.min(width, height) * 0.52);
      aura.addColorStop(0, 'rgba(20, 184, 166, 0.24)');
      aura.addColorStop(0.55, 'rgba(15, 139, 131, 0.09)');
      aura.addColorStop(1, 'rgba(11, 23, 41, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, width, height);

      // Base city grid plane
      ctx.lineWidth = 1;
      for (let i = -5; i <= 5; i += 1) {
        const a = project(i, -5, 0, timeSec);
        const b = project(i, 5, 0, timeSec);
        ctx.strokeStyle = i === 0 ? 'rgba(45, 212, 191, 0.34)' : 'rgba(94, 234, 212, 0.1)';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        const c = project(-5, i, 0, timeSec);
        const d = project(5, i, 0, timeSec);
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.stroke();
      }

      // Radar rings centered at hub
      for (let r = 1.6; r <= 4.6; r += 1.5) {
        ctx.beginPath();
        for (let s = 0; s <= 48; s += 1) {
          const ang = (s / 48) * Math.PI * 2;
          const pt = project(Math.cos(ang) * r, Math.sin(ang) * r, 0.5, timeSec);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.strokeStyle = 'rgba(20, 184, 166, 0.18)';
        ctx.setLineDash([4, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Painter's sort buildings back-to-front
      const sorted = [...buildings].sort(
        (a, b) => project(a.gx, a.gy, 0, timeSec).depth - project(b.gx, b.gy, 0, timeSec).depth
      );
      sorted.forEach((b) => drawIsoBox(b, timeSec));

      // Data pulse arcs between civic hub and district nodes
      arcs.forEach((arc) => {
        if (!prefersReduced) {
          arc.t = (arc.t + arc.speed) % 1;
        }
        const fromB = buildings[arc.from];
        const toB = buildings[arc.to];
        const p0 = project(fromB.gx, fromB.gy, fromB.baseH + 8, timeSec);
        const p2 = project(toB.gx, toB.gy, toB.baseH + 8, timeSec);
        const midX = (p0.x + p2.x) / 2;
        const midY = Math.min(p0.y, p2.y) - 42;

        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(midX, midY, p2.x, p2.y);
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.28)';
        ctx.lineWidth = 1.25;
        ctx.stroke();

        // Moving pulse dot along curve
        const t = arc.t;
        const inv = 1 - t;
        const qx = inv * inv * p0.x + 2 * inv * t * midX + t * t * p2.x;
        const qy = inv * inv * p0.y + 2 * inv * t * midY + t * t * p2.y;
        ctx.beginPath();
        ctx.arc(qx, qy, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = '#CCFBF1';
        ctx.shadowColor = arc.color;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
      });

      // Ambient floating telemetry particles
      particles.forEach((pt) => {
        const z = prefersReduced ? pt.z : pt.z + Math.sin(timeSec * 0.9 + pt.phase) * 10;
        const pr = project(pt.gx, pt.gy, z, timeSec);
        ctx.fillStyle = 'rgba(94, 234, 212, 0.45)';
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      });

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (prefersReduced) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerRef.current.tx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerRef.current.ty = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };

    const handlePointerLeave = () => {
      pointerRef.current.tx = 0;
      pointerRef.current.ty = 0;
    };

    const onResize = () => {
      resize();
      if (prefersReduced) draw(0);
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);

    if (prefersReduced) {
      draw(0);
    } else {
      rafId = window.requestAnimationFrame(draw);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`w-full h-full block pointer-events-none select-none ${className}`}
    />
  );
};
