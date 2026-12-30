import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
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
  const [showManualMapping, setShowManualMapping] = useState(false);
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

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
    if (importMode === 'PROJECT_TABULAR') {
      setLoading(true);
      setError(null);
      setCommitResult(null);
      try {
        const res = await previewDatasetImport(file, {});
        setPreview(res);
        setMapping(res.appliedMapping || {});
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
            err?.message ||
            'Failed to auto-recognize uploaded dataset.'
        );
      } finally {
        setLoading(false);
      }
    }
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

  const handleAutoVerifyAndPublish = async () => {
    if (!selectedFile || importMode !== 'PROJECT_TABULAR') return;
    setLoading(true);
    setError(null);
    setCommitResult(null);
    try {
      let currentPreview = preview;
      let currentMapping = mapping;
      if (!currentPreview) {
        currentPreview = await previewDatasetImport(selectedFile, {});
        setPreview(currentPreview);
        currentMapping = currentPreview.appliedMapping || {};
        setMapping(currentMapping);
      }
      if (currentPreview.errorRows > 0) {
        setError(`Found ${currentPreview.errorRows} validation error(s). Please review the preview below before publishing.`);
        return;
      }
      const res = await commitDatasetImport(selectedFile, sourceSystem, currentMapping);
      setCommitResult(res);
      loadBatches();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Automated AI verification & Citizen Portal upload failed.');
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
      <div className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <FileSpreadsheet className="h-6 w-6 text-[#315B48]" />
          <div>
            <h2 className="text-base font-bold text-[#343A35]">Reusable Excel / CSV Dataset Import Wizard</h2>
            <p className="text-[11px] text-[#5B635D]">
              Flexible column mapping, schema &amp; duplicate validation, SHA-256 checksum protection, and batch rollback
            </p>
          </div>
        </div>
        <button
          onClick={loadBatches}
          className="flex items-center gap-1.5 text-xs bg-[#FAF8F5] hover:bg-[#F2EFE9] px-3 py-1.5 rounded-lg border border-[#E5E1D7]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh History</span>
        </button>
      </div>

      {error && (
        <div className="bg-[#F9ECE8] border border-[#E2C5BD] rounded-xl p-3.5 text-xs text-[#874532] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Step 1: Upload & Source Provenance */}
      <div className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-xl p-5 shadow-sm space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-[#343A35] text-sm">1. Select Dataset (.csv or .xlsx) &amp; Provenance</div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setImportMode('PROJECT_TABULAR');
                setLocationResult(null);
              }}
              className={`px-3 py-1 rounded-lg font-semibold border ${
                importMode === 'PROJECT_TABULAR'
                  ? 'bg-[#315B48] text-white border-[#315B48]'
                  : 'bg-[#FAF8F5] text-[#343A35] border-[#E5E1D7]'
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
                  ? 'bg-[#315B48] text-white border-[#315B48]'
                  : 'bg-[#FAF8F5] text-[#343A35] border-[#E5E1D7]'
              }`}
            >
              Administrative Locations (Village / Block / Tehsil / District / State)
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold text-[#5B635D] mb-1">Dataset File</label>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={handleFileChange}
              className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#5B635D] mb-1">Source System / Provenance Label</label>
            <input
              type="text"
              value={sourceSystem}
              onChange={(e) => setSourceSystem(e.target.value)}
              className="w-full bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg px-3 py-2 text-xs"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {importMode === 'PROJECT_TABULAR' ? (
            <>
              <button
                type="button"
                disabled={!selectedFile || loading}
                onClick={handleAutoVerifyAndPublish}
                className="px-4 py-2 rounded-lg bg-[#0F6E6A] hover:bg-[#0B5754] text-white font-bold disabled:opacity-50 inline-flex items-center gap-2"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{loading ? 'Verifying & Publishing...' : 'AI Auto-Verify & Publish to Citizen Portal'}</span>
              </button>
              <button
                type="button"
                disabled={!selectedFile || loading}
                onClick={() => handlePreview()}
                className="px-4 py-2 rounded-lg border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-[#102A43] font-semibold disabled:opacity-50 inline-flex items-center gap-2"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Re-Scan Mapping</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!selectedFile || loading}
              onClick={handleCommit}
              className="px-4 py-2 rounded-lg bg-[#315B48] hover:bg-[#264839] text-white font-bold disabled:opacity-50 inline-flex items-center gap-2"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{loading ? 'Importing Locations...' : 'Import Administrative Locations'}</span>
            </button>
          )}
        </div>
      </div>

      {locationResult && (
        <div className="bg-[#E8EFEA] border border-[#BCD2C4] rounded-xl p-4 text-xs text-[#264839] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#315B48] shrink-0" />
          <span>
            <strong>Location Batch {locationResult.batchReference} ({locationResult.status}):</strong> Imported{' '}
            {locationResult.importedCount} location(s), skipped {locationResult.skippedDuplicates} duplicate(s),{' '}
            {locationResult.errorCount} row error(s).
          </span>
        </div>
      )}

      {/* Step 2: Flexible Column Mapping & Validation Report */}
      {preview && (
        <div className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-xl p-5 shadow-sm space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E1D7] pb-3">
            <div className="font-bold text-[#343A35] text-sm">
              2. Column Mapping &amp; Validation Preview ({preview.fileFormat})
            </div>
            <div className="font-mono text-[10px] text-[#5B635D]">
              SHA-256: {preview.fileChecksum.slice(0, 16)}...
            </div>
          </div>

          {preview.duplicateFileDetected && (
            <div className="bg-[#F9ECE8] border border-[#E2C5BD] rounded-lg p-3 text-[#874532]">
              <strong>Repeat Import Blocked:</strong> This exact file checksum was already imported in active batch{' '}
              <code className="font-mono">{preview.existingBatchId}</code>. Roll back the previous batch before re-importing.
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg p-3">
              <div className="text-[10px] text-[#5B635D] uppercase">Total Rows</div>
              <div className="text-lg font-extrabold text-[#343A35]">{preview.totalRows}</div>
            </div>
            <div className="bg-[#E8EFEA] border border-[#BCD2C4] rounded-lg p-3">
              <div className="text-[10px] text-[#264839] uppercase">Valid Rows</div>
              <div className="text-lg font-extrabold text-[#264839]">{preview.validRows}</div>
            </div>
            <div className="bg-[#F9ECE8] border border-[#E2C5BD] rounded-lg p-3">
              <div className="text-[10px] text-[#874532] uppercase">Validation Errors</div>
              <div className="text-lg font-extrabold text-[#874532]">{preview.errorRows}</div>
            </div>
            <div className="bg-[#FAF4E8] border border-[#EAD7BC] rounded-lg p-3">
              <div className="text-[10px] text-[#8A5A1B] uppercase">Duplicates Skipped</div>
              <div className="text-lg font-extrabold text-[#8A5A1B]">{preview.duplicateRows}</div>
            </div>
          </div>

          {preview.missingEngineDependencies.length > 0 && (
            <div className="bg-[#FAF4E8] border border-[#EAD7BC] rounded-lg p-3 text-[#875B1E]">
              <strong>AI Engine Compatibility Notice (No Data Fabricated):</strong>{' '}
              {preview.missingEngineDependencies.join(' • ')}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-[#343A35]">
                AI Auto-Recognized Schema Mapping ({Object.keys(mapping).length} of {preview.detectedHeaders.length} columns mapped)
              </div>
              <button
                type="button"
                onClick={() => setShowManualMapping((v) => !v)}
                className="px-2.5 py-1 rounded border border-[#E5E1D7] bg-[#FAF8F5] text-[11px] font-semibold text-[#343A35] hover:bg-[#F1EEE7]"
              >
                {showManualMapping ? 'Hide Manual Editor' : 'Edit Mapping'}
              </button>
            </div>
            {!showManualMapping ? (
              <div className="flex flex-wrap gap-2">
                {preview.detectedHeaders.map((header) => (
                  <span
                    key={header}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-mono ${
                      mapping[header]
                        ? 'bg-[#EEF4F0] border-[#BCD2C4] text-[#264839]'
                        : 'bg-[#FAF8F5] border-[#E5E1D7] text-[#5B635D]'
                    }`}
                  >
                    {header} → {mapping[header] || 'ignored'}
                  </span>
                ))}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {preview.detectedHeaders.map((header) => (
                    <div key={header} className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg p-2.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#343A35] truncate" title={header}>
                        {header}
                      </span>
                      <select
                        value={mapping[header] || ''}
                        onChange={(e) => {
                          const next = { ...mapping, [header]: e.target.value };
                          if (!e.target.value) delete next[header];
                          setMapping(next);
                        }}
                        className="bg-white border border-[#E5E1D7] rounded px-2 py-1 text-[11px] max-w-[180px]"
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
                  className="px-3 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#E5E1D7] font-semibold text-[#343A35]"
                >
                  Re-Validate Mapping
                </button>
              </>
            )}
          </div>

          {preview.errors.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold text-[#874532]">Row-Level Validation Errors ({preview.errors.length})</div>
              <div className="max-h-48 overflow-y-auto border border-[#E2C5BD] rounded-lg divide-y divide-[#F2DFD9]">
                {preview.errors.map((err, idx) => (
                  <div key={idx} className="p-2 bg-[#FDF9F8] text-[11px] text-[#874532]">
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
              className="px-4 py-2 rounded-lg bg-[#315B48] hover:bg-[#264839] text-white font-bold disabled:opacity-50 inline-flex items-center gap-2"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Confirm &amp; Import {preview.validRows} Valid Record(s)</span>
            </button>
          </div>
        </div>
      )}

      {commitResult && (
        <div className="bg-[#E8EFEA] border border-[#BCD2C4] rounded-xl p-4 text-xs text-[#264839] flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>Import Batch {commitResult.batchReference} ({commitResult.status}):</strong> Imported{' '}
            {commitResult.importedCount} record(s), skipped {commitResult.skippedDuplicates} duplicate(s),{' '}
            {commitResult.errorCount} row error(s).
          </div>
        </div>
      )}

      {/* Step 3: Import Batches & Rollback */}
      <div className="bg-[#FFFFFF] border border-[#E5E1D7] rounded-xl p-5 shadow-sm space-y-3 text-xs">
        <div className="font-bold text-[#343A35] text-sm">Import Batch Provenance &amp; Rollback History</div>
        {batches.length === 0 ? (
          <div className="text-[#5B635D]">No import batches recorded yet.</div>
        ) : (
          <div className="space-y-2">
            {batches.map((b) => (
              <div key={b.batchId} className="bg-[#FAF8F5] border border-[#E5E1D7] rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono font-bold text-[#315B48]">
                    {b.batchReference} • {b.status} ({b.fileFormat || 'TABULAR'})
                  </div>
                  <div className="text-[11px] text-[#5B635D]">
                    Source: {b.sourceSystem} • Records: {b.recordsCount} • By: {b.importedBy}
                  </div>
                </div>
                {canRollback && b.status !== 'ROLLED_BACK' && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleRollback(b)}
                    className="px-3 py-1.5 rounded-lg bg-[#F9ECE8] text-[#874532] border border-[#E2C5BD] font-semibold inline-flex items-center gap-1.5"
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
