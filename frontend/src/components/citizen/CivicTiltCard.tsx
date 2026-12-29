import React, { useRef, useState } from 'react';

interface CivicTiltCardProps extends React.HTMLAttributes<HTMLDivElement> {
  maxTilt?: number;
  glare?: boolean;
  children: React.ReactNode;
}

/**
 * Pure presentation wrapper providing subtle 3D perspective hover tilt
 * on pointer devices. Automatically disabled for touch & reduced motion.
 */
export const CivicTiltCard: React.FC<CivicTiltCardProps> = ({
  maxTilt = 4,
  glare = false,
  className = '',
  children,
  style,
  ...rest
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * maxTilt * 2,
      ry: (px - 0.5) * maxTilt * 2,
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const handleLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={{
        ...style,
        transform: tilt.active
          ? `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(0)`
          : 'perspective(900px) rotateX(0deg) rotateY(0deg)',
        transition: tilt.active
          ? 'transform 120ms ease-out'
          : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
        willChange: tilt.active ? 'transform' : undefined,
      }}
      className={`relative overflow-hidden ${className}`}
      {...rest}
    >
      {glare && tilt.active && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
          style={{
            background: `radial-gradient(280px circle at ${tilt.gx}% ${tilt.gy}%, rgba(20, 184, 166, 0.12), transparent 70%)`,
          }}
        />
      )}
      {children}
    </div>
  );
};
