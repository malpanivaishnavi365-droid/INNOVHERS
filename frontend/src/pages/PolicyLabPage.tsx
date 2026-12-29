import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ArrowUpRight,
  Clock,
  FileWarning,
} from 'lucide-react';
import { PageHeader } from '../components/ui/DesignSystem';

const AI_BASE_URL = (import.meta.env.VITE_AI_SERVICE_URL || 'http://localhost:8000/api/v1').replace(/\/+$/, '');

interface PolicyErrorItem {
  file: string;
  row?: number | null;
  id?: string | null;
  cause: string;
}

interface PolicyEvaluation {
  policyVersion: string;
  categoryId: string;
  category: string;
  subcategory: string;
  taluka: string;
  submittedOn: string;
  effectiveDepartmentId: string;
  effectiveDepartmentName: string;
  mockWebhookId: string;
  effectiveOwner: string;
  effectiveOwnerRawRedacted: boolean;
  effectiveSlaDays: number;
  dueDate: string;
  isOverdue: boolean;
  daysOverdue: number;
  ruleSource: string;
  localRuleMatched: boolean;
  sensitive: boolean;
  identityHiding: boolean;
  identityProtected: boolean;
  autoResolutionAllowed: boolean;
  autoClosePermitted: boolean;
  humanReviewRequired: boolean;
  evidenceMode: string;
  requiredFields: string[];
  missingFields: { fieldId: string; prompt: string; type: string; constraint: string }[];
  invalidFields: { fieldId: string; prompt: string; reason: string; constraint?: string }[];
  escalationHours: string;
  escalationLevel: number;
  escalationRole: string;
  humanInterventionFlag: boolean;
  triggersCount: number;
}

interface OpenCaseItem {
  caseId: string;
  title: string;
  reporterLabel: string;
  categoryId: string;
  taluka: string;
  locality: string;
  submittedOn: string;
  answersJson: Record<string, unknown>;
  evaluation: PolicyEvaluation;
  history: Record<string, any>[];
}

interface VersionLogEntry {
  timestamp: string;
  actor: string;
  eventType: string;
  version: string;
  activeVersionAfter: string;
  checksum?: string | null;
  errorCount: number;
  errors: PolicyErrorItem[];
  message: string;
}

interface PolicyLabStatus {
  activeVersion: string;
  snapshot: {
    version: string;
    checksum: string;
    activatedAt: string;
    departmentsCount: number;
    categoriesCount: number;
    localRulesCount: number;
    fieldsCount: number;
    hasEvidenceMode: boolean;
    hasEscalationHours: boolean;
  };
  availablePresets: string[];
  invalidScenarios: string[];
  openCases: OpenCaseItem[];
  versionLog: VersionLogEntry[];
  talukas: string[];
  categories: { categoryId: string; category: string; subcategory: string; departmentId: string; slaDays: number }[];
}

