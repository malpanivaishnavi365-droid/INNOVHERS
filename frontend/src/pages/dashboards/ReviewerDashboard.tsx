import React, { useEffect, useState } from 'react';
import {
  ClipboardCheck,
  IndianRupee,
  MapPin,
  Camera,
  ArrowRight,
  RefreshCw,
  FileSpreadsheet,
  AlertCircle,
} from 'lucide-react';
import { MethodologyBanner } from '../../components/MethodologyBanner';
import { PriorityBadge } from '../../components/PriorityBadge';
import { CompletenessGauge } from '../../components/CompletenessGauge';
import { formatINR } from '../../components/cards/FinancialSummaryCard';
import { AnalyticsSummaryDto, ProjectSummaryDto } from '../../types/project';
import { fetchAnalyticsSummary } from '../../api/analytics';
import { fetchProjects } from '../../api/projects';
import { apiClient } from '../../api/client';
import { useActiveUser } from '../../hooks/useActiveUser';
import { PageHeader } from '../../components/ui/DesignSystem';

interface PendingInspectionItem {
  updateId: string;
  projectId: string;
  workCode: string;
  projectTitle: string;
  district: string;
  state: string;
  reportedByActor: string;
  reportedStage: string;
  reportedProgressPct: number;
  reportedRemarks?: string;
  reviewStatus: string;
  publishedToPublic: boolean;
  serverReceivedAt: string;
}

interface ReviewerDashboardProps {
  onSelectProject: (projectId: string) => void;
  onNavigateToProjects: () => void;
  onNavigateToMap: () => void;
}

