import React from 'react';
import {
  ShieldAlert,
  Cpu,
  Layers,
  Camera,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  FileText,
  MapPin,
  TrendingDown,
} from 'lucide-react';
import { AssessmentResponse, EngineResult, EngineStatus } from '../../types/assessment';
import { PriorityBadge } from '../PriorityBadge';
import { CompletenessGauge } from '../CompletenessGauge';

interface AssessmentViewProps {
  assessment: AssessmentResponse;
}

const renderEngineStatus = (status: EngineStatus) => {
  switch (status) {
    case 'EVALUATED':
      return (
        <span className="flex items-center space-x-1 text-[10px] font-semibold text-[#0B6E68] bg-[#E6FAF7] px-2 py-0.5 rounded border border-[#99E6DC]">
          <CheckCircle2 className="h-3 w-3" />
          <span>Evaluated</span>
        </span>
      );
    case 'INSUFFICIENT_DATA':
      return (
        <span className="flex items-center space-x-1 text-[10px] font-semibold text-[#92400E] bg-[#FEF3C7] px-2 py-0.5 rounded border border-[#FCD34D]">
          <HelpCircle className="h-3 w-3" />
          <span>Insufficient Data</span>
        </span>
      );
    case 'UNAVAILABLE':
      return (
        <span className="flex items-center space-x-1 text-[10px] font-semibold text-[#486581] bg-[#E6EDF5] px-2 py-0.5 rounded border border-[#CBD5E1]">
          <span>Unavailable</span>
        </span>
      );
    case 'FAILED':
      return (
        <span className="flex items-center space-x-1 text-[10px] font-semibold text-[#991B1B] bg-[#FEE2E2] px-2 py-0.5 rounded border border-[#FCA5A5]">
          <AlertTriangle className="h-3 w-3" />
          <span>Failed</span>
        </span>
      );
  }
};

interface EngineCardProps {
  title: string;
  weight: string;
  icon: React.ReactNode;
  result?: EngineResult | null;
  extra?: React.ReactNode;
}

const EngineCard: React.FC<EngineCardProps> = ({ title, weight, icon, result, extra }) => {
  if (!result) return null;

  return (
    <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-4 space-y-3 shadow-sm">
      <div className="flex items-center justify-between border-b border-[#D8E2EC] pb-2">
        <div className="flex items-center space-x-2">
          {icon}
          <div>
            <div className="text-xs font-bold text-[#0B1729]">{title}</div>
            <div className="text-[10px] text-[#486581]">Weight: {weight}</div>
          </div>
        </div>
        <div>{renderEngineStatus(result.status)}</div>
      </div>

      <div className="flex items-baseline justify-between">
        <div className="text-[11px] text-[#486581]">Engine Score:</div>
        <div className="text-xl font-bold font-mono">
          {result.score !== null && result.score !== undefined ? (
            <span
              className={
                result.score >= 70
                  ? 'text-[#B91C1C]'
                  : result.score >= 40
                  ? 'text-[#B45309]'
                  : 'text-[#0F8B83]'
              }
            >
              {result.score.toFixed(1)} / 100
            </span>
          ) : (
            <span className="text-[#627D98] text-sm">N/A</span>
          )}
        </div>
      </div>

      {result.confidence !== null && result.confidence !== undefined && (
        <div className="flex items-center justify-between text-[11px] text-[#486581]">
          <span>Confidence:</span>
          <span className="font-mono text-[#0B1729] font-medium">{(result.confidence * 100).toFixed(0)}%</span>
        </div>
      )}

      {result.confidenceNote && (
        <div className="text-[11px] text-[#0B1729] bg-[#F3F6FA] p-2 rounded border border-[#D8E2EC] leading-relaxed">
          {result.confidenceNote}
        </div>
      )}

      {extra}

      {result.supportingEvidenceRefs && result.supportingEvidenceRefs.length > 0 && (
        <div className="text-[10px] text-[#486581] flex items-center space-x-1">
          <FileText className="h-3 w-3 text-[#627D98]" />
          <span>Evidence refs: {result.supportingEvidenceRefs.join(', ')}</span>
        </div>
      )}
    </div>
  );
};

