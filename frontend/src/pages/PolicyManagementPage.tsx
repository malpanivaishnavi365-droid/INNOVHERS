import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Upload,
  FileCheck2,
  RefreshCw,
  Plus,
  Eye,
} from 'lucide-react';
import {
  PolicyAuditEvent,
  PolicyCategoryRule,
  PolicyVersionDetail,
  PolicyVersionSummary,
  EffectivePolicyDecision,
  createPolicyDraft,
  evaluateEffectivePolicy,
  fetchActivePolicy,
  fetchPolicyAudit,
  fetchPolicyVersionDetail,
  fetchPolicyVersions,
  importPolicyCsvBundle,
  publishPolicyVersion,
  rollbackPolicyVersion,
  updatePolicyDraft,
  validatePolicyVersion,
} from '../api/policies';

export const PolicyManagementPage: React.FC = () => {
  const [activePolicy, setActivePolicy] = useState<PolicyVersionDetail | null>(null);
  const [versions, setVersions] = useState<PolicyVersionSummary[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<PolicyVersionDetail | null>(null);
  const [auditEvents, setAuditEvents] = useState<PolicyAuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // CSV Bundle import state
  const [importVersionId, setImportVersionId] = useState('');
  const [importNotes, setImportNotes] = useState('');
  const [activateOnImport, setActivateOnImport] = useState(false);
  const [deptFile, setDeptFile] = useState<File | null>(null);
  const [catFile, setCatFile] = useState<File | null>(null);
  const [localRulesFile, setLocalRulesFile] = useState<File | null>(null);
  const [fieldsFile, setFieldsFile] = useState<File | null>(null);

  // Draft quick editor state (for selected draft)
  const [editCatId, setEditCatId] = useState('C001');
  const [editSlaDays, setEditSlaDays] = useState(4);
  const [editDeptId, setEditDeptId] = useState('D001');
  const [editRequiredFields, setEditRequiredFields] = useState('');
  const [editEvidenceMode, setEditEvidenceMode] = useState('standard');

  // Policy evaluation simulator
  const [simCategoryId, setSimCategoryId] = useState('C001');
  const [simTaluka, setSimTaluka] = useState('Nanded');
  const [simSubmittedOn, setSimSubmittedOn] = useState('2026-12-29');
  const [simAnswersJson, setSimAnswersJson] = useState('{}');
  const [simResult, setSimResult] = useState<EffectivePolicyDecision | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [active, vers, audit] = await Promise.all([
        fetchActivePolicy(),
        fetchPolicyVersions(),
        fetchPolicyAudit(),
      ]);
      setActivePolicy(active);
      setVersions(vers);
      setAuditEvents(audit);
      if (!selectedDetail) {
        setSelectedDetail(active);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Unable to load policy configuration. Administrator role required.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleInspect = async (versionId: string) => {
    setError(null);
    try {
      const detail = await fetchPolicyVersionDetail(versionId);
      setSelectedDetail(detail);
      const firstCat = detail.snapshot.categories[0];
      if (firstCat) {
        setEditCatId(firstCat.categoryId);
        setEditSlaDays(firstCat.slaDays);
        setEditDeptId(firstCat.responsibleDepartmentId);
        setEditRequiredFields(firstCat.requiredFields || '');
        setEditEvidenceMode(firstCat.evidenceMode || 'standard');
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to inspect policy version.');
    }
  };

  const handleCloneActiveDraft = async () => {
    if (!activePolicy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const draft = await createPolicyDraft({
        ...activePolicy.snapshot,
        requestedVersionId: '',
        sourceOrigin: 'ADMIN_UI',
        notes: `Draft cloned from ${activePolicy.summary.versionId}`,
      });
      setSelectedDetail(draft);
      setNotice(`Created draft ${draft.summary.versionId} from ${activePolicy.summary.versionId}.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to create draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDraftCategoryEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updatedCategories: PolicyCategoryRule[] = selectedDetail.snapshot.categories.map((c) =>
        c.categoryId === editCatId
          ? {
              ...c,
              slaDays: Number(editSlaDays),
              responsibleDepartmentId: editDeptId,
              requiredFields: editRequiredFields,
              evidenceMode: editEvidenceMode === 'standard' ? null : editEvidenceMode,
            }
          : c
      );
      const updated = await updatePolicyDraft(selectedDetail.summary.versionId, {
        ...selectedDetail.snapshot,
        categories: updatedCategories,
      });
      setSelectedDetail(updated);
      setNotice(`Updated draft ${updated.summary.versionId} (${editCatId}).`);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to update draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async (versionId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await validatePolicyVersion(versionId);
      setNotice(
        res.valid
          ? `Policy ${versionId} validated (${res.categoriesCount} categories, ${res.localRulesCount} local rules).`
          : `Validation failed for ${versionId}: ${res.errors[0]?.cause || 'See details'}`
      );
      await handleInspect(versionId);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Validation request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async (versionId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const published = await publishPolicyVersion(versionId);
      setActivePolicy(published);
      setSelectedDetail(published);
      setNotice(`Published ${versionId}. Active policy cache and open grievances updated.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Publish failed; previous active policy remains unchanged.');
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (versionId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const rolled = await rollbackPolicyVersion(versionId);
      setActivePolicy(rolled);
      setSelectedDetail(rolled);
      setNotice(`Rolled back active policy to ${versionId}.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Rollback failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptFile || !catFile) {
      setError('Both department_directory.csv and grievance_category_master.csv are required.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      if (importVersionId.trim()) fd.append('versionId', importVersionId.trim());
      if (importNotes.trim()) fd.append('notes', importNotes.trim());
      fd.append('activate', String(activateOnImport));
      fd.append('departmentsFile', deptFile);
      fd.append('categoriesFile', catFile);
      if (localRulesFile) fd.append('localRulesFile', localRulesFile);
      if (fieldsFile) fd.append('fieldsFile', fieldsFile);

      const res = await importPolicyCsvBundle(fd);
      if (res.duplicateSkipped) {
        setNotice(`Identical policy bundle already exists as ${res.versionId} (${res.existingStatus}).`);
      } else if (res.activated) {
        setNotice(`Imported and activated policy ${res.versionId}.`);
      } else {
        setNotice(`Imported policy ${res.versionId} as ${res.status}.`);
      }
      if (res.detail) setSelectedDetail(res.detail);
      await loadAll();
    } catch (err: any) {
      const data = err?.response?.data;
      if (data?.validationReport?.errors?.length) {
        const formatted = data.validationReport.errors
          .slice(0, 5)
          .map((item: any) => `${item.file} row ${item.rowNumber} (${item.recordKey}): ${item.cause}`)
          .join(' | ');
        const extra = data.validationReport.errors.length > 5
          ? ` (+${data.validationReport.errors.length - 5} more)`
          : '';
        setError(
          `Import rejected — ${formatted}${extra}. Active policy ${data.activeVersionPreserved || ''} remains unchanged.`
        );
        if (data.detail) setSelectedDetail(data.detail);
        await loadAll();
      } else {
        setError(data?.message || 'CSV bundle import failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await evaluateEffectivePolicy({
        categoryId: simCategoryId,
        taluka: simTaluka,
        submittedOn: simSubmittedOn,
        answersJson: simAnswersJson,
      });
      setSimResult(res);
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Evaluation failed.');
    }
  };

  const isSelectedDraft =
    selectedDetail &&
    ['DRAFT', 'VALIDATED', 'VALIDATION_FAILED'].includes(selectedDetail.summary.status);

  return (
    <div className="space-y-8 text-[#102A43]">
      <div className="border-b border-[#D9E2E3] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#102A43]">Live policy &amp; schema management</h1>
          <p className="text-base text-[#334E68] mt-1">
            Manage versioned department routing, SLA deadlines, required intake fields, evidence modes, and safe rollbacks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || !activePolicy}
            onClick={handleCloneActiveDraft}
            className="px-3.5 py-2 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-sm font-medium text-[#102A43] inline-flex items-center gap-1.5"
          >
            <Plus className="h-4 w-4" />
            <span>New draft from active</span>
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="px-4 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-[#FEE2E2] border border-[#B91C1C]/30 text-[#B91C1C] rounded-[6px] p-3.5 text-sm flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="bg-[#E6F4F3] border border-[#159D98]/40 text-[#0F6E6A] rounded-[6px] p-3.5 text-sm flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Active Policy Summary */}
      {activePolicy && (
        <section className="bg-white border border-[#D9E2E3] rounded-[10px] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D9E2E3] pb-4">
            <div>
              <div className="text-sm text-[#486581]">Currently active published policy</div>
              <div className="text-xl font-semibold text-[#102A43] mt-0.5">
                {activePolicy.summary.versionId} (Version #{activePolicy.summary.versionNumber})
              </div>
            </div>
            <div className="text-sm text-[#334E68]">
              Published by <span className="font-medium text-[#102A43]">{activePolicy.summary.publishedBy || 'SYSTEM'}</span>
              {activePolicy.summary.publishedAt && (
                <span> on {new Date(activePolicy.summary.publishedAt).toLocaleString()}</span>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
            <div>
              <div className="text-xs text-[#486581]">Departments</div>
              <div className="text-2xl font-semibold text-[#102A43]">{activePolicy.summary.departmentsCount}</div>
            </div>
            <div>
              <div className="text-xs text-[#486581]">Categories</div>
              <div className="text-2xl font-semibold text-[#102A43]">{activePolicy.summary.categoriesCount}</div>
            </div>
            <div>
              <div className="text-xs text-[#486581]">Taluka local rules</div>
              <div className="text-2xl font-semibold text-[#102A43]">{activePolicy.summary.localRulesCount}</div>
            </div>
            <div>
              <div className="text-xs text-[#486581]">Dynamic fields</div>
              <div className="text-2xl font-semibold text-[#102A43]">{activePolicy.summary.fieldsCount}</div>
            </div>
          </div>
        </section>
      )}

      {/* Version History Table */}
      <section className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D9E2E3]">
          <h2 className="text-lg font-semibold text-[#102A43]">Policy version history</h2>
          <p className="text-sm text-[#486581]">
            Historical policy snapshots are preserved. Roll back or inspect any prior version safely.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#F7F9F8] border-b border-[#D9E2E3] text-[#334E68]">
                <th className="py-2.5 px-4 font-medium">Version</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Counts (Dept / Cat / Rules / Fields)</th>
                <th className="py-2.5 px-4 font-medium">Created by</th>
                <th className="py-2.5 px-4 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9E2E3]">
              {versions.map((v) => (
                <tr key={v.versionId} className="hover:bg-[#F7F9F8]">
                  <td className="py-3 px-4 font-medium text-[#102A43]">
                    <div>{v.versionId}</div>
                    {v.notes && <div className="text-xs text-[#486581]">{v.notes}</div>}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-[4px] text-xs font-medium ${
                        v.status === 'PUBLISHED'
                          ? 'bg-[#E6F4F3] text-[#0F6E6A]'
                          : v.status === 'VALIDATION_FAILED'
                          ? 'bg-[#FEE2E2] text-[#B91C1C]'
                          : 'bg-[#F0F4F8] text-[#334E68]'
                      }`}
                    >
                      {v.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[#334E68]">
                    {v.departmentsCount} / {v.categoriesCount} / {v.localRulesCount} / {v.fieldsCount}
                  </td>
                  <td className="py-3 px-4 text-[#334E68]">
                    <div>{v.createdBy}</div>
                    <div className="text-xs text-[#627D98]">{new Date(v.createdAt).toLocaleString()}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleInspect(v.versionId)}
                        className="px-2.5 py-1 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-xs font-medium text-[#102A43] inline-flex items-center gap-1"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Inspect</span>
                      </button>
                      {(v.status === 'DRAFT' || v.status === 'VALIDATION_FAILED') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleValidate(v.versionId)}
                          className="px-2.5 py-1 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-xs font-medium text-[#102A43] inline-flex items-center gap-1"
                        >
                          <FileCheck2 className="h-3.5 w-3.5" />
                          <span>Validate</span>
                        </button>
                      )}
                      {(v.status === 'DRAFT' || v.status === 'VALIDATED') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handlePublish(v.versionId)}
                          className="px-2.5 py-1 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-xs font-medium"
                        >
                          Publish
                        </button>
                      )}
                      {v.status === 'SUPERSEDED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRollback(v.versionId)}
                          className="px-2.5 py-1 rounded-[6px] border border-[#0F6E6A] text-[#0F6E6A] hover:bg-[#E6F4F3] text-xs font-medium inline-flex items-center gap-1"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Rollback</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* CSV Bundle Import & Draft Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleCsvImport} className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
          <div className="border-b border-[#D9E2E3] pb-3">
            <h2 className="text-lg font-semibold text-[#102A43]">Import policy CSV bundle</h2>
            <p className="text-sm text-[#486581]">
              Upload replacement CSV snapshots (V2 / V3 / V4). Invalid files are rejected without changing the active policy.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">Version label (optional)</label>
              <input
                value={importVersionId}
                onChange={(e) => setImportVersionId(e.target.value)}
                placeholder="e.g., V2, V3, V4"
                className="w-full civic-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">Release notes</label>
              <input
                value={importNotes}
                onChange={(e) => setImportNotes(e.target.value)}
                placeholder="Summary of policy changes"
                className="w-full civic-input px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">department_directory.csv *</label>
              <input type="file" accept=".csv" onChange={(e) => setDeptFile(e.target.files?.[0] || null)} className="w-full text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">grievance_category_master.csv *</label>
              <input type="file" accept=".csv" onChange={(e) => setCatFile(e.target.files?.[0] || null)} className="w-full text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">local_rules.csv</label>
              <input type="file" accept=".csv" onChange={(e) => setLocalRulesFile(e.target.files?.[0] || null)} className="w-full text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">fields.csv</label>
              <input type="file" accept=".csv" onChange={(e) => setFieldsFile(e.target.files?.[0] || null)} className="w-full text-xs" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-[#102A43]">
            <input
              type="checkbox"
              checked={activateOnImport}
              onChange={(e) => setActivateOnImport(e.target.checked)}
            />
            <span>Publish immediately if validation succeeds</span>
          </label>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <Upload className="h-4 w-4" />
            <span>Import &amp; validate bundle</span>
          </button>
        </form>

        {/* Policy Simulator */}
        <form onSubmit={handleSimulate} className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
          <div className="border-b border-[#D9E2E3] pb-3">
            <h2 className="text-lg font-semibold text-[#102A43]">Evaluate active policy decision</h2>
            <p className="text-sm text-[#486581]">
              Preview routing, SLA deadline, required intake fields, evidence mode, and escalation hours under the active policy.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">Category ID</label>
              <input
                value={simCategoryId}
                onChange={(e) => setSimCategoryId(e.target.value)}
                className="w-full civic-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">Taluka</label>
              <input
                value={simTaluka}
                onChange={(e) => setSimTaluka(e.target.value)}
                className="w-full civic-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">Submitted date</label>
              <input
                type="date"
                value={simSubmittedOn}
                onChange={(e) => setSimSubmittedOn(e.target.value)}
                className="w-full civic-input px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#334E68] mb-1">Intake answers JSON</label>
            <textarea
              rows={2}
              value={simAnswersJson}
              onChange={(e) => setSimAnswersJson(e.target.value)}
              className="w-full civic-input px-3 py-2 text-xs font-mono"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-[6px] border border-[#D9E2E3] bg-white hover:bg-[#F7F9F8] text-sm font-medium text-[#102A43]"
          >
            Evaluate against active policy
          </button>
          {simResult && (
            <div className="bg-[#F7F9F8] border border-[#D9E2E3] rounded-[6px] p-3 text-xs space-y-1">
              <div><span className="font-semibold">Version:</span> {simResult.policyVersionId} | <span className="font-semibold">Dept:</span> {simResult.departmentId} ({simResult.departmentName})</div>
              <div><span className="font-semibold">SLA:</span> {simResult.slaDays} days | <span className="font-semibold">Due date:</span> {simResult.dueDate} | <span className="font-semibold">Local rule:</span> {simResult.localRuleMatched ? 'Matched' : 'Master default'}</div>
              <div><span className="font-semibold">Evidence mode:</span> {simResult.evidenceMode} | <span className="font-semibold">Escalation:</span> {simResult.escalationHours}h | <span className="font-semibold">Human review:</span> {simResult.humanReviewRequired ? 'Required' : 'No'}</div>
              <div><span className="font-semibold">Required fields:</span> {simResult.requiredFields.join(', ') || 'None'}</div>
              {simResult.missingOrInvalidFields.length > 0 && (
                <div className="text-[#B91C1C]"><span className="font-semibold">Missing/invalid answers:</span> {simResult.missingOrInvalidFields.join(', ')}</div>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Draft Quick Editor when a draft is selected */}
      {isSelectedDraft && selectedDetail && (
        <form onSubmit={handleSaveDraftCategoryEdit} className="bg-white border border-[#D9E2E3] rounded-[10px] p-5 space-y-4">
          <div className="border-b border-[#D9E2E3] pb-3">
            <h2 className="text-lg font-semibold text-[#102A43]">Edit draft {selectedDetail.summary.versionId}</h2>
            <p className="text-sm text-[#486581]">Modify category routing, SLA days, required fields, or evidence mode before validating and publishing.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">Category</label>
              <select
                value={editCatId}
                onChange={(e) => {
                  const found = selectedDetail.snapshot.categories.find((c) => c.categoryId === e.target.value);
                  setEditCatId(e.target.value);
                  if (found) {
                    setEditSlaDays(found.slaDays);
                    setEditDeptId(found.responsibleDepartmentId);
                    setEditRequiredFields(found.requiredFields || '');
                    setEditEvidenceMode(found.evidenceMode || 'standard');
                  }
                }}
                className="w-full civic-input px-3 py-2 text-sm"
              >
                {selectedDetail.snapshot.categories.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>
                    {c.categoryId} — {c.subcategory}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">Department</label>
              <select
                value={editDeptId}
                onChange={(e) => setEditDeptId(e.target.value)}
                className="w-full civic-input px-3 py-2 text-sm"
              >
                {selectedDetail.snapshot.departments.map((d) => (
                  <option key={d.departmentId} value={d.departmentId}>
                    {d.departmentId} — {d.departmentName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">SLA days</label>
              <input
                type="number"
                min={1}
                value={editSlaDays}
                onChange={(e) => setEditSlaDays(Number(e.target.value))}
                className="w-full civic-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">Required fields (|)</label>
              <input
                value={editRequiredFields}
                onChange={(e) => setEditRequiredFields(e.target.value)}
                className="w-full civic-input px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334E68] mb-1">Evidence mode</label>
              <select
                value={editEvidenceMode}
                onChange={(e) => setEditEvidenceMode(e.target.value)}
                className="w-full civic-input px-3 py-2 text-sm"
              >
                <option value="standard">standard</option>
                <option value="before_after">before_after</option>
                <option value="officer_note">officer_note</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-[6px] bg-[#0F6E6A] hover:bg-[#0B5754] text-white text-sm font-semibold"
          >
            Save draft changes
          </button>
        </form>
      )}

      {/* Policy Audit Trail */}
      <section className="bg-white border border-[#D9E2E3] rounded-[10px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D9E2E3]">
          <h2 className="text-lg font-semibold text-[#102A43]">Policy audit trail</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#F7F9F8] border-b border-[#D9E2E3] text-[#334E68]">
                <th className="py-2.5 px-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Version</th>
                <th className="py-2.5 px-4 font-medium">Action</th>
                <th className="py-2.5 px-4 font-medium">Actor</th>
                <th className="py-2.5 px-4 font-medium">Transition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9E2E3]">
              {auditEvents.slice(0, 20).map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2.5 px-4 text-xs text-[#486581]">{new Date(ev.createdAt).toLocaleString()}</td>
                  <td className="py-2.5 px-4 font-medium">{ev.versionId}</td>
                  <td className="py-2.5 px-4">{ev.action}</td>
                  <td className="py-2.5 px-4">{ev.actorId}</td>
                  <td className="py-2.5 px-4 text-xs text-[#334E68]">
                    {ev.previousActiveVersion || '—'} → {ev.newActiveVersion || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
