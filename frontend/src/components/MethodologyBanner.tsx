import React from 'react';
import { AlertTriangle } from 'lucide-react';

export const MethodologyBanner: React.FC = () => {
  return (
    <div className="bg-[#FEF3C7]/60 border border-[#FCD34D] rounded-2xl p-4 flex items-start gap-3 text-[#0B1729] shadow-sm">
      <div className="h-9 w-9 rounded-xl bg-[#FEF3C7] border border-[#FCD34D] flex items-center justify-center shrink-0">
        <AlertTriangle className="h-4.5 w-4.5 text-[#B45309]" />
      </div>
      <div className="text-xs leading-relaxed space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-[#92400E]">Methodological &amp; Regulatory Safeguard Notice</span>
          <span className="bg-white text-[#92400E] border border-[#FCD34D] px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold">
            GOI Decision-Support Standard
          </span>
        </div>
        <p className="text-[#78350F]">
          NIRIKSHAN is an evidence intelligence decision-support system designed to assist Ministry, State, and District authorities
          in scheduling targeted physical verification audits for MPLADS projects. Assessments compute an objective{' '}
          <strong className="text-[#0B1729]">Verification-Priority Score (0–100)</strong> to prioritize inspection queues.
        </p>
        <p className="text-[#92400E] font-medium">
          Priority scores <span className="underline font-bold text-[#0B1729]">never indicate fraud, guilt, criminal irregularity, or corruption</span>.
          Missing documents or photographs represent an evidence completeness deficit (<span className="font-mono text-[#92400E]">C_data</span>), not evidence of wrongdoing.
        </p>
      </div>
    </div>
  );
};
