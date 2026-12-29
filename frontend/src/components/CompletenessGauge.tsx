import React from 'react';
import { CompletenessStatus } from '../types/assessment';
import { Database } from 'lucide-react';

interface CompletenessGaugeProps {
  value: number | null; // 0.0 to 1.0
  status?: CompletenessStatus | string | null;
}

export const CompletenessGauge: React.FC<CompletenessGaugeProps> = ({ value, status }) => {
  const percentage = Math.round((value ?? 0) * 100);
  const isComplete = percentage >= 80;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[#486581] flex items-center gap-1.5 font-semibold">
          <Database className="h-3.5 w-3.5 text-[#0F8B83]" />
          <span>Data Completeness ({percentage}%)</span>
        </span>
        {status && (
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              isComplete
                ? 'bg-[#E6FAF7] text-[#0B6E68] border-[#99E6DC]'
                : 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]'
            }`}
          >
            {isComplete ? 'Complete Evidence' : 'Field Verification Recommended'}
          </span>
        )}
      </div>

      <div className="w-full bg-[#E6EDF5] rounded-full h-2 overflow-hidden">
        <div
          className={`h-full transition-all duration-500 rounded-full ${
            percentage >= 80
              ? 'bg-gradient-to-r from-[#0F8B83] to-[#14B8A6]'
              : percentage >= 50
              ? 'bg-gradient-to-r from-[#B45309] to-[#F59E0B]'
              : 'bg-gradient-to-r from-[#991B1B] to-[#EF4444]'
          }`}
          style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
        />
      </div>
    </div>
  );
};
