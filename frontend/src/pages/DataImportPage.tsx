import React, { useEffect, useState } from 'react';
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import {
  previewDatasetImport,
  commitDatasetImport,
  commitLocationImport,
  listImportBatches,
  rollbackImportBatch,
  rollbackLocationBatch,
  ImportPreviewResponse,
  ImportCommitResponse,
  LocationImportResult,
  ImportBatchSummaryDto,
  TARGET_NIRIKSHAN_FIELDS,
} from '../api/imports';
import { useActiveUser } from '../hooks/useActiveUser';
import { PageHeader } from '../components/ui/DesignSystem';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const DataImportPage: React.FC = () => {
  const user = useActiveUser();
  const canRollback = user.role === 'NIRIKSHAN_ADMIN' || user.role === 'RISK_ANALYST';

  const [importMode, setImportMode] = useState<'PROJECT_TABULAR' | 'ADMIN_LOCATIONS'>('PROJECT_TABULAR');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourceSystem, setSourceSystem] = useState('EXTERNAL_DATASET_UPLOAD');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [commitResult, setCommitResult] = useState<ImportCommitResponse | null>(null);
  const [locationResult, setLocationResult] = useState<LocationImportResult | null>(null);
  const [batches, setBatches] = useState<ImportBatchSummaryDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBatches = async () => {
    try {
      const list = await listImportBatches();
      setBatches(list);
    } catch {
      setBatches([]);
    }
  };

  useEffect(() => {
    loadBatches();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setPreview(null);
    setCommitResult(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      setError('Unsupported file format. Please upload a .csv or .xlsx file.');
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setError('Uploaded file is empty.');
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('File exceeds 15 MB upload limit.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    setMapping({});
  };

  const handlePreview = async (customMapping?: Record<string, string>) => {
    if (!selectedFile) return;
    setLoading(true);
    setError(null);
    setCommitResult(null);
    try {
      const res = await previewDatasetImport(selectedFile, customMapping ?? mapping);
      setPreview(res);
      setMapping(res.appliedMapping || {});
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to parse or preview uploaded dataset.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!selectedFile) return;
    if (importMode === 'PROJECT_TABULAR' && !preview) return;
    setLoading(true);
    setError(null);
    setCommitResult(null);
    setLocationResult(null);
    try {
      if (importMode === 'ADMIN_LOCATIONS') {
        const res = await commitLocationImport(selectedFile, sourceSystem, mapping);
        setLocationResult(res);
      } else {
        const res = await commitDatasetImport(selectedFile, sourceSystem, mapping);
        setCommitResult(res);
      }
      loadBatches();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Import commit failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRollback = async (batch: ImportBatchSummaryDto) => {
    setLoading(true);
    setError(null);
    try {
      if (batch.batchReference?.startsWith('LOC-')) {
        await rollbackLocationBatch(batch.batchId);
      } else {
        await rollbackImportBatch(batch.batchId);
      }
      loadBatches();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Rollback failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Schema-Validated Ingestion"
        title="Reusable Excel / CSV Dataset Import Wizard"
        description="Flexible column mapping, schema & duplicate validation, SHA-256 checksum protection, and batch rollback"
        actions={
          <button
            onClick={loadBatches}
            className="flex items-center gap-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white px-4 py-2 rounded-xl border border-white/20 backdrop-blur-md transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh History</span>
          </button>
        }
      />

      {error && (
        <div className="bg-[#FEE2E2] border border-[#FCA5A5] rounded-xl p-3.5 text-xs text-[#991B1B] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Step 1: Upload & Source Provenance */}
      <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-5 shadow-sm space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#0B1729] text-sm">1. Select Dataset (.csv or .xlsx) &amp; Provenance</div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setImportMode('PROJECT_TABULAR');
                setLocationResult(null);
              }}
              className={`px-3 py-1 rounded-lg font-semibold border ${
                importMode === 'PROJECT_TABULAR'
                  ? 'bg-[#0F8B83] text-white border-[#0F8B83]'
                  : 'bg-[#F3F6FA] text-[#0B1729] border-[#D8E2EC]'
              }`}
            >
              Projects Dataset
            </button>
            <button
              type="button"
              onClick={() => {
                setImportMode('ADMIN_LOCATIONS');
                setCommitResult(null);
              }}
              className={`px-3 py-1 rounded-lg font-semibold border ${
                importMode === 'ADMIN_LOCATIONS'
                  ? 'bg-[#0F8B83] text-white border-[#0F8B83]'
                  : 'bg-[#F3F6FA] text-[#0B1729] border-[#D8E2EC]'
              }`}
            >
              Administrative Locations (Village / Block / Tehsil / District / State)
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold text-[#486581] mb-1">Dataset File</label>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={handleFileChange}
              className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-lg px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#486581] mb-1">Source System / Provenance Label</label>
            <input
              type="text"
              value={sourceSystem}
              onChange={(e) => setSourceSystem(e.target.value)}
              className="w-full bg-[#F3F6FA] border border-[#D8E2EC] rounded-lg px-3 py-2 text-xs"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {importMode === 'PROJECT_TABULAR' ? (
            <button
              type="button"
              disabled={!selectedFile || loading}
              onClick={() => handlePreview()}
              className="px-4 py-2 rounded-lg bg-[#0F8B83] hover:bg-[#0B6E68] text-white font-bold disabled:opacity-50 inline-flex items-center gap-2"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{loading ? 'Analyzing File...' : 'Parse & Preview Mapping'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!selectedFile || loading}
              onClick={handleCommit}
              className="px-4 py-2 rounded-lg bg-[#0F8B83] hover:bg-[#0B6E68] text-white font-bold disabled:opacity-50 inline-flex items-center gap-2"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{loading ? 'Importing Locations...' : 'Import Administrative Locations'}</span>
            </button>
          )}
        </div>
      </div>

      {locationResult && (
        <div className="bg-[#E6FAF7] border border-[#99E6DC] rounded-xl p-4 text-xs text-[#0B6E68] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#0F8B83] shrink-0" />
          <span>
            <strong>Location Batch {locationResult.batchReference} ({locationResult.status}):</strong> Imported{' '}
            {locationResult.importedCount} location(s), skipped {locationResult.skippedDuplicates} duplicate(s),{' '}
            {locationResult.errorCount} row error(s).
          </span>
        </div>
      )}

      {/* Step 2: Flexible Column Mapping & Validation Report */}
      {preview && (
        <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-5 shadow-sm space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E2EC] pb-3">
            <div className="font-bold text-[#0B1729] text-sm">
              2. Column Mapping &amp; Validation Preview ({preview.fileFormat})
            </div>
            <div className="font-mono text-[10px] text-[#486581]">
              SHA-256: {preview.fileChecksum.slice(0, 16)}...
            </div>
          </div>

          {preview.duplicateFileDetected && (
            <div className="bg-[#FEE2E2] border border-[#FCA5A5] rounded-lg p-3 text-[#991B1B]">
              <strong>Repeat Import Blocked:</strong> This exact file checksum was already imported in active batch{' '}
              <code className="font-mono">{preview.existingBatchId}</code>. Roll back the previous batch before re-importing.
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-lg p-3">
              <div className="text-[10px] text-[#486581] uppercase">Total Rows</div>
              <div className="text-lg font-extrabold text-[#0B1729]">{preview.totalRows}</div>
            </div>
            <div className="bg-[#E6FAF7] border border-[#99E6DC] rounded-lg p-3">
              <div className="text-[10px] text-[#0B6E68] uppercase">Valid Rows</div>
              <div className="text-lg font-extrabold text-[#0B6E68]">{preview.validRows}</div>
            </div>
            <div className="bg-[#FEE2E2] border border-[#FCA5A5] rounded-lg p-3">
              <div className="text-[10px] text-[#991B1B] uppercase">Validation Errors</div>
              <div className="text-lg font-extrabold text-[#991B1B]">{preview.errorRows}</div>
            </div>
            <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-lg p-3">
              <div className="text-[10px] text-[#92400E] uppercase">Duplicates Skipped</div>
              <div className="text-lg font-extrabold text-[#92400E]">{preview.duplicateRows}</div>
            </div>
          </div>

          {preview.missingEngineDependencies.length > 0 && (
            <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-lg p-3 text-[#92400E]">
              <strong>AI Engine Compatibility Notice (No Data Fabricated):</strong>{' '}
              {preview.missingEngineDependencies.join(' • ')}
            </div>
          )}

          <div className="space-y-2">
            <div className="font-semibold text-[#0B1729]">Map Uploaded Columns to NIRIKSHAN Fields</div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {preview.detectedHeaders.map((header) => (
                <div key={header} className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-lg p-2.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-[#0B1729] truncate" title={header}>
                    {header}
                  </span>
                  <select
                    value={mapping[header] || ''}
                    onChange={(e) => {
                      const next = { ...mapping, [header]: e.target.value };
                      if (!e.target.value) delete next[header];
                      setMapping(next);
                    }}
                    className="bg-white border border-[#D8E2EC] rounded px-2 py-1 text-[11px] max-w-[180px]"
                  >
                    {TARGET_NIRIKSHAN_FIELDS.map((f) => (
                      <option key={f.value || 'ignore'} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => handlePreview(mapping)}
              className="px-3 py-1.5 rounded-lg bg-[#F3F6FA] border border-[#D8E2EC] font-semibold text-[#0B1729]"
            >
              Re-Validate Mapping
            </button>
          </div>

          {preview.errors.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold text-[#991B1B]">Row-Level Validation Errors ({preview.errors.length})</div>
              <div className="max-h-48 overflow-y-auto border border-[#FCA5A5] rounded-lg divide-y divide-[#F2DFD9]">
                {preview.errors.map((err, idx) => (
                  <div key={idx} className="p-2 bg-[#FDF9F8] text-[11px] text-[#991B1B]">
                    <strong>Row {err.rowNumber}</strong> [{err.errorCode}]: {err.errorMessage}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              disabled={loading || preview.duplicateFileDetected || preview.validRows === 0}
              onClick={handleCommit}
              className="px-4 py-2 rounded-lg bg-[#0F8B83] hover:bg-[#0B6E68] text-white font-bold disabled:opacity-50 inline-flex items-center gap-2"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Confirm &amp; Import {preview.validRows} Valid Record(s)</span>
            </button>
          </div>
        </div>
      )}

      {commitResult && (
        <div className="bg-[#E6FAF7] border border-[#99E6DC] rounded-xl p-4 text-xs text-[#0B6E68] flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>Import Batch {commitResult.batchReference} ({commitResult.status}):</strong> Imported{' '}
            {commitResult.importedCount} record(s), skipped {commitResult.skippedDuplicates} duplicate(s),{' '}
            {commitResult.errorCount} row error(s).
          </div>
        </div>
      )}

      {/* Step 3: Import Batches & Rollback */}
      <div className="bg-[#FFFFFF] border border-[#D8E2EC] rounded-xl p-5 shadow-sm space-y-3 text-xs">
        <div className="font-bold text-[#0B1729] text-sm">Import Batch Provenance &amp; Rollback History</div>
        {batches.length === 0 ? (
          <div className="text-[#486581]">No import batches recorded yet.</div>
        ) : (
          <div className="space-y-2">
            {batches.map((b) => (
              <div key={b.batchId} className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono font-bold text-[#0F8B83]">
                    {b.batchReference} • {b.status} ({b.fileFormat || 'TABULAR'})
                  </div>
                  <div className="text-[11px] text-[#486581]">
                    Source: {b.sourceSystem} • Records: {b.recordsCount} • By: {b.importedBy}
                  </div>
                </div>
                {canRollback && b.status !== 'ROLLED_BACK' && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleRollback(b)}
                    className="px-3 py-1.5 rounded-lg bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] font-semibold inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Rollback Batch</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
