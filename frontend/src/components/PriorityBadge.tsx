import React from 'react';
import { PriorityLevel } from '../types/assessment';
import { ShieldAlert, AlertTriangle, CheckCircle, Info } from 'lucide-react';

interface PriorityBadgeProps {
  level?: PriorityLevel | string | null;
  score?: number | null;
  showScore?: boolean;
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({ level = 'NOT_EVALUATED', score, showScore = true }) => {
  const normLevel = (level || 'NOT_EVALUATED').toUpperCase() as PriorityLevel;

  const config: Record<
    PriorityLevel,
    { bg: string; text: string; border: string; icon: React.ReactNode; label: string }
  > = {
    CRITICAL: {
      bg: 'bg-[#FEE2E2]',
      text: 'text-[#991B1B]',
      border: 'border-[#FCA5A5]',
      icon: <ShieldAlert className="h-3.5 w-3.5 text-[#B91C1C]" />,
      label: 'Critical Priority',
    },
    HIGH: {
      bg: 'bg-[#FEF3C7]',
      text: 'text-[#92400E]',
      border: 'border-[#FCD34D]',
      icon: <ShieldAlert className="h-3.5 w-3.5 text-[#B45309]" />,
      label: 'High Priority',
    },
    MODERATE: {
      bg: 'bg-[#EBF2FA]',
      text: 'text-[#102A43]',
      border: 'border-[#C6D8EB]',
      icon: <AlertTriangle className="h-3.5 w-3.5 text-[#102A43]" />,
      label: 'Moderate Priority',
    },
    LOW: {
      bg: 'bg-[#E6FAF7]',
      text: 'text-[#0B6E68]',
      border: 'border-[#99E6DC]',
      icon: <CheckCircle className="h-3.5 w-3.5 text-[#0F8B83]" />,
      label: 'Low Priority',
    },
    NOT_EVALUATED: {
      bg: 'bg-[#F3F6FA]',
      text: 'text-[#486581]',
      border: 'border-[#D8E2EC]',
      icon: <Info className="h-3.5 w-3.5 text-[#627D98]" />,
      label: 'Not Evaluated',
    },
  };

  const current = config[normLevel] || config.NOT_EVALUATED;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap ${current.bg} ${current.text} ${current.border}`}
    >
      {current.icon}
      <span>{current.label}</span>
      {showScore && score !== null && score !== undefined && (
        <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-white/70 font-mono text-[10px] font-bold text-[#0B1729] border border-black/10 tabular-nums">
          {score.toFixed(1)}
        </span>
      )}
    </span>
  );
};
