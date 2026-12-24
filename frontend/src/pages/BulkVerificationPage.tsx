import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  Upload,
  Play,
  Download,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Filter,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  FileText,
  UserCheck,
} from 'lucide-react';
import {
  BULK_TARGET_FIELDS,
  BulkEngineFindingDto,
  BulkPreviewDto,
  BulkVerificationJobDto,
  BulkVerificationResultDto,
  downloadBulkReportBlob,
  getGovernmentJobResults,
  listGovernmentBulkJobs,
  previewCitizenDemoDataset,
  reviewBulkResult,
  startGovernmentBulkJob,
} from '../api/bulkVerification';

const STATUS_BADGE: Record<string, string> = {
  VERIFIED_NO_ANOMALY_DETECTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  POTENTIAL_ANOMALY: 'bg-amber-50 text-amber-800 border-amber-200',
  DUPLICATE_SUSPECTED: 'bg-purple-50 text-purple-800 border-purple-200',
  DELAY_RISK: 'bg-orange-50 text-orange-800 border-orange-200',
  PROGRESS_EXPENDITURE_MISMATCH: 'bg-rose-50 text-rose-800 border-rose-200',
  VISUAL_EVIDENCE_MISMATCH: 'bg-red-50 text-red-800 border-red-200',
  INSUFFICIENT_DATA: 'bg-slate-100 text-slate-700 border-slate-200',
};

const REVIEW_BADGE: Record<string, string> = {
  PENDING_REVIEW: 'bg-slate-100 text-slate-700 border-slate-200',
  CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-slate-100 text-slate-600 border-slate-300',
  FURTHER_INVESTIGATION: 'bg-amber-50 text-amber-800 border-amber-200',
  FIELD_VERIFICATION_REQUESTED: 'bg-blue-50 text-blue-800 border-blue-200',
};

