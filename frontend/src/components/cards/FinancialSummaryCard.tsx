import React from 'react';
import { IndianRupee, TrendingUp, AlertCircle } from 'lucide-react';
import { ProjectFinancialsDto } from '../../types/project';

interface FinancialSummaryCardProps {
  financials: ProjectFinancialsDto;
}

export const formatINR = (amount: number | null | undefined): string => {
  if (amount === null || amount === undefined) return '₹0.00';
  const val = Number(amount);
  if (val >= 10000000) {
    return `₹${(val / 10000000).toFixed(2)} Cr`;
  } else if (val >= 100000) {
    return `₹${(val / 100000).toFixed(2)} L`;
  }
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val);
};

export const FinancialSummaryCard: React.FC<FinancialSummaryCardProps> = ({ financials }) => {
  const sanctioned = Number(financials.sanctionedAmount || 0);
  const spent = Number(financials.cumulativeExpenditure || 0);
  const unspent = Math.max(0, sanctioned - spent);
  const spendPct = sanctioned > 0 ? Math.min(100, (spent / sanctioned) * 100) : 0;
  const physicalPct = Number(financials.reportedPhysicalProgressPct || 0);

  // Divergence check
  const divergence = Math.abs(spendPct - physicalPct);
  const hasDivergence = divergence > 20;

  return (
    <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b border-[#D8E2EC] pb-3">
        <h3 className="text-sm font-bold text-[#0B1729] flex items-center space-x-2">
          <IndianRupee className="h-4 w-4 text-[#0F8B83]" />
          <span>Financial Overview & Physical Progress</span>
        </h3>
        {hasDivergence && (
          <span className="flex items-center space-x-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D]">
            <AlertCircle className="h-3 w-3 text-[#B45309]" />
            <span>Spend/Progress Divergence: {divergence.toFixed(0)}%</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#F3F6FA] p-3 rounded-lg border border-[#D8E2EC]">
          <div className="text-[11px] font-semibold text-[#486581] uppercase tracking-wider">Sanctioned Cost</div>
          <div className="text-lg font-bold text-[#0B1729] mt-1">{formatINR(sanctioned)}</div>
          <div className="text-[10px] text-[#627D98] mt-0.5">{financials.sanctionOrders.length} sanction order(s)</div>
        </div>

        <div className="bg-[#F3F6FA] p-3 rounded-lg border border-[#D8E2EC]">
          <div className="text-[11px] font-semibold text-[#486581] uppercase tracking-wider">Cumulative Spent</div>
          <div className="text-lg font-bold text-[#0F8B83] mt-1">{formatINR(spent)}</div>
          <div className="text-[10px] text-[#627D98] mt-0.5">{spendPct.toFixed(1)}% of sanctioned</div>
        </div>

        <div className="bg-[#F3F6FA] p-3 rounded-lg border border-[#D8E2EC]">
          <div className="text-[11px] font-semibold text-[#486581] uppercase tracking-wider">Unspent Balance</div>
          <div className="text-lg font-bold text-[#B45309] mt-1">{formatINR(unspent)}</div>
          <div className="text-[10px] text-[#627D98] mt-0.5">{(100 - spendPct).toFixed(1)}% remaining</div>
        </div>

        <div className="bg-[#F3F6FA] p-3 rounded-lg border border-[#D8E2EC]">
          <div className="text-[11px] font-semibold text-[#486581] uppercase tracking-wider">Physical Progress</div>
          <div className="text-lg font-bold text-[#0F8B83] mt-1 flex items-baseline space-x-1">
            <span>{physicalPct.toFixed(0)}%</span>
            <TrendingUp className="h-3.5 w-3.5 text-[#0F8B83] ml-1 inline" />
          </div>
          <div className="text-[10px] text-[#627D98] mt-0.5">As per field inspections</div>
        </div>
      </div>

      {/* Progress Bars */}
      <div className="space-y-2 pt-1 text-xs">
        <div>
          <div className="flex justify-between text-[11px] text-[#486581] mb-1">
            <span>Financial Utilization</span>
            <span className="font-mono text-[#0B1729] font-medium">{spendPct.toFixed(1)}%</span>
          </div>
          <div className="w-full bg-[#D8E2EC] rounded-full h-2 overflow-hidden border border-[#CBD5E1]">
            <div className="bg-[#0F8B83] h-full rounded-full transition-all" style={{ width: `${spendPct}%` }} />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-[#486581] mb-1">
            <span>Reported Physical Completion</span>
            <span className="font-mono text-[#0B1729] font-medium">{physicalPct.toFixed(1)}%</span>
          </div>
          <div className="w-full bg-[#D8E2EC] rounded-full h-2 overflow-hidden border border-[#CBD5E1]">
            <div className="bg-[#B45309] h-full rounded-full transition-all" style={{ width: `${Math.min(100, physicalPct)}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
};