export const AssessmentView: React.FC<AssessmentViewProps> = ({ assessment }) => {
  const summary = assessment.assessmentSummary;
  const engines = assessment.engineResults;
  const explain = assessment.explainability;
  const tri = assessment.crossEvidenceTriangulation;

  return (
    <div className="space-y-6">
      {/* Assessment Headline Card */}
      <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#D8E2EC] pb-4">
          <div>
            <div className="flex items-center space-x-3">
              <span className="text-2xl font-extrabold text-[#0B1729]">
                Verification Priority Score:
              </span>
              <span className="text-3xl font-extrabold font-mono text-[#0F8B83]">
                {summary.verificationPriorityScore !== null
                  ? summary.verificationPriorityScore.toFixed(1)
                  : 'N/A'}
              </span>
              <PriorityBadge level={summary.priorityLevel} showScore={false} />
            </div>
            <p className="text-xs text-[#486581] mt-1">
              Evaluated on {new Date(summary.evaluatedAt).toLocaleString()} • Model {summary.modelVersion}
            </p>
          </div>

          <div className="md:w-64">
            <CompletenessGauge
              value={summary.dataCompletenessIndex}
              status={summary.completenessStatus}
            />
          </div>
        </div>

        {summary.disclaimer && (
          <div className="text-xs text-[#486581] italic bg-[#F3F6FA] p-3 rounded-lg border border-[#D8E2EC]">
            {summary.disclaimer}
          </div>
        )}
      </div>

      {/* 5 Engines Breakdown */}
      <div>
        <h4 className="text-xs font-bold text-[#486581] uppercase tracking-wider mb-3 flex items-center space-x-2">
          <Cpu className="h-4 w-4 text-[#0F8B83]" />
          <span>Multi-Engine Risk Breakdown (5 Core Algorithms)</span>
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Engine 1: Cost Anomaly */}
          <EngineCard
            title="Cost Anomaly Engine"
            weight="20%"
            icon={<TrendingDown className="h-4 w-4 text-[#0F8B83]" />}
            result={engines.costAnomaly}
          />

          {/* Engine 2: Duplicate Work Detection */}
          <EngineCard
            title="Duplicate Work Detection"
            weight="25%"
            icon={<Layers className="h-4 w-4 text-[#B45309]" />}
            result={engines.duplicateRisk}
          />

          {/* Engine 3: Delay Risk Engine */}
          <EngineCard
            title="Delay Risk Engine"
            weight="15%"
            icon={<Calendar className="h-4 w-4 text-[#486581]" />}
            result={engines.delayRisk}
          />

          {/* Engine 4: Progress-Spend Divergence */}
          <EngineCard
            title="Progress-Spend Divergence"
            weight="20%"
            icon={<AlertTriangle className="h-4 w-4 text-[#B45309]" />}
            result={engines.progressSpendDivergence}
          />

          {/* Engine 5: Visual Evidence Engine */}
          <EngineCard
            title="Visual Evidence Engine"
            weight="20%"
            icon={<Camera className="h-4 w-4 text-[#0F8B83]" />}
            result={engines.visualEvidence}
            extra={
              engines.visualEvidence && (
                <div className="grid grid-cols-2 gap-2 text-[10px] bg-[#F3F6FA] p-2 rounded border border-[#D8E2EC]">
                  <div>
                    <span className="text-[#486581] block">Track A (Metadata):</span>
                    <span className="font-mono text-[#0B1729] font-semibold">
                      {engines.visualEvidence.trackAMetadataConsistencyScore !== null &&
                      engines.visualEvidence.trackAMetadataConsistencyScore !== undefined
                        ? `${engines.visualEvidence.trackAMetadataConsistencyScore.toFixed(0)}%`
                        : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#486581] block">Track B (Reported Stage):</span>
                    <span className="font-mono text-[#0B1729] font-semibold">
                      {engines.visualEvidence.trackBStageClassificationScore !== null &&
                      engines.visualEvidence.trackBStageClassificationScore !== undefined
                        ? `${engines.visualEvidence.trackBStageClassificationScore.toFixed(0)}%`
                        : 'N/A'}
                    </span>
                  </div>
                </div>
              )
            }
          />
        </div>
      </div>

      {/* Cross-Evidence Triangulation Matrix */}
      {tri && (
        <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-4 space-y-3 shadow-sm">
          <h4 className="text-xs font-bold text-[#0B1729] uppercase tracking-wider flex items-center space-x-2">
            <CheckCircle2 className="h-4 w-4 text-[#0F8B83]" />
            <span>Cross-Evidence Triangulation Matrix</span>
          </h4>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="bg-[#F3F6FA] p-2.5 rounded-lg border border-[#D8E2EC]">
              <span className="text-[#486581] text-[11px] block">MB & Expenditure Sync:</span>
              <span className="font-semibold text-[#0B1729]">
                {tri.isMbExpenditureSynchronized === null
                  ? 'Insufficient Records'
                  : tri.isMbExpenditureSynchronized
                  ? '✓ Synchronized'
                  : '⚠ Discrepancy Found'}
              </span>
            </div>

            <div className="bg-[#F3F6FA] p-2.5 rounded-lg border border-[#D8E2EC]">
              <span className="text-[#486581] text-[11px] block">Visual Stage Consistent:</span>
              <span className="font-semibold text-[#0B1729]">
                {tri.isVisualStageConsistent === null
                  ? 'No Stage Photo'
                  : tri.isVisualStageConsistent
                  ? '✓ Consistent'
                  : '⚠ Stage Divergence'}
              </span>
            </div>

            <div className="bg-[#F3F6FA] p-2.5 rounded-lg border border-[#D8E2EC]">
              <span className="text-[#486581] text-[11px] block">Geotag Within Tolerance:</span>
              <span className="font-semibold text-[#0B1729]">
                {tri.isGeotagWithinTolerance === null
                  ? 'No EXIF Coordinates'
                  : tri.isGeotagWithinTolerance
                  ? '✓ Within 100m'
                  : '⚠ Distance Outlier'}
              </span>
            </div>

            <div className="bg-[#F3F6FA] p-2.5 rounded-lg border border-[#D8E2EC]">
              <span className="text-[#486581] text-[11px] block">Spatial Duplicate Detected:</span>
              <span className="font-semibold text-[#0B1729]">
                {tri.duplicateSpatialFound === null
                  ? 'No Candidates'
                  : tri.duplicateSpatialFound
                  ? '⚠ Co-located Work Order'
                  : '✓ Unique Location'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Explainability: Primary Risk Drivers & Suggested Field Checkpoints */}
      {explain && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Primary Drivers */}
          <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-4 space-y-3 shadow-sm">
            <h4 className="text-xs font-bold text-[#0B1729] uppercase tracking-wider flex items-center space-x-2">
              <ShieldAlert className="h-4 w-4 text-[#B45309]" />
              <span>Primary Verification Drivers</span>
            </h4>
            {explain.primaryRiskDrivers && explain.primaryRiskDrivers.length > 0 ? (
              <div className="space-y-2.5">
                {explain.primaryRiskDrivers.map((driver, idx) => (
                  <div key={idx} className="bg-[#F3F6FA] p-3 rounded-lg border border-[#D8E2EC] space-y-1">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-[#92400E]">{driver.factor}</span>
                      <span className="text-[#B91C1C] font-mono text-[11px] font-bold">{driver.impact}</span>
                    </div>
                    <p className="text-[11px] text-[#486581] leading-relaxed">{driver.description}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[#486581] italic">No significant risk drivers flagged.</div>
            )}
          </div>

          {/* Suggested Field Checkpoints */}
          <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-4 space-y-3 shadow-sm">
            <h4 className="text-xs font-bold text-[#0B1729] uppercase tracking-wider flex items-center space-x-2">
              <MapPin className="h-4 w-4 text-[#0F8B83]" />
              <span>Suggested Field Inspection Checkpoints</span>
            </h4>
            {explain.suggestedFieldCheckpoints && explain.suggestedFieldCheckpoints.length > 0 ? (
              <div className="space-y-2">
                {explain.suggestedFieldCheckpoints.map((cp, idx) => (
                  <div key={idx} className="bg-[#F3F6FA] p-2.5 rounded-lg border border-[#D8E2EC] flex items-start space-x-2 text-xs">
                    <span className="h-4 w-4 rounded-full bg-[#E6FAF7] text-[#0F8B83] border border-[#99E6DC] flex items-center justify-center text-[10px] flex-shrink-0 mt-0.5 font-bold">
                      {idx + 1}
                    </span>
                    <span className="text-[#0B1729]">{cp.checkpoint}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[#486581] italic">Standard random sample verification checklist applies.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
