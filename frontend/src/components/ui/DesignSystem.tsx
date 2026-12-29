import React from 'react';

export const PageHeader: React.FC<{
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}> = ({ eyebrow, title, description, actions }) => (
  <div className="relative overflow-hidden rounded-2xl bg-[#0B1729] text-white border border-[#14B8A6]/25 shadow-civic3d px-6 py-5">
    <div className="absolute inset-0 civic-grid-bg opacity-30 pointer-events-none" aria-hidden="true" />
    <div
      aria-hidden="true"
      className="absolute -top-16 right-12 h-40 w-40 rounded-full bg-[#14B8A6]/18 blur-3xl pointer-events-none"
    />
    <div className="relative flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#5EEAD4]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#14B8A6]" />
            {eyebrow}
          </div>
        )}
        <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">{title}</h1>
        {description && <p className="text-xs sm:text-sm text-[#CBD5E1] max-w-3xl leading-relaxed">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  </div>
);

export const SectionCard: React.FC<{
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, right, children, className = '' }) => (
  <section className={`civic-panel-3d overflow-hidden ${className}`}>
    {(title || right) && (
      <div className="px-5 py-3.5 border-b border-[#E6EDF5] bg-[#F3F6FA] flex flex-wrap items-center justify-between gap-2">
        <div>
          {title && <h2 className="text-sm font-bold text-[#0B1729]">{title}</h2>}
          {subtitle && <p className="text-xs text-[#627D98] mt-0.5">{subtitle}</p>}
        </div>
        {right && <div className="flex items-center gap-2">{right}</div>}
      </div>
    )}
    <div className="p-5">{children}</div>
  </section>
);

export const StatTile: React.FC<{
  label: string;
  value: string | number;
  hint?: string;
  accent?: 'navy' | 'teal' | 'amber' | 'danger';
  icon?: React.ReactNode;
}> = ({ label, value, hint, accent = 'navy', icon }) => {
  const accentBar =
    accent === 'teal'
      ? 'bg-gradient-to-r from-[#0F8B83] to-[#14B8A6]'
      : accent === 'amber'
      ? 'bg-gradient-to-r from-[#B45309] to-[#F59E0B]'
      : accent === 'danger'
      ? 'bg-gradient-to-r from-[#991B1B] to-[#EF4444]'
      : 'bg-gradient-to-r from-[#0B1729] to-[#102A43]';
  return (
    <div className="civic-panel-3d p-4 relative overflow-hidden">
      <div className={`absolute top-0 left-0 right-0 h-1 ${accentBar}`} />
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#627D98]">{label}</span>
        {icon && <span className="text-[#0F8B83]">{icon}</span>}
      </div>
      <div className="mt-2 text-2xl font-extrabold text-[#0B1729] tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-[#486581]">{hint}</div>}
    </div>
  );
};

export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-3" aria-busy="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-11 rounded-xl civic-skeleton" />
    ))}
  </div>
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="border border-dashed border-[#D8E2EC] bg-[#F3F6FA] rounded-2xl py-10 px-6 text-center">
    {icon && (
      <div className="mx-auto mb-3 w-11 h-11 rounded-2xl bg-white border border-[#D8E2EC] text-[#0F8B83] flex items-center justify-center shadow-sm">
        {icon}
      </div>
    )}
    <div className="text-sm font-bold text-[#0B1729]">{title}</div>
    {description && <p className="text-xs text-[#486581] mt-1 max-w-md mx-auto">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);
