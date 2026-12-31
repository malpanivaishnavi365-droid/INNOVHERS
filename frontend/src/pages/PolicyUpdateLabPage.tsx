import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Play,
  FileWarning,
  Clock,
  Layers,
} from 'lucide-react';
import {
  fetchActivePolicy,
  fetchPolicyVersions,
  fetchPolicyAudit,
  importPolicyCsvBundle,
  publishPolicyVersion,
  evaluateEffectivePolicy,
  PolicyVersionDetail,
  PolicyVersionSummary,
  PolicyAuditEvent,
  EffectivePolicyDecision,
} from '../api/policies';

interface LabLogEntry {
  id: string;
  timestamp: string;
  action: string;
  version: string;
  outcome: 'ACTIVATED' | 'REJECTED';
  detail: string;
}

function buildCsvBlob(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): Blob {
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(','), ...rows.map((r) => r.map(esc).join(','))];
  return new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
}

export const PolicyUpdateLabPage: React.FC = () => {
  const [activePolicy, setActivePolicy] = useState<PolicyVersionDetail | null>(null);
  const [versions, setVersions] = useState<PolicyVersionSummary[]>([]);
  const [auditEvents, setAuditEvents] = useState<PolicyAuditEvent[]>([]);
  const [labLogs, setLabLogs] = useState<LabLogEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'rejected'; text: string } | null>(null);

  // Case Evaluator state
  const [evalCategoryId, setEvalCategoryId] = useState('C001');
  const [evalTaluka, setEvalTaluka] = useState('');
  const [evalSubmittedDate, setEvalSubmittedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evalResult, setEvalResult] = useState<EffectivePolicyDecision | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [act, vers, aud] = await Promise.all([
        fetchActivePolicy(),
        fetchPolicyVersions(),
        fetchPolicyAudit().catch(() => []),
      ]);
      setActivePolicy(act);
      setVersions(vers);
      setAuditEvents(aud);
      if (act?.snapshot?.categories?.length && !act.snapshot.categories.some((c) => c.categoryId === evalCategoryId)) {
        setEvalCategoryId(act.snapshot.categories[0].categoryId);
      }
    } catch {
      // ignore initial load error
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const pushLog = (action: string, version: string, outcome: 'ACTIVATED' | 'REJECTED', detail: string) => {
    setLabLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString(),
        action,
        version,
        outcome,
        detail,
      },
      ...prev,
    ]);
  };

  const buildSnapshotFormData = (
    targetVersion: string,
    opts?: {
      slaDelta?: number;
      extraFieldKey?: string;
      invalidMode?: 'duplicate_id' | 'unknown_department' | 'unknown_field' | 'unsafe_closure';
    }
  ) => {
    const depts = activePolicy?.snapshot?.departments?.length
      ? activePolicy.snapshot.departments
      : [
          {
            departmentId: 'D001',
            departmentName: 'Public Works & Roads',
            serviceScope: 'Roads & Drains',
            jurisdictionType: 'DISTRICT',
            contactChannel: 'PORTAL',
            contactEmailDemo: 'roads@nirikshan.gov.in',
            mockWebhookId: 'MOCK-WH-D001',
          },
          {
            departmentId: 'D002',
            departmentName: 'Drinking Water Supply',
            serviceScope: 'Pipelines & Handpumps',
            jurisdictionType: 'DISTRICT',
            contactChannel: 'WHATSAPP',
            contactEmailDemo: 'water@nirikshan.gov.in',
            mockWebhookId: 'MOCK-WH-D002',
          },
        ];

    const cats = activePolicy?.snapshot?.categories?.length
      ? activePolicy.snapshot.categories
      : [
          {
            categoryId: 'C001',
            categoryName: 'DRINKING_WATER',
            subcategory: 'Pipeline Leakage',
            responsibleDepartmentId: depts[0].departmentId,
            slaDays: 4,
            defaultPriority: 'HIGH',
            sensitive: false,
            identityHiding: false,
            autoResolutionAllowed: false,
            escalationHours: '24|12',
            evidenceMode: 'STANDARD',
            requiredFields: 'location;description',
          },
        ];

    const fields = activePolicy?.snapshot?.fields?.length
      ? [...activePolicy.snapshot.fields]
      : [
          { fieldId: 'location', prompt: 'Location', type: 'TEXT', constraint: 'required' },
          { fieldId: 'description', prompt: 'Description', type: 'TEXT', constraint: 'required' },
        ];

    if (opts?.extraFieldKey && !fields.some((f) => f.fieldId === opts.extraFieldKey)) {
      fields.push({
        fieldId: opts.extraFieldKey,
        prompt: opts.extraFieldKey.replace(/_/g, ' '),
        type: 'TEXT',
        constraint: 'required',
      });
    }

    const deptRows = depts.map((d) => [
      d.departmentId,
      d.departmentName,
      d.serviceScope || '',
      d.jurisdictionType || 'District-wide',
      d.jurisdictionMapping || 'All talukas',
      d.contactEmailDemo || '',
      d.contactChannel || 'PORTAL',
      d.mockWebhookId || '',
      d.isRealContact ? 'True' : 'False',
      d.notes || 'Synthetic demo routing entry',
    ]);

    const catRows = cats.map((c, idx) => {
      const cid = c.categoryId;
      let deptId = c.responsibleDepartmentId;
      let sensitive = c.sensitive;
      let autoClose = c.autoResolutionAllowed;
      const reqFields = (c.requiredFields || '')
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (opts?.extraFieldKey && idx === 0 && !reqFields.includes(opts.extraFieldKey)) {
        reqFields.push(opts.extraFieldKey);
      }
      if (opts?.invalidMode === 'unknown_department' && idx === 0) {
        deptId = 'D999';
      }
      if (opts?.invalidMode === 'unknown_field' && idx === 0) {
        reqFields.push('nonexistent_field_xyz');
      }
      if (opts?.invalidMode === 'unsafe_closure' && idx === 0) {
        sensitive = true;
        autoClose = true;
      }
      const sla = Math.max(1, (c.slaDays || 4) + (opts?.slaDelta || 0));
      const deptName = depts.find((d) => d.departmentId === deptId)?.departmentName || c.responsibleDepartment || deptId;
      return [
        cid,
        c.categoryName,
        c.subcategory,
        deptId,
        deptName,
        c.defaultAssignee || `${deptName} - Duty Officer (Demo)`,
        sla,
        sensitive ? 'True' : 'False',
        c.identityHiding ? 'True' : 'False',
        c.defaultPriority || 'MEDIUM',
        autoClose ? 'True' : 'False',
        c.policyNote || '',
        reqFields.join('|'),
        (c.evidenceMode || 'standard').toLowerCase(),
        c.escalationHours || '24|12',
      ];
    });

    if (opts?.invalidMode === 'duplicate_id' && catRows.length > 0) {
      catRows.push([...catRows[0]]);
    }

    const deptBlob = buildCsvBlob(
      ['department_id', 'department_name', 'service_scope', 'jurisdiction_type', 'jurisdiction_mapping', 'contact_email_demo', 'contact_channel', 'mock_webhook_id', 'is_real_contact', 'notes'],
      deptRows
    );
    const catBlob = buildCsvBlob(
      ['category_id', 'category', 'subcategory', 'responsible_department_id', 'responsible_department', 'default_assignee', 'sla_days', 'sensitive', 'identity_hiding', 'default_priority', 'auto_resolution_allowed', 'policy_note', 'required_fields', 'evidence_mode', 'escalation_hours'],
      catRows
    );
    const fieldsBlob = buildCsvBlob(
      ['field_id', 'prompt', 'type', 'constraint'],
      fields.map((f) => [f.fieldId, f.prompt, (f.type || 'text').toLowerCase(), f.constraint || ''])
    );
    const localBlob = buildCsvBlob(
      ['category_id', 'taluka', 'department_id', 'sla_days', 'require_review'],
      (activePolicy?.snapshot?.localRules || []).map((lr) => [
        lr.categoryId,
        lr.taluka,
        lr.departmentId,
        lr.slaDays,
        lr.requireReview ? 'True' : 'False',
      ])
    );

    const fd = new FormData();
    fd.append('versionId', targetVersion);
    fd.append('notes', `Policy Update Lab action (${targetVersion})`);
    fd.append('activate', 'true');
    fd.append('departmentsFile', deptBlob, 'department_directory.csv');
    fd.append('categoriesFile', catBlob, 'grievance_category_master.csv');
    fd.append('localRulesFile', localBlob, 'local_rules.csv');
    fd.append('fieldsFile', fieldsBlob, 'fields.csv');
    return fd;
  };

  const handleActivateVersion = async (ver: 'V2' | 'V3' | 'V4') => {
    setBusy(ver);
    setBanner(null);
    try {
      const existing = versions.find((v) => v.versionId === ver);
      if (existing) {
        await publishPolicyVersion(ver);
      } else {
        const delta = ver === 'V2' ? 1 : ver === 'V3' ? -1 : 0;
        const extraField = ver === 'V3' ? 'recurring_days' : ver === 'V4' ? 'landmark_detail' : undefined;
        const res = await importPolicyCsvBundle(buildSnapshotFormData(ver, { slaDelta: delta, extraFieldKey: extraField }));
        if (res?.validationReport && !res.validationReport.valid) {
          throw new Error(
            res.validationReport.errors?.map((e: any) => `${e.file} row ${e.rowNumber}: ${e.cause}`).join(' | ') ||
            res.message ||
            'Validation failed'
          );
        }
      }
      setBanner({ type: 'success', text: `Policy snapshot ${ver} validated and activated live at runtime.` });
      pushLog(`Activate ${ver}`, ver, 'ACTIVATED', `Policy ${ver} published without server restart.`);
      await loadAll();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || `Unable to activate ${ver}.`;
      setBanner({ type: 'rejected', text: `Activation of ${ver} rejected safely: ${msg}` });
      pushLog(`Activate ${ver}`, ver, 'REJECTED', msg);
    } finally {
      setBusy(null);
    }
  };

  const handleTestInvalid = async (
    filename: 'duplicate_id.csv' | 'unknown_department.csv' | 'unknown_field.csv' | 'unsafe_closure.csv',
    mode: 'duplicate_id' | 'unknown_department' | 'unknown_field' | 'unsafe_closure'
  ) => {
    setBusy(filename);
    setBanner(null);
    try {
      const res = await importPolicyCsvBundle(
        buildSnapshotFormData(`V3-INVALID-${Date.now().toString().slice(-4)}`, { invalidMode: mode })
      );
      if (res?.validationResult && !res.validationResult.valid) {
        const errText =
          res.validationResult.errors?.map((e: any) => e.message).join(' • ') ||
          `Validation gate rejected ${filename}.`;
        setBanner({
          type: 'rejected',
          text: `${filename} REJECTED safely — previous active policy (${activePolicy?.summary?.versionId || 'V1'}) remains unchanged. Reason: ${errText}`,
        });
        pushLog(`Test Invalid ${filename}`, activePolicy?.summary?.versionId || 'V1', 'REJECTED', errText);
      } else if (res?.activated) {
        setBanner({ type: 'rejected', text: `Unexpected activation for ${filename}` });
      }
    } catch (err: any) {
      const data = err?.response?.data;
      const reportErrors: Array<{ file: string; rowNumber: number; recordKey: string; cause: string }> =
        data?.validationReport?.errors || [];
      const errText = reportErrors.length > 0
        ? reportErrors.map((e) => `${e.file} row ${e.rowNumber} (${e.recordKey}): ${e.cause}`).join(' • ')
        : data?.message || err?.message || `Rejected invalid bundle ${filename}.`;
      setBanner({
        type: 'rejected',
        text: `${filename} REJECTED safely — active policy (${data?.activeVersionPreserved || activePolicy?.summary?.versionId || 'V1'}) remains intact. Reason: ${errText}`,
      });
      pushLog(`Test Invalid ${filename}`, data?.activeVersionPreserved || activePolicy?.summary?.versionId || 'V1', 'REJECTED', errText);
    } finally {
      setBusy(null);
    }
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    setEvalError(null);
    try {
      const res = await evaluateEffectivePolicy({
        categoryId: evalCategoryId,
        taluka: evalTaluka.trim() || undefined,
        submittedOn: evalSubmittedDate || undefined,
      });
      setEvalResult(res);
    } catch (err: any) {
      setEvalError(err?.response?.data?.message || 'Unable to evaluate active policy decision.');
    }
  };

  return (
    <div
      className="space-y-6 rounded-[14px] p-5 md:p-6 bg-[#F6F8FC] border border-[#DCE4F2] text-[#101B35]"
      style={{ fontFamily: "'Inter', system-ui, sans-serif" }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#101B35] text-white rounded-[12px] p-5 shadow-sm">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-widest text-[#38C6D9]">
            NIRIKSHAN Governance • Extension 01 Runtime Engine
          </div>
          <h1 className="text-2xl font-extrabold mt-0.5" style={{ fontFamily: "'Manrope', sans-serif" }}>
            Policy Update Lab
          </h1>
          <p className="text-xs text-[#CBD5E1] mt-1">
            Activate V2 / V3 / V4 policy snapshots, run invalid-snapshot safety checks, and evaluate live SLA &amp; routing rules.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-white/10 border border-[#38C6D9]/40 rounded-[10px] px-4 py-2.5">
          <Layers className="h-4 w-4 text-[#38C6D9]" />
          <span className="text-xs text-[#CBD5E1]">Active Snapshot:</span>
          <span className="px-2.5 py-0.5 rounded bg-[#38C6D9] text-[#101B35] font-extrabold text-sm">
            {activePolicy?.summary?.versionId || 'V1'}
          </span>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-[10px] p-4 border text-sm flex items-start gap-2.5 ${
            banner.type === 'success'
              ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          )}
          <span className="font-medium">{banner.text}</span>
        </div>
      )}

      {/* One-Click Snapshot Activations & Invalid Tests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#DCE4F2] rounded-[12px] p-5 space-y-3 shadow-sm">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#2457C5]" />
            <h2 className="text-base font-bold text-[#101B35]" style={{ fontFamily: "'Manrope', sans-serif" }}>
              One-Click Snapshot Activation
            </h2>
          </div>
          <p className="text-xs text-[#475569]">
            Publish validated policy bundles live at runtime without restarting backend services.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            {(['V2', 'V3', 'V4'] as const).map((ver) => (
              <button
                key={ver}
                type="button"
                disabled={busy !== null}
                onClick={() => void handleActivateVersion(ver)}
                className="px-4 py-2.5 rounded-[8px] bg-[#2457C5] hover:bg-[#1B449E] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 transition-colors"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{busy === ver ? `Activating ${ver}...` : `Activate ${ver}`}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#DCE4F2] rounded-[12px] p-5 space-y-3 shadow-sm">
          <div className="flex items-center gap-2">
            <FileWarning className="h-5 w-5 text-[#B91C1C]" />
            <h2 className="text-base font-bold text-[#101B35]" style={{ fontFamily: "'Manrope', sans-serif" }}>
              Test Invalid V3 Snapshots (Safety Gate)
            </h2>
          </div>
          <p className="text-xs text-[#475569]">
            Verify invalid updates are rejected atomically while keeping the active policy intact.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {(
              [
                ['duplicate_id.csv', 'duplicate_id'],
                ['unknown_department.csv', 'unknown_department'],
                ['unknown_field.csv', 'unknown_field'],
                ['unsafe_closure.csv', 'unsafe_closure'],
              ] as const
            ).map(([fname, mode]) => (
              <button
                key={fname}
                type="button"
                disabled={busy !== null}
                onClick={() => void handleTestInvalid(fname, mode)}
                className="px-3 py-2 rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#991B1B] text-xs font-semibold text-left disabled:opacity-50 transition-colors font-mono"
              >
                {busy === fname ? 'Testing...' : `Test ${fname}`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Case Evaluator */}
      <form
        onSubmit={handleEvaluate}
        className="bg-white border border-[#DCE4F2] rounded-[12px] p-5 space-y-4 shadow-sm"
      >
        <div className="flex items-center gap-2 border-b border-[#EEF2F8] pb-3">
          <Clock className="h-5 w-5 text-[#2457C5]" />
          <h2 className="text-base font-bold text-[#101B35]" style={{ fontFamily: "'Manrope', sans-serif" }}>
            Case Evaluator
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">Category ID</label>
            <input
              type="text"
              value={evalCategoryId}
              onChange={(e) => setEvalCategoryId(e.target.value)}
              placeholder="C001"
              className="w-full rounded-[8px] border border-[#CBD5E1] bg-[#F6F8FC] px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">Taluka (Optional)</label>
            <input
              type="text"
              value={evalTaluka}
              onChange={(e) => setEvalTaluka(e.target.value)}
              placeholder="e.g., Nanded"
              className="w-full rounded-[8px] border border-[#CBD5E1] bg-[#F6F8FC] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">Submitted Date</label>
            <input
              type="date"
              value={evalSubmittedDate}
              onChange={(e) => setEvalSubmittedDate(e.target.value)}
              className="w-full rounded-[8px] border border-[#CBD5E1] bg-[#F6F8FC] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2.5 rounded-[8px] bg-[#101B35] hover:bg-[#2457C5] text-white text-sm font-bold transition-colors"
          >
            Evaluate
          </button>
        </div>

        {evalError && <div className="text-xs text-[#B91C1C] font-medium">{evalError}</div>}

        {evalResult && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
            <div className="rounded-[8px] bg-[#F6F8FC] border border-[#DCE4F2] p-3">
              <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Effective Department</div>
              <div className="text-sm font-bold text-[#101B35] mt-0.5">
                {evalResult.departmentId} — {evalResult.departmentName}
              </div>
            </div>
            <div className="rounded-[8px] bg-[#F6F8FC] border border-[#DCE4F2] p-3">
              <div className="text-[11px] uppercase tracking-wider text-[#64748B]">SLA / Due Date</div>
              <div className="text-sm font-bold text-[#2457C5] mt-0.5">
                {evalResult.slaDays} days • Due {evalResult.dueDate}
              </div>
            </div>
            <div className="rounded-[8px] bg-[#F6F8FC] border border-[#DCE4F2] p-3">
              <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Human Review / Identity Masking</div>
              <div className="text-sm font-bold text-[#101B35] mt-0.5">
                Human Review: {evalResult.humanReviewRequired ? 'Yes' : 'No'} • Identity Hidden: {evalResult.identityHiding ? 'Yes' : 'No'}
              </div>
            </div>
            <div className="rounded-[8px] bg-[#F6F8FC] border border-[#DCE4F2] p-3">
              <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Evidence Mode / Escalation</div>
              <div className="text-sm font-bold text-[#101B35] mt-0.5">
                {evalResult.evidenceMode || 'STANDARD'} • {evalResult.escalationHours || '24|12h'}
              </div>
            </div>
          </div>
        )}
      </form>

      {/* Policy Version Log */}
      <div className="bg-white border border-[#DCE4F2] rounded-[12px] p-5 space-y-3 shadow-sm">
        <h2 className="text-base font-bold text-[#101B35]" style={{ fontFamily: "'Manrope', sans-serif" }}>
          Policy Version Log
        </h2>
        <div className="divide-y divide-[#EEF2F8] text-xs">
          {labLogs.map((log) => (
            <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded font-bold ${
                    log.outcome === 'ACTIVATED'
                      ? 'bg-[#ECFDF5] text-[#065F46]'
                      : 'bg-[#FEF2F2] text-[#991B1B]'
                  }`}
                >
                  {log.outcome}
                </span>
                <span className="font-semibold text-[#101B35]">{log.action}</span>
                <span className="text-[#475569]">— {log.detail}</span>
              </div>
              <span className="font-mono text-[#64748B]">{log.timestamp}</span>
            </div>
          ))}
          {auditEvents.slice(0, 8).map((ev) => (
            <div key={ev.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#EFF5FD] text-[#2457C5] font-bold">
                  {ev.action}
                </span>
                <span className="font-mono font-semibold text-[#101B35]">{ev.versionId}</span>
                <span className="text-[#475569]">by {ev.actorId}</span>
              </div>
              <span className="font-mono text-[#64748B]">
                {new Date(ev.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
          {labLogs.length === 0 && auditEvents.length === 0 && (
            <div className="py-3 text-[#64748B]">
              No activation or rejection tests executed yet. Use the controls above to log events.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
