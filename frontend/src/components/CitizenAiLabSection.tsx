import React, { useEffect, useMemo, useState } from 'react';
import {
  FlaskConical,
  Upload,
  Download,
  Play,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  UserCheck,
  Sparkles,
  CalendarClock,
} from 'lucide-react';
import {
  ActiveSevenDayBatchDto,
  BulkPreviewDto,
  BulkProjectAssessmentDto,
  CitizenDemoVerificationResponse,
  VerifyActiveBatchResponse,
  fetchActiveSevenDayBatch,
  getSampleDatasetUrl,
  previewCitizenDemoDataset,
  runCitizenDemoVerification,
  verifyActiveSevenDayBatch,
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

const PRIORITY_BADGE: Record<string, string> = {
  CRITICAL: 'bg-red-100 text-red-800 border-red-300',
  HIGH: 'bg-orange-100 text-orange-800 border-orange-300',
  NORMAL: 'bg-blue-50 text-blue-700 border-blue-200',
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CitizenAiLabSection: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadPct, setUploadPct] = useState<number>(0);
  const [preview, setPreview] = useState<BulkPreviewDto | null>(null);
  const [demoResult, setDemoResult] = useState<CitizenDemoVerificationResponse | null>(null);
  const [activeBatch, setActiveBatch] = useState<ActiveSevenDayBatchDto | null>(null);
  const [batchDispatch, setBatchDispatch] = useState<VerifyActiveBatchResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [runningAi, setRunningAi] = useState(false);
  const [aiStageIndex, setAiStageIndex] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedCode, setExpandedCode] = useState<string | null>(null);

  const loadActiveBatch = async (autoSelectFile = false) => {
    try {
      const b = await fetchActiveSevenDayBatch();
      setActiveBatch(b);
      if (autoSelectFile && b.recordCount > 0 && b.sanitizedCsv && b.fileName) {
        const autoFile = new File([b.sanitizedCsv], b.fileName, { type: 'text/csv' });
        await handleFileChange(autoFile);
      }
    } catch {
      // keep silent if backend offline
    }
  };

  useEffect(() => {
    loadActiveBatch(true);
  }, []);

  const AI_STAGES = [
    'Auto-detecting column names, aliases & structure',
    'Validating records & category classification',
    'Running duplicate detection & anomaly engines',
    'Calculating priority & assigning Field Inspectors',
  ];

  const handleFileChange = async (file: File | null) => {
    setError(null);
    setDemoResult(null);
    setPreview(null);
    setSelectedFile(file);
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      setError('Unsupported file format. Please upload a .csv or .xlsx dataset.');
      return;
    }

    setLoadingPreview(true);
    setUploadPct(15);
    try {
      const p = await previewCitizenDemoDataset(file, undefined, setUploadPct);
      setPreview(p);
      setUploadPct(100);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to parse dataset.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleUseBuiltInSample = async () => {
    setError(null);
    setLoadingPreview(true);
    try {
      const resp = await fetch(getSampleDatasetUrl());
      if (!resp.ok) throw new Error('Unable to download sample dataset.');
      const text = await resp.text();
      const sampleFile = new File([text], 'nirikshan_sample_public_works.csv', { type: 'text/csv' });
      await handleFileChange(sampleFile);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load sample dataset.');
      setLoadingPreview(false);
    }
  };

  const handleRunVerification = async () => {
    if (!selectedFile) return;
    setRunningAi(true);
    setError(null);
    setBatchDispatch(null);
    setAiStageIndex(1);
    const stageTimer = window.setInterval(() => {
      setAiStageIndex((prev) => (prev < 4 ? prev + 1 : prev));
    }, 550);
    try {
      if (activeBatch?.fileName && selectedFile.name === activeBatch.fileName && activeBatch.recordCount > 0) {
        const res = await verifyActiveSevenDayBatch();
        setAiStageIndex(4);
        setDemoResult(res);
        setBatchDispatch(res);
        await loadActiveBatch(false);
      } else {
        const res = await runCitizenDemoVerification(selectedFile);
        setAiStageIndex(4);
        setDemoResult(res);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'AI verification demo failed.');
    } finally {
      window.clearInterval(stageTimer);
      setRunningAi(false);
    }
  };

  const filteredResults = useMemo<BulkProjectAssessmentDto[]>(() => {
    const list = demoResult?.verification?.results || [];
    if (!searchTerm.trim()) return list;
    const q = searchTerm.toLowerCase();
    return list.filter(
      (item) =>
        item.workCode.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        (item.district || '').toLowerCase().includes(q) ||
        (item.workCategory || '').toLowerCase().includes(q) ||
        (item.assignedInspector || '').toLowerCase().includes(q),
    );
  }, [demoResult, searchTerm]);

  const v = demoResult?.verification;

  return (
    <section id="citizen-ai-lab" className="bg-white border border-[#DCE3EC] rounded-lg shadow-sm overflow-hidden">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#17365D] via-[#0F4C81] to-[#0755B8] text-white px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center space-x-2">
            <FlaskConical className="h-5 w-5 text-[#FBBF24]" />
            <h3 className="text-base font-bold tracking-tight">NIRIKSHAN AI Verification Lab</h3>
            <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-[#E99A32] text-white">
              AI-FIRST PROTOTYPE DEMO
            </span>
          </div>
          <p className="text-xs text-slate-200 max-w-3xl">
            Upload any CSV or XLSX dataset. NIRIKSHAN AI automatically recognizes columns, classifies categories, detects duplicates &amp; anomalies, prioritizes cases, and assigns Field Inspectors with zero manual mapping.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={getSampleDatasetUrl()}
            download="nirikshan_sample_public_works.csv"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/20 border border-white/25 text-xs font-semibold text-white transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Sample Dataset Download</span>
          </a>
          <button
            type="button"
            onClick={handleUseBuiltInSample}
            disabled={loadingPreview || runningAi}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded bg-[#E99A32] hover:bg-[#D98822] text-xs font-bold text-white transition disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Load Sample &amp; Preview</span>
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Automatic 7-Day Jan Aavashyakta Temporary Batch Bar */}
        {activeBatch && (
          <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start space-x-2.5 text-xs text-[#1E3A8A]">
              <CalendarClock className="h-4 w-4 shrink-0 mt-0.5 text-[#0755B8]" />
              <div>
                <div className="font-bold">
                  Active 7-Day Jan Aavashyakta Temporary File: {activeBatch.fileName || 'BATCH-001.csv'}{' '}
                  <span className="ml-1 px-2 py-0.5 rounded bg-[#0755B8] text-white text-[10px]">
                    {activeBatch.recordCount} complaint(s) • {activeBatch.daysRemaining ?? 7}d left in 7-day window
                  </span>
                </div>
                <div className="text-[11px] text-[#334155] mt-0.5">
                  Every citizen complaint submitted in Jan Aavashyakta is automatically stored in this 7-day temporary file, auto-loaded into Choose File, verified by AI (Delay, Duplicate, Cost Anomaly), and divided among Water, Road, Health &amp; category Field Inspectors.
                </div>
              </div>
            </div>
            {activeBatch.recordCount > 0 && (
              <button
                type="button"
                disabled={runningAi}
                onClick={async () => {
                  if (activeBatch.sanitizedCsv && activeBatch.fileName) {
                    const f = new File([activeBatch.sanitizedCsv], activeBatch.fileName, { type: 'text/csv' });
                    setSelectedFile(f);
                  }
                  setRunningAi(true);
                  setError(null);
                  setAiStageIndex(2);
                  try {
                    const res = await verifyActiveSevenDayBatch();
                    setAiStageIndex(4);
                    setDemoResult(res);
                    setBatchDispatch(res);
                    await loadActiveBatch(false);
                  } catch (err: unknown) {
                    setError(err instanceof Error ? err.message : '7-day batch verification failed.');
                  } finally {
                    setRunningAi(false);
                  }
                }}
                className="shrink-0 px-3.5 py-2 bg-[#0755B8] hover:bg-[#064596] text-white rounded text-xs font-bold transition disabled:opacity-50"
              >
                Auto-Verify 7-Day Batch &amp; Route to Inspectors
              </button>
            )}
          </div>
        )}

        {batchDispatch && (
          <div className="bg-emerald-50 border border-emerald-200 rounded p-3.5 text-xs text-emerald-900 space-y-1">
            <div className="font-bold flex items-center space-x-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              <span>
                7-Day Batch {batchDispatch.batchCode} Verified &amp; Dispatched ({batchDispatch.routedCount} complaint(s)) → Next Batch {batchDispatch.nextBatchCode} Now Collecting
              </span>
            </div>
            {batchDispatch.departmentBreakdown && (
              <div className="text-[11px] text-emerald-800">
                <strong>Category-Wise Inspector Division:</strong>{' '}
                {Object.entries(batchDispatch.departmentBreakdown)
                  .map(([dept, cnt]) => `${dept} Inspector (${cnt})`)
                  .join(' • ')}
              </div>
            )}
          </div>
        )}

        {/* Sandbox Notice */}
        <div className="flex items-start space-x-2.5 p-3 rounded bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <strong>Prototype Sandbox Mode:</strong> Demonstrates zero-mapping AI column recognition, duplicate detection, anomaly screening, and automatic Field Inspector assignment without modifying official government records.
          </div>
        </div>

        {/* Upload Bar */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center bg-[#F8FAFC] border border-[#E2E8F0] rounded p-4">
          <div className="md:col-span-6 space-y-1.5">
            <label className="block text-xs font-bold text-[#17365D]">
              Upload Public-Works Dataset (.csv or .xlsx)
            </label>
            <div className="flex items-center space-x-3">
              <label className="cursor-pointer inline-flex items-center space-x-2 px-3.5 py-2 bg-[#0755B8] hover:bg-[#064596] text-white rounded text-xs font-semibold transition">
                <Upload className="h-3.5 w-3.5" />
                <span>Choose File</span>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                />
              </label>
              {selectedFile ? (
                <div className="text-xs text-[#1E293B]">
                  <span className="font-semibold">{selectedFile.name}</span>{' '}
                  <span className="text-[#64748B]">({formatFileSize(selectedFile.size)})</span>
                </div>
              ) : (
                <span className="text-xs text-[#64748B]">No file chosen</span>
              )}
            </div>
          </div>

          <div className="md:col-span-3">
            {uploadPct > 0 && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#475569]">
                  <span>Upload &amp; AI Schema Scan</span>
                  <span>{uploadPct}%</span>
                </div>
                <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div className="h-full bg-[#0755B8] transition-all" style={{ width: `${uploadPct}%` }} />
                </div>
              </div>
            )}
          </div>

          <div className="md:col-span-3 flex md:justify-end">
            <button
              type="button"
              disabled={!preview || preview.validRecords === 0 || runningAi}
              onClick={handleRunVerification}
              className="w-full md:w-auto inline-flex items-center justify-center space-x-2 px-4 py-2.5 bg-[#15803D] hover:bg-[#166534] text-white rounded text-xs font-bold shadow-sm transition disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{runningAi ? 'Running AI Pipeline...' : 'Start AI Verification'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Meaningful Multi-Stage Processing Progress */}
        {runningAi && (
          <div className="p-4 rounded bg-blue-50 border border-blue-200 space-y-2.5">
            <div className="flex items-center space-x-2 text-xs font-bold text-[#0755B8]">
              <div className="h-4 w-4 border-2 border-[#0755B8] border-t-transparent rounded-full animate-spin" />
              <span>AI Verification Pipeline Running...</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {AI_STAGES.map((stage, idx) => {
                const step = idx + 1;
                const active = aiStageIndex === step;
                const done = aiStageIndex > step;
                return (
                  <div
                    key={stage}
                    className={`px-3 py-2 rounded border text-[11px] font-medium ${
                      done
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : active
                        ? 'bg-white border-[#0755B8] text-[#0755B8] font-bold'
                        : 'bg-white/60 border-slate-200 text-slate-500'
                    }`}
                  >
                    {step}. {stage}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Auto-Detected Schema & Validation Summary (Zero Manual Mapping) */}
        {preview && (
          <div className="space-y-4">
            <div className="flex items-center space-x-2 text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded px-3 py-2">
              <Sparkles className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>
                <strong>AI Auto-Recognition Complete:</strong> Automatically mapped{' '}
                <strong>{Object.values(preview.suggestedMapping || {}).filter(Boolean).length}</strong> of{' '}
                <strong>{preview.detectedHeaders.length}</strong> columns without manual dropdowns.
              </span>
            </div>

            {preview.detectedHeaders.length > 0 && (
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded p-3 space-y-2">
                <div className="text-[11px] font-bold text-[#17365D] uppercase tracking-wider">
                  Detected Columns &amp; Automatic Schema Mapping
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {preview.detectedHeaders.map((header) => {
                    const mappedField = preview.suggestedMapping?.[header];
                    return (
                      <span
                        key={header}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] ${
                          mappedField
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        <span className="font-mono font-semibold">{header}</span>
                        <span>→</span>
                        <span className="font-semibold">{mappedField || 'Unmapped (Optional)'}</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Total Records', val: preview.totalRecords, cls: 'text-[#17365D]' },
                { label: 'Valid Records', val: preview.validRecords, cls: 'text-[#15803D]' },
                { label: 'Invalid Records', val: preview.invalidRecords, cls: 'text-red-600' },
                { label: 'Duplicate IDs', val: preview.duplicateIdsCount, cls: 'text-amber-700' },
              ].map((stat) => (
                <div key={stat.label} className="bg-[#F8FAFC] border border-[#E2E8F0] rounded p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold">{stat.label}</div>
                  <div className={`text-lg font-bold mt-0.5 ${stat.cls}`}>{stat.val}</div>
                </div>
              ))}
            </div>

            {preview.errors.length > 0 && (
              <div className="border border-amber-200 bg-amber-50/70 rounded p-3 space-y-1.5">
                <div className="text-xs font-bold text-amber-900">
                  Data Quality &amp; Validation Warnings ({preview.errors.length})
                </div>
                <ul className="max-h-24 overflow-y-auto text-[11px] text-amber-900 space-y-1 list-disc list-inside">
                  {preview.errors.slice(0, 20).map((err, idx) => (
                    <li key={idx}>
                      Row {err.rowNumber} [{err.field}]: {err.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Final AI Verification & Auto-Assignment Dashboard */}
        {v && (
          <div className="space-y-4 pt-2 border-t border-[#E2E8F0]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <CheckCircle2 className="h-4 w-4 text-[#15803D]" />
                <h4 className="text-sm font-bold text-[#17365D]">
                  AI Verification &amp; Inspector Assignment Results ({v.totalProcessed} records processed)
                </h4>
              </div>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search work code, category, district, inspector..."
                className="text-xs border border-[#CBD5E1] rounded px-3 py-1.5 bg-white text-[#1E293B] sm:w-72"
              />
            </div>

            {/* Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {[
                { label: 'No Anomaly', val: v.noAnomalyCount, cls: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
                { label: 'Cost Anomaly', val: v.potentialAnomalyCount, cls: 'bg-amber-50 border-amber-200 text-amber-800' },
                { label: 'Duplicate Group', val: v.duplicateSuspectedCount, cls: 'bg-purple-50 border-purple-200 text-purple-800' },
                { label: 'Delay Risk', val: v.delayRiskCount, cls: 'bg-orange-50 border-orange-200 text-orange-800' },
                { label: 'Spend Mismatch', val: v.progressMismatchCount, cls: 'bg-rose-50 border-rose-200 text-rose-800' },
                { label: 'Visual Mismatch', val: v.visualMismatchCount, cls: 'bg-red-50 border-red-200 text-red-800' },
                { label: 'Insufficient Data', val: v.insufficientDataCount, cls: 'bg-slate-100 border-slate-200 text-slate-700' },
                { label: 'Human Review', val: v.humanReviewCount, cls: 'bg-blue-50 border-blue-200 text-blue-800' },
              ].map((card) => (
                <div key={card.label} className={`border rounded p-2.5 ${card.cls}`}>
                  <div className="text-[10px] font-semibold uppercase tracking-wide">{card.label}</div>
                  <div className="text-lg font-bold mt-0.5">{card.val}</div>
                </div>
              ))}
            </div>

            {/* Results Table */}
            <div className="border border-[#E2E8F0] rounded overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3">Work Code</th>
                    <th className="py-2.5 px-3">Project / Category</th>
                    <th className="py-2.5 px-3">Priority</th>
                    <th className="py-2.5 px-3">AI Anomaly / Duplicate</th>
                    <th className="py-2.5 px-3">Auto-Assigned Field Inspector</th>
                    <th className="py-2.5 px-3">Findings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredResults.map((r) => {
                    const isOpen = expandedCode === r.workCode;
                    return (
                      <React.Fragment key={r.workCode}>
                        <tr className="hover:bg-[#F8FAFC]">
                          <td className="py-2.5 px-3 font-mono font-semibold text-[#17365D]">{r.workCode}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[#1E293B]">{r.title}</div>
                            <div className="text-[11px] text-[#64748B]">
                              {r.workCategory} • {r.district || '-'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${
                                PRIORITY_BADGE[r.priority || 'NORMAL'] || PRIORITY_BADGE.NORMAL
                              }`}
                            >
                              {r.priority || 'NORMAL'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${
                                STATUS_BADGE[r.verificationStatus] || 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {r.verificationStatus}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center space-x-1 font-semibold text-[#0755B8]">
                              <UserCheck className="h-3.5 w-3.5 shrink-0" />
                              <span>{r.assignedInspector || 'Pending Routing'}</span>
                            </div>
                            <div className="text-[10px] text-[#64748B]">
                              Dept: {r.assignedDepartment || 'GENERAL'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => setExpandedCode(isOpen ? null : r.workCode)}
                              className="inline-flex items-center space-x-1 text-[11px] font-semibold text-[#0755B8] hover:underline"
                            >
                              <span>{r.findings.length} finding(s)</span>
                              {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-[#F8FAFC]">
                            <td colSpan={6} className="p-3 space-y-2">
                              {r.assignmentReason && (
                                <div className="text-[11px] text-[#0755B8] bg-blue-50 border border-blue-200 rounded px-2.5 py-1.5">
                                  <strong>Routing Audit:</strong> {r.assignmentReason}
                                </div>
                              )}
                              {r.findings.length === 0 ? (
                                <div className="text-[11px] text-[#475569]">
                                  No anomalies detected across available engine inputs.
                                </div>
                              ) : (
                                r.findings.map((f, idx) => (
                                  <div key={idx} className="bg-white border border-[#E2E8F0] rounded p-2.5 text-[11px] space-y-1">
                                    <div className="flex items-center justify-between font-bold text-[#17365D]">
                                      <span>{f.engineName} — {f.findingCategory}</span>
                                      {f.confidence !== null && (
                                        <span className="text-[#475569]">Confidence: {(f.confidence * 100).toFixed(0)}%</span>
                                      )}
                                    </div>
                                    <p className="text-[#334155]">{f.explanation}</p>
                                    <div className="text-[10px] text-[#0755B8] font-medium">
                                      Recommended Action: {f.recommendedAction}
                                    </div>
                                  </div>
                                ))
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
