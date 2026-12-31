import React from 'react';
import { Clock, CheckCircle2, AlertTriangle, RotateCcw, Circle } from 'lucide-react';

interface SlaTimelineProps {
  status: string;
  createdAt?: string | null;
  deadlineAt?: string | null;
  compact?: boolean;
  escalationLevel?: number;
}

const STAGES = [
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'FIELD', label: 'Field Work' },
  { key: 'REVIEW', label: 'Officer Review' },
  { key: 'CITIZEN', label: 'Citizen Check' },
  { key: 'CLOSED', label: 'Closed' },
];

function getActiveStageIndex(status: string): number {
  const s = (status || '').toUpperCase();
  if (s === 'CLOSED' || s === 'RESOLVED') return 4;
  if (s === 'AWAITING_CITIZEN_CONFIRMATION') return 3;
  if (s === 'UNDER_REVIEW' || s === 'REOPENED' || s === 'DISPUTED' || s === 'ESCALATED' || s === 'HUMAN_REVIEW_REQUIRED' || s === 'HUMAN_INTERVENTION_REQUIRED') return 2;
  if (s === 'FIELD_VERIFICATION_IN_PROGRESS' || s === 'UNDER_VERIFICATION' || s === 'CLARIFICATION_REQUIRED') return 1;
  return 0;
}

function formatRemaining(ms: number): string {
  const absMs = Math.abs(ms);
  const days = Math.floor(absMs / 86400000);
  const hours = Math.floor((absMs % 86400000) / 3600000);
  if (days > 0) return `${days}d ${hours}h`;
  return `${Math.max(1, hours)}h`;
}

export const SlaTimeline: React.FC<SlaTimelineProps> = ({
  status,
  createdAt,
  deadlineAt,
  compact = false,
  escalationLevel = 0,
}) => {
  const upperStatus = (status || '').toUpperCase();
  const isClosed = upperStatus === 'CLOSED' || upperStatus === 'RESOLVED';
  const isReopened = upperStatus === 'REOPENED' || upperStatus === 'DISPUTED' || upperStatus === 'HUMAN_INTERVENTION_REQUIRED';
  const activeIdx = getActiveStageIndex(upperStatus);

  const now = Date.now();
  const startMs = createdAt ? new Date(createdAt).getTime() : NaN;
  const endMs = deadlineAt ? new Date(deadlineAt).getTime() : NaN;
  const hasWindow = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;

  const remainingMs = Number.isFinite(endMs) ? endMs - now : NaN;
  const isOverdue = !isClosed && Number.isFinite(remainingMs) && remainingMs <= 0;
  const isWarning = !isClosed && Number.isFinite(remainingMs) && remainingMs > 0 && remainingMs <= 24 * 3600000;
  const slaDays = hasWindow ? Math.max(1, Math.round((endMs - startMs) / 86400000)) : null;
  const progressPct = hasWindow
    ? isClosed
      ? 100
      : Math.max(4, Math.min(100, Math.round(((now - startMs) / (endMs - startMs)) * 100)))
    : isClosed
    ? 100
    : Math.round(((activeIdx + 1) / STAGES.length) * 100);

  const badgeClass = isClosed
    ? 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
    : isOverdue
    ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
    : isWarning
    ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
    : 'bg-[#EFF5FD] text-[#0755B8] border-[#C8DCF7]';

  const barColor = isClosed
    ? 'bg-[#15803D]'
    : isOverdue
    ? 'bg-[#DC2626]'
    : isWarning
    ? 'bg-[#D97706]'
    : 'bg-[#0F6E6A]';

  const statusText = isClosed
    ? 'Completed on record'
    : Number.isFinite(remainingMs)
    ? isOverdue
      ? `Overdue by ${formatRemaining(remainingMs)}`
      : `${formatRemaining(remainingMs)} remaining`
    : 'SLA clock active';

  if (compact) {
    return (
      <div className="space-y-1 min-w-[140px]">
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${badgeClass}`}>
          {isClosed ? (
            <CheckCircle2 className="h-3 w-3" />
          ) : isOverdue || isWarning ? (
            <AlertTriangle className="h-3 w-3" />
          ) : (
            <Clock className="h-3 w-3" />
          )}
          <span>{statusText}</span>
        </span>
        {Number.isFinite(endMs) && (
          <div className="w-full h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
            <div className={`h-full ${barColor}`} style={{ width: `${progressPct}%` }} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#DCE3EC] rounded-lg p-3 space-y-2.5">
      {/* Header row with real computed SLA window & status */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 font-semibold text-[#102A43]">
          <Clock className="h-3.5 w-3.5 text-[#0F6E6A]" />
          <span>{slaDays ? `${slaDays}-Day SLA Timeline` : 'SLA Timeline'}</span>
          {escalationLevel > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[10px] font-bold">
              Escalated L{escalationLevel}
            </span>
          )}
          {isReopened && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-[10px] font-bold">
              <RotateCcw className="h-2.5 w-2.5" />
              Reopened
            </span>
          )}
        </div>
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass}`}>
          {isClosed ? (
            <CheckCircle2 className="h-3 w-3" />
          ) : isOverdue || isWarning ? (
            <AlertTriangle className="h-3 w-3" />
          ) : (
            <Clock className="h-3 w-3" />
          )}
          <span>{statusText}</span>
        </span>
      </div>

      {/* SLA progress bar */}
      <div className="space-y-1">
        <div className="w-full h-2 rounded-full bg-[#E2E8F0] overflow-hidden">
          <div className={`h-full transition-all ${barColor}`} style={{ width: `${progressPct}%` }} />
        </div>
        <div className="flex justify-between text-[10px] text-[#64748B]">
          <span>Submitted: {Number.isFinite(startMs) ? new Date(startMs).toLocaleDateString() : 'Recorded'}</span>
          <span>{progressPct}% elapsed</span>
          <span>Due: {Number.isFinite(endMs) ? new Date(endMs).toLocaleDateString() : 'Pending'}</span>
        </div>
      </div>

      {/* 5-Stage Lifecycle Stepper */}
      <div className="grid grid-cols-5 gap-1 pt-1">
        {STAGES.map((stage, idx) => {
          const done = isClosed || idx < activeIdx;
          const current = !isClosed && idx === activeIdx;
          return (
            <div key={stage.key} className="flex flex-col items-center text-center gap-1">
              <div
                className={`h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-bold border ${
                  done
                    ? 'bg-[#15803D] border-[#15803D] text-white'
                    : current
                    ? isReopened || isOverdue
                      ? 'bg-[#FEF2F2] border-[#DC2626] text-[#DC2626]'
                      : 'bg-[#EFF5FD] border-[#0755B8] text-[#0755B8]'
                    : 'bg-white border-[#CBD5E1] text-[#94A3B8]'
                }`}
              >
                {done ? <CheckCircle2 className="h-3 w-3" /> : current ? <Circle className="h-2.5 w-2.5 fill-current" /> : idx + 1}
              </div>
              <span
                className={`text-[10px] leading-tight ${
                  done ? 'text-[#15803D] font-semibold' : current ? 'text-[#102A43] font-bold' : 'text-[#94A3B8]'
                }`}
              >
                {stage.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