export const PolicyLabPage: React.FC = () => {
  const [status, setStatus] = useState<PolicyLabStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionResult, setActionResult] = useState<{
    kind: 'ok' | 'warn' | 'err';
    title: string;
    message: string;
    errors?: PolicyErrorItem[];
  } | null>(null);

  const [evalCategory, setEvalCategory] = useState('C001');
  const [evalTaluka, setEvalTaluka] = useState('Nanded');
  const [evalDate, setEvalDate] = useState('2026-12-26');
  const [evalAnswers, setEvalAnswers] = useState('{"landmark":"Main Chowk","affected_sites":150,"impact":"district"}');
  const [evalResult, setEvalResult] = useState<PolicyEvaluation | null>(null);
  const [compareRows, setCompareRows] = useState<PolicyEvaluation[]>([]);
  const [verifyReport, setVerifyReport] = useState<any | null>(null);
  const [uploadVersion, setUploadVersion] = useState('V-CUSTOM');
  const [deptFile, setDeptFile] = useState<File | null>(null);
  const [catFile, setCatFile] = useState<File | null>(null);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [fieldsFile, setFieldsFile] = useState<File | null>(null);

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get<PolicyLabStatus>(`${AI_BASE_URL}/ai/policy-lab/status`, { timeout: 10000 });
      setStatus(res.data);
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          err?.message ||
          `Unable to reach AI Policy Lab at ${AI_BASE_URL}. Start the AI service on port 8000.`
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const activateVersion = async (ver: string) => {
    setBusy(ver);
    setActionResult(null);
    try {
      const res = await axios.post(`${AI_BASE_URL}/ai/policy-lab/activate/${ver}`, {}, { timeout: 15000 });
      const st = res.data.status;
      setActionResult({
        kind: st === 'ACTIVATED' ? 'ok' : st === 'DUPLICATE_SKIPPED' ? 'warn' : 'err',
        title: `${ver} — ${st}`,
        message: res.data.message,
        errors: res.data.errors || [],
      });
      await loadStatus();
    } catch (err: any) {
      setActionResult({ kind: 'err', title: 'Activation Failed', message: err?.message || 'Request failed' });
    } finally {
      setBusy(null);
    }
  };

  const testInvalid = async (scenario: string) => {
    setBusy(scenario);
    setActionResult(null);
    try {
      const res = await axios.post(`${AI_BASE_URL}/ai/policy-lab/test-invalid/${scenario}`, {}, { timeout: 15000 });
      setActionResult({
        kind: res.data.status === 'REJECTED' ? 'err' : 'warn',
        title: `invalid_V3/${scenario}.csv → ${res.data.status} (Active kept: ${res.data.activeVersion})`,
        message: res.data.message,
        errors: res.data.errors || [],
      });
      await loadStatus();
    } catch (err: any) {
      setActionResult({ kind: 'err', title: 'Validation Test Error', message: err?.message || 'Request failed' });
    } finally {
      setBusy(null);
    }
  };

  const runEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('eval');
    try {
      const res = await axios.post<PolicyEvaluation>(
        `${AI_BASE_URL}/ai/policy-lab/evaluate`,
        {
          categoryId: evalCategory,
          taluka: evalTaluka,
          submittedOn: evalDate,
          answersJson: evalAnswers,
        },
        { timeout: 10000 }
      );
      setEvalResult(res.data);
    } catch (err: any) {
      setActionResult({ kind: 'err', title: 'Evaluation Failed', message: err?.message || 'Request failed' });
    } finally {
      setBusy(null);
    }
  };

  const runCompare = async () => {
    setBusy('compare');
    try {
      const res = await axios.post(`${AI_BASE_URL}/ai/policy-lab/compare`, {
        categoryId: evalCategory,
        taluka: evalTaluka,
        submittedOn: evalDate,
        answersJson: evalAnswers,
      });
      setCompareRows(res.data.comparisons || []);
    } catch (err: any) {
      setActionResult({ kind: 'err', title: 'Compare Failed', message: err?.message || 'Request failed' });
    } finally {
      setBusy(null);
    }
  };

  const runVerifyCases = async (ver: string) => {
    setBusy(`verify-${ver}`);
    try {
      const res = await axios.post(`${AI_BASE_URL}/ai/policy-lab/verify-cases/${ver}?limit=8000`);
      setVerifyReport(res.data);
    } catch (err: any) {
      setActionResult({ kind: 'err', title: 'Batch Check Failed', message: err?.response?.data?.detail || err?.message || 'Request failed' });
    } finally {
      setBusy(null);
    }
  };

  const handleUploadBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptFile || !catFile) {
      setActionResult({ kind: 'warn', title: 'Missing Files', message: 'Please attach at least department_directory.csv and grievance_category_master.csv.' });
      return;
    }
    setBusy('upload');
    setActionResult(null);
    try {
      const form = new FormData();
      form.append('version', uploadVersion);
      form.append('departmentsFile', deptFile);
      form.append('categoriesFile', catFile);
      if (localFile) form.append('localRulesFile', localFile);
      if (fieldsFile) form.append('fieldsFile', fieldsFile);
      const res = await axios.post(`${AI_BASE_URL}/ai/policy-lab/upload`, form);
      const st = res.data.status;
      setActionResult({
        kind: st === 'ACTIVATED' ? 'ok' : st === 'DUPLICATE_SKIPPED' ? 'warn' : 'err',
        title: `Upload ${uploadVersion} → ${st} (Active: ${res.data.activeVersion})`,
        message: res.data.message,
        errors: res.data.errors || [],
      });
      await loadStatus();
    } catch (err: any) {
      setActionResult({ kind: 'err', title: 'Upload Failed', message: err?.message || 'Request failed' });
    } finally {
      setBusy(null);
    }
  };

  const triggerEsc = async (caseId: string) => {
    setBusy(caseId);
    try {
      const triggerId = `TRG-${caseId}-${Date.now()}`;
      const res = await axios.post(`${AI_BASE_URL}/ai/policy-lab/open-cases/${caseId}/trigger-escalation`, {
        triggerId,
        reason: 'Demo missed deadline / citizen dispute trigger',
      });
      setActionResult({
        kind: 'warn',
        title: `Escalation Triggered (${res.data.status})`,
        message: `${caseId} moved to Level ${res.data.case?.evaluation?.escalationLevel} (${res.data.case?.evaluation?.escalationRole}). Original submission date preserved.`,
      });
      await loadStatus();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="HackFusion 4.0 • Live Policy Update Lab"
        title="Atomic Policy Versioning (V1 → V2 → V3 → V4) & Safety Gate"
        description="Switch complete policy snapshots live, reject invalid V3 updates with exact row & cause, and re-evaluate open cases while keeping the original 800 history rows untouched."
        actions={
          <>
            {status && (
              <span className="px-3.5 py-1.5 rounded-full bg-[#14B8A6]/20 border border-[#5EEAD4]/40 text-[#99F6E4] text-xs font-extrabold">
                Active: {status.activeVersion}
              </span>
            )}
            <button
              onClick={loadStatus}
              className="px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </>
        }
      />

      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 text-xs text-[#991B1B] flex items-center gap-2">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {actionResult && (
        <div
          className={`rounded-xl p-4 text-xs border space-y-2 ${
            actionResult.kind === 'ok'
              ? 'bg-[#E6FAF7] border-[#99E6DC] text-[#0B6E68]'
              : actionResult.kind === 'warn'
              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          <div className="font-bold flex items-center gap-1.5">
            {actionResult.kind === 'ok' ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : actionResult.kind === 'warn' ? (
              <AlertTriangle className="h-4 w-4" />
            ) : (
              <ShieldAlert className="h-4 w-4" />
            )}
            <span>{actionResult.title}</span>
          </div>
          <div>{actionResult.message}</div>
          {actionResult.errors && actionResult.errors.length > 0 && (
            <ul className="list-disc pl-5 space-y-1 font-mono text-[11px]">
              {actionResult.errors.map((e, i) => (
                <li key={i}>
                  <strong>{e.file}</strong> (row {e.row ?? '?'}, id={e.id ?? '—'}): {e.cause}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {loading && !status && (
        <div className="text-xs text-[#486581] p-6 text-center">Loading Policy Update Lab...</div>
      )}

      {status && (
        <>
          {/* Snapshot Stats & Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-[#D8E2EC] rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold text-[#102A43] flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#0F8B83]" />
                <span>Activate Valid Policy Snapshot (Atomic)</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {status.availablePresets.map((ver) => (
                  <button
                    key={ver}
                    disabled={busy !== null}
                    onClick={() => activateVersion(ver)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition ${
                      status.activeVersion === ver
                        ? 'bg-[#0F8B83] text-white border-[#0F8B83]'
                        : 'bg-[#F3F6FA] text-[#102A43] border-[#DCD7C9] hover:bg-[#E6FAF7]'
                    }`}
                  >
                    {busy === ver ? 'Applying...' : status.activeVersion === ver ? `${ver} (Active • Click to test repeat)` : `Activate ${ver}`}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                <div className="bg-[#F3F6FA] rounded-lg p-2 border border-[#D8E2EC]">
                  <div className="text-[#486581]">Departments</div>
                  <div className="font-extrabold text-[#102A43] text-sm">{status.snapshot.departmentsCount}</div>
                </div>
                <div className="bg-[#F3F6FA] rounded-lg p-2 border border-[#D8E2EC]">
                  <div className="text-[#486581]">Categories</div>
                  <div className="font-extrabold text-[#102A43] text-sm">{status.snapshot.categoriesCount}</div>
                </div>
                <div className="bg-[#F3F6FA] rounded-lg p-2 border border-[#D8E2EC]">
                  <div className="text-[#486581]">Local Rules</div>
                  <div className="font-extrabold text-[#102A43] text-sm">{status.snapshot.localRulesCount}</div>
                </div>
                <div className="bg-[#F3F6FA] rounded-lg p-2 border border-[#D8E2EC]">
                  <div className="text-[#486581]">Intake Fields</div>
                  <div className="font-extrabold text-[#102A43] text-sm">{status.snapshot.fieldsCount}</div>
                </div>
              </div>
              <div className="text-[10px] text-[#486581] font-mono">
                Checksum: {status.snapshot.checksum} • evidence_mode: {String(status.snapshot.hasEvidenceMode)} • escalation_hours: {String(status.snapshot.hasEscalationHours)} • 800 V1 history rows preserved
              </div>
            </div>

            <div className="bg-white border border-[#FECACA] rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold text-[#991B1B] flex items-center gap-1.5">
                <FileWarning className="h-4 w-4" />
                <span>Test Bad V3 Rejections (invalid_V3 — Leaves Active Untouched)</span>
              </div>
              <p className="text-[11px] text-[#486581]">
                Tests a temporary in-memory copy of V3 with only <code>grievance_category_master.csv</code> swapped. Supplied folders are never modified.
              </p>
              <div className="flex flex-wrap gap-2">
                {status.invalidScenarios.map((sc) => (
                  <button
                    key={sc}
                    disabled={busy !== null}
                    onClick={() => testInvalid(sc)}
                    className="px-3 py-2 rounded-lg text-xs font-bold border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:bg-[#FEE2E2]"
                  >
                    {busy === sc ? 'Testing...' : `Test ${sc}.csv`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Open Cases Re-evaluated Live */}
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-4 space-y-3">
            <div className="text-xs font-bold text-[#102A43] flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-[#0F8B83]" />
              <span>Open Cases — Automatically Re-evaluated on Policy Activation</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {status.openCases.map((c) => {
                const ev = c.evaluation;
                return (
                  <div key={c.caseId} className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-xl p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F8B83]">{c.caseId}</span>
                      <span className="px-2 py-0.5 rounded bg-[#102A43] text-white text-[10px] font-bold">
                        {ev.policyVersion}
                      </span>
                    </div>
                    <div className="font-bold text-[#102A43]">{c.title}</div>
                    <div className="text-[11px] text-[#486581]">
                      {c.categoryId} • {c.taluka} • Submitted: <strong>{c.submittedOn}</strong> (age preserved) • Reporter: {c.reporterLabel}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-white rounded-lg p-2.5 border border-[#D8E2EC]">
                      <div><strong>Dept:</strong> {ev.effectiveDepartmentId} ({ev.effectiveDepartmentName})</div>
                      <div><strong>SLA / Due:</strong> {ev.effectiveSlaDays}d → {ev.dueDate}</div>
                      <div><strong>Owner:</strong> {ev.effectiveOwner}</div>
                      <div><strong>Rule:</strong> {ev.ruleSource}</div>
                      <div><strong>Evidence:</strong> {ev.evidenceMode}</div>
                      <div><strong>Escalation:</strong> {ev.escalationHours} (L{ev.escalationLevel}: {ev.escalationRole})</div>
                      <div><strong>Human Review:</strong> {ev.humanReviewRequired ? 'REQUIRED' : 'Routine'}</div>
                      <div><strong>Auto-Close:</strong> {ev.autoClosePermitted ? 'YES' : 'BLOCKED'}</div>
                    </div>
                    {ev.missingFields.length > 0 && (
                      <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded p-2 text-[11px] text-[#92400E]">
                        <strong>Follow-up Missing Fields:</strong>{' '}
                        {ev.missingFields.map((m) => `${m.fieldId} (${m.type})`).join(', ')}
                      </div>
                    )}
                    {ev.humanInterventionFlag && (
                      <div className="bg-[#FEF2F2] border border-[#FECACA] rounded p-2 text-[11px] font-bold text-[#991B1B]">
                        TOP-LEVEL OVERDUE — FLAGGED FOR HUMAN INTERVENTION
                      </div>
                    )}
                    <button
                      disabled={busy !== null}
                      onClick={() => triggerEsc(c.caseId)}
                      className="px-2.5 py-1 rounded bg-white border border-[#DCD7C9] text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-[#E6FAF7]"
                    >
                      <ArrowUpRight className="h-3 w-3" />
                      <span>Simulate Dispute / Breach Escalation</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Query Simulator */}
          <form onSubmit={runEvaluate} className="bg-white border border-[#D8E2EC] rounded-xl p-4 space-y-3 text-xs">
            <div className="font-bold text-[#102A43]">Live Query Simulator (Evaluated Under {status.activeVersion})</div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#486581]">Category ID</span>
                <select
                  value={evalCategory}
                  onChange={(e) => setEvalCategory(e.target.value)}
                  className="w-full border border-[#DCD7C9] rounded-lg px-2 py-1.5 bg-white"
                >
                  {status.categories.map((cat) => (
                    <option key={cat.categoryId} value={cat.categoryId}>
                      {cat.categoryId} — {cat.subcategory}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#486581]">Taluka</span>
                <input
                  value={evalTaluka}
                  onChange={(e) => setEvalTaluka(e.target.value)}
                  list="policy-talukas"
                  className="w-full border border-[#DCD7C9] rounded-lg px-2 py-1.5"
                />
                <datalist id="policy-talukas">
                  {status.talukas.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#486581]">Submitted On</span>
                <input
                  type="date"
                  value={evalDate}
                  onChange={(e) => setEvalDate(e.target.value)}
                  className="w-full border border-[#DCD7C9] rounded-lg px-2 py-1.5"
                />
              </label>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full px-3 py-1.5 rounded-lg bg-[#102A43] text-white font-bold"
                >
                  Evaluate Case
                </button>
              </div>
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#486581]">answers_json</span>
              <input
                value={evalAnswers}
                onChange={(e) => setEvalAnswers(e.target.value)}
                className="w-full border border-[#DCD7C9] rounded-lg px-2 py-1.5 font-mono text-[11px]"
              />
            </label>
            {evalResult && (
              <div className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-lg p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div><strong>Dept:</strong> {evalResult.effectiveDepartmentId}</div>
                <div><strong>SLA / Due:</strong> {evalResult.effectiveSlaDays}d ({evalResult.dueDate})</div>
                <div><strong>Review:</strong> {evalResult.humanReviewRequired ? 'REQUIRED' : 'Routine'}</div>
                <div><strong>Protected:</strong> {evalResult.identityProtected ? 'YES (masked)' : 'No'}</div>
                <div><strong>Evidence:</strong> {evalResult.evidenceMode}</div>
                <div><strong>Escalation:</strong> {evalResult.escalationHours}</div>
                <div className="col-span-2">
                  <strong>Missing:</strong> {evalResult.missingFields.map((m) => m.fieldId).join(', ') || 'None'} •{' '}
                  <strong>Invalid:</strong> {evalResult.invalidFields.map((m) => `${m.fieldId} (${m.reason})`).join(', ') || 'None'}
                </div>
              </div>
            )}
          </form>

          {/* Side-by-Side V1 -> V2 -> V3 -> V4 Comparison Matrix */}
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#102A43]">
                Side-by-Side Policy Comparison (V1 → V2 → V3 → V4 for {evalCategory} / {evalTaluka})
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={runCompare}
                  className="px-3 py-1.5 rounded-lg bg-[#0F8B83] text-white font-bold"
                >
                  {busy === 'compare' ? 'Comparing...' : 'Compare V1–V4'}
                </button>
                {(['V2', 'V3', 'V4'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => runVerifyCases(v)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#F3F6FA] border border-[#DCD7C9] font-semibold"
                  >
                    {busy === `verify-${v}` ? `Checking ${v}...` : `Verify 8k ${v} Cases`}
                  </button>
                ))}
              </div>
            </div>

            {compareRows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-[#F3F6FA] border-b border-[#D8E2EC] text-left">
                      <th className="p-2">Version</th>
                      <th className="p-2">Dept</th>
                      <th className="p-2">SLA / Due Date</th>
                      <th className="p-2">Rule Source</th>
                      <th className="p-2">Review</th>
                      <th className="p-2">Evidence</th>
                      <th className="p-2">Escalation</th>
                      <th className="p-2">Missing / Invalid Fields</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compareRows.map((row) => (
                      <tr key={row.policyVersion} className="border-b border-[#EFECE4]">
                        <td className="p-2 font-bold text-[#102A43]">{row.policyVersion}</td>
                        <td className="p-2 font-mono">{row.effectiveDepartmentId}</td>
                        <td className="p-2">{row.effectiveSlaDays}d → {row.dueDate}</td>
                        <td className="p-2">{row.ruleSource}</td>
                        <td className="p-2">{row.humanReviewRequired ? 'REQUIRED' : 'Routine'}</td>
                        <td className="p-2">{row.evidenceMode}</td>
                        <td className="p-2 font-mono">{row.escalationHours}</td>
                        <td className="p-2">
                          {row.missingFields.map((m) => m.fieldId).join(', ') || '—'}
                          {row.invalidFields.length > 0 ? ` | invalid: ${row.invalidFields.map((i) => i.fieldId).join(', ')}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {verifyReport && (
              <div className="bg-[#E6FAF7] border border-[#99E6DC] rounded-lg p-3 text-[11px] text-[#0B6E68] space-y-1">
                <div className="font-bold">
                  {verifyReport.version}/policy_cases.csv — Checked {verifyReport.checkedRows} rows (Read-Only)
                </div>
                <div>
                  Local rule matches: <strong>{verifyReport.localRuleMatches}</strong> • Protected: <strong>{verifyReport.protectedCases}</strong> • Unsafe auto-closes: <strong>{verifyReport.unsafeAutoCloses}</strong> • Missing fields: <strong>{verifyReport.casesWithMissingFields}</strong> • Invalid fields: <strong>{verifyReport.casesWithInvalidFields}</strong>
                </div>
                <div className="text-[10px]">{verifyReport.readOnlyNote}</div>
              </div>
            )}
          </div>

          {/* Custom 4-File Policy Bundle Upload */}
          <form onSubmit={handleUploadBundle} className="bg-white border border-[#D8E2EC] rounded-xl p-4 space-y-3 text-xs">
            <div className="font-bold text-[#102A43]">Upload Fresh 4-File Policy Snapshot (Judges Live Update)</div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
              <label className="space-y-1">
                <span className="text-[10px] text-[#486581]">Version Label</span>
                <input value={uploadVersion} onChange={(e) => setUploadVersion(e.target.value)} className="w-full border border-[#DCD7C9] rounded-lg px-2 py-1.5" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#486581]">department_directory.csv *</span>
                <input type="file" accept=".csv" onChange={(e) => setDeptFile(e.target.files?.[0] || null)} className="w-full text-[10px]" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#486581]">grievance_category_master.csv *</span>
                <input type="file" accept=".csv" onChange={(e) => setCatFile(e.target.files?.[0] || null)} className="w-full text-[10px]" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#486581]">local_rules.csv</span>
                <input type="file" accept=".csv" onChange={(e) => setLocalFile(e.target.files?.[0] || null)} className="w-full text-[10px]" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#486581]">fields.csv</span>
                <input type="file" accept=".csv" onChange={(e) => setFieldsFile(e.target.files?.[0] || null)} className="w-full text-[10px]" />
              </label>
            </div>
            <button type="submit" disabled={busy !== null} className="px-4 py-1.5 rounded-lg bg-[#102A43] text-white font-bold">
              {busy === 'upload' ? 'Validating & Activating...' : 'Validate & Activate Bundle'}
            </button>
          </form>

          {/* Version Log */}
          <div className="bg-white border border-[#D8E2EC] rounded-xl p-4 space-y-2 text-xs">
            <div className="font-bold text-[#102A43]">Immutable Policy Version Log</div>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {status.versionLog.map((entry, idx) => (
                <div key={idx} className="bg-[#F3F6FA] border border-[#D8E2EC] rounded-lg p-2.5 flex flex-wrap justify-between gap-2 text-[11px]">
                  <div>
                    <span
                      className={`px-1.5 py-0.5 rounded font-bold mr-2 ${
                        entry.eventType === 'ACTIVATED'
                          ? 'bg-[#E6FAF7] text-[#0B6E68]'
                          : entry.eventType === 'REJECTED'
                          ? 'bg-[#FEF2F2] text-[#991B1B]'
                          : 'bg-[#FFFBEB] text-[#92400E]'
                      }`}
                    >
                      {entry.eventType}
                    </span>
                    <strong>{entry.version}</strong> — {entry.message}
                  </div>
                  <span className="font-mono text-[#486581]">Active: {entry.activeVersionAfter}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