export const ReviewerDashboard: React.FC<ReviewerDashboardProps> = ({
  onSelectProject,
  onNavigateToProjects,
  onNavigateToMap,
}) => {
  const user = useActiveUser();
  const activeDistrict = user.district || 'Varanasi';
  const activeState = user.state || 'Uttar Pradesh';

  const [summary, setSummary] = useState<AnalyticsSummaryDto | null>(null);
  const [districtProjects, setDistrictProjects] = useState<ProjectSummaryDto[]>([]);
  const [pendingInspections, setPendingInspections] = useState<PendingInspectionItem[]>([]);
  const [publicSummaries, setPublicSummaries] = useState<Record<string, string>>({});
  const [decisionMsg, setDecisionMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const sum = await fetchAnalyticsSummary();
      setSummary(sum);
    } catch (err: any) {
      setSummary(null);
      setError(
        err?.response?.status === 403 || err?.response?.status === 401
          ? 'Access denied: District Reviewer authorization required.'
          : err?.response?.data?.message || 'Unable to load district analytics from the backend service.'
      );
    }

    try {
      const page = await fetchProjects({ size: 10, district: activeDistrict });
      setDistrictProjects(page.content);
    } catch {
      setDistrictProjects([]);
    }

    try {
      const res = await apiClient.get<PendingInspectionItem[]>('/reviewer/inspections/pending', {
        params: { status: 'PENDING_REVIEW' },
      });
      setPendingInspections(res.data || []);
    } catch {
      setPendingInspections([]);
    } finally {
      setLoading(false);
    }
  };

  const handleInspectionDecision = async (
    updateId: string,
    decision: 'APPROVE' | 'REJECT' | 'REVERIFY'
  ) => {
    setDecisionMsg(null);
    try {
      await apiClient.post(`/reviewer/inspections/${updateId}/decision`, {
        decision,
        publicSummary: publicSummaries[updateId] || undefined,
      });
      setDecisionMsg(`Inspection ${updateId.slice(0, 8)} marked ${decision}.`);
      loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to record inspection review decision.');
    }
  };

  useEffect(() => {
    loadData();
    window.addEventListener('nirikshan_user_changed', loadData);
    return () => window.removeEventListener('nirikshan_user_changed', loadData);
  }, [activeDistrict]);

  const districtStats = summary?.districts?.find(
    (d) => d.district.toLowerCase() === activeDistrict.toLowerCase()
  ) || summary?.districts?.[0];

  const spendUtilizationPct =
    summary && summary.totalSanctionedAmount > 0
      ? (summary.totalCumulativeExpenditure / summary.totalSanctionedAmount) * 100
      : 0;

  return (
    <div className="space-y-6">
      <MethodologyBanner />

      {/* District Reviewer Jurisdiction Header */}
      <PageHeader
        eyebrow="District Officer Verification Workspace"
        title={`District Verification Workspace — ${activeDistrict}, ${activeState}`}
        description="Jurisdiction-locked review queue, MB & bill reconciliation status, and public-safe progress approvals"
        actions={
          <button
            onClick={loadData}
            className="flex items-center gap-1.5 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 px-4 py-2 rounded-xl border border-white/20 backdrop-blur-md transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        }
      />

      {/* District KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#D8E2EC] rounded-lg p-4 shadow-sm border-t-4 border-t-[#0F8B83]">
          <div className="flex items-center justify-between text-xs font-semibold text-[#627D98] uppercase mb-1">
            <span>District Works</span>
            <MapPin className="h-4 w-4 text-[#0F8B83]" />
          </div>
          <div className="text-2xl font-extrabold text-[#0B1729]">{districtStats?.totalProjects ?? summary?.totalProjects ?? 0}</div>
          <div className="text-[11px] text-[#627D98] mt-1">
            Pending Priority Audits: <span className="text-[#C2410C] font-bold">{districtStats?.highRiskCount ?? 0}</span>
          </div>
        </div>

        <div className="bg-white border border-[#D8E2EC] rounded-lg p-4 shadow-sm border-t-4 border-t-[#0F8B83]">
          <div className="flex items-center justify-between text-xs font-semibold text-[#627D98] uppercase mb-1">
            <span>Financial Utilization</span>
            <IndianRupee className="h-4 w-4 text-[#0F8B83]" />
          </div>
          <div className="text-2xl font-extrabold text-[#0B1729]">{formatINR(summary?.totalCumulativeExpenditure)}</div>
          <div className="text-[11px] text-[#627D98] mt-1">
            {spendUtilizationPct.toFixed(1)}% of {formatINR(summary?.totalSanctionedAmount)} sanctioned
          </div>
        </div>

        <div className="bg-white border border-[#D8E2EC] rounded-lg p-4 shadow-sm border-t-4 border-t-[#D97706]">
          <div className="flex items-center justify-between text-xs font-semibold text-[#627D98] uppercase mb-1">
            <span>Evidence Readiness</span>
            <Camera className="h-4 w-4 text-[#D97706]" />
          </div>
          <div className="mt-2">
            <CompletenessGauge
              value={districtStats?.averageCompletenessIndex ?? 0.85}
              status={(districtStats?.averageCompletenessIndex ?? 0.85) >= 0.8 ? 'COMPLETE_EVALUATION' : 'INSUFFICIENT_EVIDENCE_FIELD_VERIFICATION_RECOMMENDED'}
            />
          </div>
        </div>

        <div className="bg-white border border-[#D8E2EC] rounded-lg p-4 shadow-sm border-t-4 border-t-[#0B1729]">
          <div className="flex items-center justify-between text-xs font-semibold text-[#627D98] uppercase mb-1">
            <span>Unassessed Works</span>
            <FileSpreadsheet className="h-4 w-4 text-[#0B1729]" />
          </div>
          <div className="text-2xl font-extrabold text-[#0B1729]">{districtStats?.unassessedCount ?? 0}</div>
          <div className="text-[11px] text-[#627D98] mt-1">Open dossier to trigger first AI assessment</div>
        </div>
      </div>

      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-4 flex items-center justify-between gap-3 text-xs text-[#991B1B]">
          <span>{error}</span>
          <button
            onClick={loadData}
            className="px-3 py-1 bg-white border border-[#FECACA] rounded-md font-semibold hover:bg-[#FEF2F2]"
          >
            Retry
          </button>
        </div>
      )}

      {decisionMsg && (
        <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg p-3 text-xs text-[#0B6E68] font-medium">
          {decisionMsg}
        </div>
      )}

      {/* Pending Field Inspector Approvals & Public-Safe Updates */}
      <div className="bg-white border border-[#D8E2EC] rounded-lg p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-[#D8E2EC] pb-3">
          <h3 className="text-sm font-bold text-[#0B1729] flex items-center space-x-2">
            <ClipboardCheck className="h-4 w-4 text-[#0F8B83]" />
            <span>Field Inspector Submissions Pending Public-Safe Approval ({pendingInspections.length})</span>
          </h3>
        </div>
        {pendingInspections.length === 0 ? (
          <div className="text-xs text-[#627D98] py-3">
            No pending field inspection updates awaiting approval in {activeDistrict}.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingInspections.map((item) => (
              <div key={item.updateId} className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-md p-4 text-xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#0F8B83]">{item.workCode}</span>
                  <span className="text-[11px] text-[#486581]">
                    Stage: <strong>{item.reportedStage}</strong> • Reported Progress: <strong>{item.reportedProgressPct}%</strong>
                  </span>
                </div>
                <div className="font-semibold text-[#0B1729]">{item.projectTitle}</div>
                {item.reportedRemarks && <div className="text-[#486581]">{item.reportedRemarks}</div>}
                <input
                  type="text"
                  placeholder="Optional public-safe summary for Citizen Portal..."
                  value={publicSummaries[item.updateId] || ''}
                  onChange={(e) =>
                    setPublicSummaries((prev) => ({ ...prev, [item.updateId]: e.target.value }))
                  }
                  className="w-full bg-white border border-[#CBD5E1] rounded-md px-3 py-1.5 text-xs focus:outline-none focus:border-[#0F8B83]"
                />
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    onClick={() => handleInspectionDecision(item.updateId, 'APPROVE')}
                    className="px-3.5 py-1.5 rounded-md bg-[#0F8B83] text-white font-semibold hover:bg-[#0B6E68] transition-colors"
                  >
                    Approve &amp; Publish Public Update
                  </button>
                  <button
                    onClick={() => handleInspectionDecision(item.updateId, 'REVERIFY')}
                    className="px-3.5 py-1.5 rounded-md bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] font-semibold hover:bg-[#FEF3C7] transition-colors"
                  >
                    Request Re-Verification
                  </button>
                  <button
                    onClick={() => handleInspectionDecision(item.updateId, 'REJECT')}
                    className="px-3.5 py-1.5 rounded-md bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA] font-semibold hover:bg-[#FEE2E2] transition-colors"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pending Verification Priorities in District */}
      <div className="bg-white border border-[#D8E2EC] rounded-lg p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-[#D8E2EC] pb-3">
          <h3 className="text-sm font-bold text-[#0B1729] flex items-center space-x-2">
            <AlertCircle className="h-4 w-4 text-[#D97706]" />
            <span>{activeDistrict} Verification Queue (Click to Inspect Dossier, MBs &amp; Bills)</span>
          </h3>
          <div className="flex items-center gap-3">
            <button onClick={onNavigateToMap} className="text-xs text-[#0F8B83] hover:text-[#0B1729] font-semibold transition-colors">
              District Map
            </button>
            <button onClick={onNavigateToProjects} className="text-xs text-[#0F8B83] hover:text-[#0B1729] flex items-center gap-1 font-semibold transition-colors">
              <span>All District Works</span> <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          {districtProjects.map((p) => {
            const cData = p.latestAssessment?.dataCompletenessIndex;
            return (
              <div
                key={p.id}
                onClick={() => onSelectProject(p.id)}
                className="bg-[#F3F6FA] hover:bg-[#EBF2FA] p-4 rounded-md border border-[#D8E2EC] hover:border-[#93C5FD] transition cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-xs text-[#0F8B83] font-semibold">{p.workCode}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white text-[#486581] border border-[#D8E2EC]">
                      {p.status}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[#0B1729]">{p.title}</div>
                  <div className="text-[11px] text-[#627D98] flex flex-wrap gap-x-4 gap-y-1">
                    <span>Sanctioned: {formatINR(p.sanctionedAmount)}</span>
                    <span>Spent: {formatINR(p.cumulativeExpenditure)}</span>
                    <span>Physical: {p.reportedPhysicalProgressPct ?? 0}%</span>
                    {cData !== null && cData !== undefined && (
                      <span className={cData < 0.8 ? 'text-[#B45309] font-semibold' : 'text-[#0F8B83] font-semibold'}>
                        Evidence C_data: {(cData * 100).toFixed(0)}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center space-x-3 flex-shrink-0">
                  <PriorityBadge
                    level={p.latestAssessment?.priorityLevel}
                    score={p.latestAssessment?.verificationPriorityScore}
                  />
                  <ArrowRight className="h-4 w-4 text-[#627D98]" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