function parseJsonSafe<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const BulkVerificationPage: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourceSystem, setSourceSystem] = useState('GOV_BULK_VERIFICATION');
  const [preview, setPreview] = useState<BulkPreviewDto | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [uploadPct, setUploadPct] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submittingJob, setSubmittingJob] = useState(false);

  const [jobs, setJobs] = useState<BulkVerificationJobDto[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [results, setResults] = useState<BulkVerificationResultDto[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [reviewFilter, setReviewFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedResultId, setExpandedResultId] = useState<string | null>(null);
  const [remarksMap, setRemarksMap] = useState<Record<string, string>>({});
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null);

  const loadJobs = async (autoSelectFirst = false) => {
    try {
      const list = await listGovernmentBulkJobs();
      setJobs(list);
      if (autoSelectFirst && list.length > 0 && !selectedJobId) {
        setSelectedJobId(list[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load bulk verification jobs.');
    }
  };

  useEffect(() => {
    loadJobs(true);
  }, []);

  useEffect(() => {
    if (!selectedJobId) {
      setResults([]);
      return;
    }
    setLoadingResults(true);
    getGovernmentJobResults(selectedJobId)
      .then((rows) => setResults(rows))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load job results.'))
      .finally(() => setLoadingResults(false));
  }, [selectedJobId]);

  const activeJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || null,
    [jobs, selectedJobId],
  );

  const handleFileSelect = async (file: File | null) => {
    setError(null);
    setSuccessMsg(null);
    setPreview(null);
    setSelectedFile(file);
    if (!file) return;

    setLoadingPreview(true);
    setUploadPct(15);
    try {
      const p = await previewCitizenDemoDataset(file, undefined, setUploadPct);
      setPreview(p);
      setMapping(p.suggestedMapping || {});
      setUploadPct(100);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to preview uploaded dataset.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleStartJob = async () => {
    if (!selectedFile) return;
    setSubmittingJob(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const job = await startGovernmentBulkJob(selectedFile, sourceSystem, mapping, setUploadPct);
      setSuccessMsg(
        `Bulk AI Verification job ${job.jobReference} (${job.status}) completed for ${job.processedRecords} project(s) and routed findings to authorized District/State/Ministry queues.`,
      );
      await loadJobs(false);
      setSelectedJobId(job.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bulk AI verification job failed.');
    } finally {
      setSubmittingJob(false);
    }
  };

  const handleReviewDecision = async (
    resultId: string,
    decision: 'CONFIRMED' | 'REJECTED' | 'FURTHER_INVESTIGATION' | 'FIELD_VERIFICATION_REQUESTED',
  ) => {
    setSavingReviewId(resultId);
    setError(null);
    try {
      const remarks = remarksMap[resultId] || `Marked ${decision} via Bulk AI Verification Console`;
      const updated = await reviewBulkResult(resultId, decision, remarks);
      setResults((prev) => prev.map((r) => (r.id === resultId ? updated : r)));
      setSuccessMsg(`Saved decision ${decision} for ${updated.workCode}${updated.assignedInspectorRef ? ` (Assigned: ${updated.assignedInspectorRef})` : ''}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save reviewer decision.');
    } finally {
      setSavingReviewId(null);
    }
  };

  const handleDownload = async (format: 'csv' | 'pdf', mode: 'projects' | 'district' | 'engine' = 'projects') => {
    if (!selectedJobId) return;
    try {
      const blob = await downloadBulkReportBlob(selectedJobId, format, mode);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        format === 'pdf'
          ? `nirikshan_bulk_report_${activeJob?.jobReference || 'job'}.pdf`
          : `nirikshan_bulk_${mode}_${activeJob?.jobReference || 'job'}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to export report.');
    }
  };

  const filteredResults = useMemo(() => {
    return results.filter((r) => {
      if (statusFilter !== 'ALL' && r.verificationStatus !== statusFilter) return false;
      if (reviewFilter !== 'ALL' && r.reviewStatus !== reviewFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          r.workCode.toLowerCase().includes(q) ||
          (r.projectTitle || '').toLowerCase().includes(q) ||
          (r.district || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [results, statusFilter, reviewFilter, searchTerm]);

  const districtChart = useMemo(() => {
    const map = new Map<string, { total: number; flagged: number }>();
    for (const r of results) {
      const key = r.district || 'UNSPECIFIED';
      const entry = map.get(key) || { total: 0, flagged: 0 };
      entry.total += 1;
      if (r.verificationStatus !== 'VERIFIED_NO_ANOMALY_DETECTED') entry.flagged += 1;
      map.set(key, entry);
    }
    return Array.from(map.entries())
      .map(([district, stats]) => ({ district, ...stats }))
      .sort((a, b) => b.flagged - a.flagged)
      .slice(0, 8);
  }, [results]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center space-x-2">
            <ShieldCheck className="h-5 w-5 text-[#0755B8]" />
            <h1 className="text-lg font-extrabold text-[#17365D]">
              Government Bulk AI Verification &amp; Authority Routing
            </h1>
          </div>
          <p className="text-xs text-[#475569] mt-1">
            Upload official CSV/XLSX public-works datasets, execute all 5 AI verification engines, route jurisdiction-scoped findings to District/State/Ministry authorities, and record human review decisions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadJobs(false)}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-slate-100 text-xs font-semibold text-[#1E293B]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh Jobs</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Upload & Trigger Panel */}
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-5 shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-[#17365D] flex items-center space-x-2">
          <FileSpreadsheet className="h-4 w-4 text-[#0755B8]" />
          <span>1. Upload Dataset &amp; Trigger 5-Engine Pipeline</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5 space-y-1">
            <label className="block text-xs font-semibold text-[#334155]">Dataset File (.csv / .xlsx)</label>
            <div className="flex items-center space-x-2">
              <label className="cursor-pointer inline-flex items-center space-x-1.5 px-3 py-2 bg-[#0755B8] hover:bg-[#064596] text-white rounded text-xs font-semibold">
                <Upload className="h-3.5 w-3.5" />
                <span>Choose File</span>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                />
              </label>
              <span className="text-xs text-[#475569] truncate">
                {selectedFile ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(1)} KB)` : 'No file selected'}
              </span>
            </div>
          </div>

          <div className="md:col-span-4 space-y-1">
            <label className="block text-xs font-semibold text-[#334155]">Source Provenance Label</label>
            <input
              type="text"
              value={sourceSystem}
              onChange={(e) => setSourceSystem(e.target.value)}
              className="w-full text-xs border border-[#CBD5E1] rounded px-3 py-2 text-[#1E293B]"
            />
          </div>

          <div className="md:col-span-3 flex justify-end">
            <button
              type="button"
              disabled={!selectedFile || !preview || preview.validRecords === 0 || submittingJob || loadingPreview}
              onClick={handleStartJob}
              className="w-full inline-flex items-center justify-center space-x-2 px-4 py-2 bg-[#15803D] hover:bg-[#166534] text-white rounded text-xs font-bold disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{submittingJob ? 'Running Pipeline...' : 'Run Bulk AI Verification'}</span>
            </button>
          </div>
        </div>

        {uploadPct > 0 && uploadPct < 100 && (
          <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
            <div className="h-full bg-[#0755B8]" style={{ width: `${uploadPct}%` }} />
          </div>
        )}

        {preview && (
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded p-3 space-y-3">
            <div className="flex flex-wrap gap-4 text-xs">
              <span>Total: <strong>{preview.totalRecords}</strong></span>
              <span className="text-emerald-700">Valid: <strong>{preview.validRecords}</strong></span>
              <span className="text-red-600">Invalid: <strong>{preview.invalidRecords}</strong></span>
              <span className="text-amber-700">Duplicates: <strong>{preview.duplicateIdsCount}</strong></span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {preview.detectedHeaders.map((h) => (
                <div key={h} className="bg-white border border-[#E2E8F0] rounded p-2 space-y-1">
                  <div className="text-[11px] font-semibold text-[#334155] truncate">{h}</div>
                  <select
                    value={mapping[h] ?? ''}
                    onChange={(e) => setMapping((prev) => ({ ...prev, [h]: e.target.value }))}
                    className="w-full text-[11px] border border-[#CBD5E1] rounded px-2 py-1"
                  >
                    {BULK_TARGET_FIELDS.map((f) => (
                      <option key={f.value} value={f.value}>{f.label}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Job Selector + Summary + Charts + Exports */}
      <div className="bg-white border border-[#DCE3EC] rounded-lg p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <label className="text-xs font-bold text-[#17365D]">Verification Job:</label>
            <select
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="text-xs border border-[#CBD5E1] rounded px-3 py-1.5 bg-white text-[#1E293B] min-w-[280px]"
            >
              {jobs.length === 0 && <option value="">No bulk verification jobs yet</option>}
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.jobReference} — {j.fileName} ({j.status}, {j.processedRecords} works)
                </option>
              ))}
            </select>
          </div>

          {activeJob && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownload('csv', 'projects')}
                className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-slate-100 text-[11px] font-semibold text-[#17365D]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Projects CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload('csv', 'district')}
                className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-slate-100 text-[11px] font-semibold text-[#17365D]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>District CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload('csv', 'engine')}
                className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-slate-100 text-[11px] font-semibold text-[#17365D]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Engine Findings CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload('pdf')}
                className="inline-flex items-center space-x-1 px-3 py-1.5 rounded bg-[#0755B8] hover:bg-[#064596] text-white text-[11px] font-semibold"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Official PDF Report</span>
              </button>
            </div>
          )}
        </div>

        {activeJob && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {[
                { label: 'Processed', val: activeJob.processedRecords, cls: 'bg-slate-50 border-slate-200 text-[#17365D]' },
                { label: 'No Anomaly', val: activeJob.noAnomalyCount, cls: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
                { label: 'Cost Anomaly', val: activeJob.anomalyCount, cls: 'bg-amber-50 border-amber-200 text-amber-800' },
                { label: 'Duplicate Group', val: activeJob.duplicateGroupCount, cls: 'bg-purple-50 border-purple-200 text-purple-800' },
                { label: 'Delay Risk', val: activeJob.delayRiskCount, cls: 'bg-orange-50 border-orange-200 text-orange-800' },
                { label: 'Spend Mismatch', val: activeJob.progressMismatchCount, cls: 'bg-rose-50 border-rose-200 text-rose-800' },
                { label: 'Visual Mismatch', val: activeJob.visualMismatchCount, cls: 'bg-red-50 border-red-200 text-red-800' },
                { label: 'Human Review', val: activeJob.humanReviewCount, cls: 'bg-blue-50 border-blue-200 text-blue-800' },
              ].map((k) => (
                <div key={k.label} className={`border rounded p-2.5 ${k.cls}`}>
                  <div className="text-[10px] font-semibold uppercase">{k.label}</div>
                  <div className="text-lg font-bold mt-0.5">{k.val}</div>
                </div>
              ))}
            </div>

            {/* District & Engine Visual Breakdown */}
            {districtChart.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-[#E2E8F0] rounded p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-[#17365D]">District-Wise Flagged Concentration</div>
                  <div className="space-y-2">
                    {districtChart.map((d) => {
                      const pct = d.total > 0 ? Math.round((d.flagged * 100) / d.total) : 0;
                      return (
                        <div key={d.district} className="space-y-1 text-[11px]">
                          <div className="flex justify-between">
                            <span className="font-semibold text-[#334155]">{d.district}</span>
                            <span className="text-[#64748B]">{d.flagged} flagged / {d.total} works ({pct}%)</span>
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-[#0755B8]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="border border-[#E2E8F0] rounded p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-[#17365D]">5-Engine Detection Breakdown</div>
                  <div className="space-y-2 text-[11px]">
                    {[
                      { name: 'Cost Anomaly Detection', count: activeJob.anomalyCount, color: 'bg-amber-500' },
                      { name: 'Duplicate Project Detection', count: activeJob.duplicateGroupCount, color: 'bg-purple-500' },
                      { name: 'Delay Prediction', count: activeJob.delayRiskCount, color: 'bg-orange-500' },
                      { name: 'Progress-Expenditure Consistency', count: activeJob.progressMismatchCount, color: 'bg-rose-500' },
                      { name: 'Visual Evidence Consistency', count: activeJob.visualMismatchCount, color: 'bg-red-600' },
                    ].map((eng) => {
                      const denom = Math.max(activeJob.processedRecords, 1);
                      const pct = Math.min(100, Math.round((eng.count * 100) / denom));
                      return (
                        <div key={eng.name} className="space-y-1">
                          <div className="flex justify-between">
                            <span className="font-semibold text-[#334155]">{eng.name}</span>
                            <span className="text-[#64748B]">{eng.count} project(s)</span>
                          </div>
                          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full ${eng.color}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between pt-2 border-t border-[#E2E8F0]">
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-[#64748B]" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs border border-[#CBD5E1] rounded px-2.5 py-1.5 bg-white"
            >
              <option value="ALL">All AI Statuses</option>
              <option value="VERIFIED_NO_ANOMALY_DETECTED">No Anomaly</option>
              <option value="POTENTIAL_ANOMALY">Cost Anomaly</option>
              <option value="DUPLICATE_SUSPECTED">Duplicate Suspected</option>
              <option value="DELAY_RISK">Delay Risk</option>
              <option value="PROGRESS_EXPENDITURE_MISMATCH">Spend Mismatch</option>
              <option value="VISUAL_EVIDENCE_MISMATCH">Visual Mismatch</option>
              <option value="INSUFFICIENT_DATA">Insufficient Data</option>
            </select>
            <select
              value={reviewFilter}
              onChange={(e) => setReviewFilter(e.target.value)}
              className="text-xs border border-[#CBD5E1] rounded px-2.5 py-1.5 bg-white"
            >
              <option value="ALL">All Review States</option>
              <option value="PENDING_REVIEW">Pending Review</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="REJECTED">Rejected</option>
              <option value="FURTHER_INVESTIGATION">Further Investigation</option>
              <option value="FIELD_VERIFICATION_REQUESTED">Field Verification Requested</option>
            </select>
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search work code, title, district..."
            className="text-xs border border-[#CBD5E1] rounded px-3 py-1.5 sm:w-64"
          />
        </div>

        {/* Results Table */}
        <div className="border border-[#E2E8F0] rounded overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3">Work Code</th>
                <th className="py-2.5 px-3">Project</th>
                <th className="py-2.5 px-3">District / State</th>
                <th className="py-2.5 px-3">AI Status</th>
                <th className="py-2.5 px-3">VPS / DCI</th>
                <th className="py-2.5 px-3">Review Status</th>
                <th className="py-2.5 px-3">Inspect &amp; Decide</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loadingResults ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[#64748B]">Loading verification results...</td>
                </tr>
              ) : filteredResults.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[#64748B]">No verification results match the current filter.</td>
                </tr>
              ) : (
                filteredResults.map((r) => {
                  const isOpen = expandedResultId === r.id;
                  const findings = parseJsonSafe<BulkEngineFindingDto[]>(r.findingsJson, []);
                  return (
                    <React.Fragment key={r.id}>
                      <tr className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#17365D]">{r.workCode}</td>
                        <td className="py-2.5 px-3 text-[#1E293B]">{r.projectTitle}</td>
                        <td className="py-2.5 px-3 text-[#475569]">{r.district}, {r.state}</td>
                        <td className="py-2.5 px-3">
                          <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${STATUS_BADGE[r.verificationStatus] || 'bg-slate-100'}`}>
                            {r.verificationStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          VPS: {r.verificationPriorityScore ?? 'N/A'} | DCI: {r.dataCompletenessIndex ?? 'N/A'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${REVIEW_BADGE[r.reviewStatus] || 'bg-slate-100'}`}>
                            {r.reviewStatus}
                          </span>
                          {r.assignedInspectorRef && (
                            <div className="text-[10px] text-[#0755B8] mt-0.5 flex items-center space-x-1">
                              <UserCheck className="h-3 w-3" />
                              <span>{r.assignedInspectorRef}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => setExpandedResultId(isOpen ? null : r.id)}
                            className="inline-flex items-center space-x-1 text-[11px] font-semibold text-[#0755B8] hover:underline"
                          >
                            <span>{findings.length} finding(s)</span>
                            {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[#F8FAFC]">
                          <td colSpan={7} className="p-4 space-y-3">
                            <div className="space-y-2">
                              {findings.length === 0 ? (
                                <div className="text-xs text-[#475569]">No anomalies flagged by the 5 AI engines.</div>
                              ) : (
                                findings.map((f, idx) => (
                                  <div key={idx} className="bg-white border border-[#E2E8F0] rounded p-3 text-xs space-y-1">
                                    <div className="flex items-center justify-between font-bold text-[#17365D]">
                                      <span>{f.engineName} — {f.findingCategory}</span>
                                      {f.confidence !== null && (
                                        <span className="text-[11px] text-[#475569]">Confidence: {(f.confidence * 100).toFixed(0)}%</span>
                                      )}
                                    </div>
                                    <p className="text-[#334155]">{f.explanation}</p>
                                    <div className="text-[11px] text-[#0755B8] font-medium">
                                      Recommended Action: {f.recommendedAction}
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>

                            {/* Human Reviewer Decision Bar */}
                            <div className="bg-white border border-[#CBD5E1] rounded p-3 space-y-2">
                              <div className="text-xs font-bold text-[#17365D]">
                                Authorized Reviewer Decision (Mandatory Human Gate)
                              </div>
                              <div className="flex flex-col md:flex-row gap-2">
                                <input
                                  type="text"
                                  value={remarksMap[r.id] ?? r.reviewerRemarks ?? ''}
                                  onChange={(e) => setRemarksMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                  placeholder="Enter verification remarks / justification..."
                                  className="flex-1 text-xs border border-[#CBD5E1] rounded px-3 py-1.5"
                                />
                                <div className="flex flex-wrap gap-1.5">
                                  {(
                                    [
                                      { d: 'CONFIRMED', label: 'Confirm Finding', cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
                                      { d: 'REJECTED', label: 'Dismiss / False Positive', cls: 'bg-slate-600 hover:bg-slate-700 text-white' },
                                      { d: 'FURTHER_INVESTIGATION', label: 'Further Investigation', cls: 'bg-amber-600 hover:bg-amber-700 text-white' },
                                      { d: 'FIELD_VERIFICATION_REQUESTED', label: 'Route Field Verification', cls: 'bg-[#0755B8] hover:bg-[#064596] text-white' },
                                    ] as const
                                  ).map((btn) => (
                                    <button
                                      key={btn.d}
                                      type="button"
                                      disabled={savingReviewId === r.id}
                                      onClick={() => handleReviewDecision(r.id, btn.d)}
                                      className={`px-2.5 py-1.5 rounded text-[11px] font-semibold transition disabled:opacity-50 ${btn.cls}`}
                                    >
                                      {btn.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
