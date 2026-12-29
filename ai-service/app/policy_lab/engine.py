from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

_DEFAULT_UPDATES_DIR = Path(r"C:\Users\Admin\Desktop\HackFusion_Policy_Updates")
_V1_DATA_DIR = Path(__file__).resolve().parents[2] / "data"
_PERSIST_LOG_PATH = _V1_DATA_DIR / "policy_version_log.jsonl"

_REQUIRED_DEPT_COLS = {"department_id", "department_name"}
_REQUIRED_CAT_COLS = {
    "category_id",
    "category",
    "subcategory",
    "responsible_department_id",
    "sla_days",
    "sensitive",
    "identity_hiding",
    "default_priority",
    "auto_resolution_allowed",
}
_REQUIRED_LOCAL_COLS = {"category_id", "taluka", "department_id", "sla_days", "require_review"}
_REQUIRED_FIELD_COLS = {"field_id", "prompt", "type", "constraint"}

_VALID_FIELD_TYPES = {"text", "integer", "boolean", "enum"}
_VALID_EVIDENCE_MODES = {"before_after", "officer_note"}
_RANGE_RE = re.compile(r"^\s*(-?\d+)\s*\.\.\s*(-?\d+)\s*$")
_DEFAULT_ESCALATION = (24, 12)


def get_updates_dir() -> Path:
    custom = os.getenv("HACKFUSION_POLICY_UPDATES_DIR", "").strip()
    return Path(custom) if custom else _DEFAULT_UPDATES_DIR


def _parse_csv_text(raw: str) -> Tuple[List[str], List[Tuple[int, Dict[str, str]]]]:
    text = raw.lstrip("\ufeff")
    reader = csv.DictReader(io.StringIO(text))
    headers = [h.strip() for h in (reader.fieldnames or []) if h is not None]
    rows: List[Tuple[int, Dict[str, str]]] = []
    for idx, row in enumerate(reader, start=2):
        cleaned = {(k or "").strip(): (v or "").strip() for k, v in row.items() if k is not None}
        if any(cleaned.values()):
            rows.append((idx, cleaned))
    return headers, rows


def _parse_strict_bool(value: str) -> Optional[bool]:
    norm = (value or "").strip().lower()
    if norm == "true":
        return True
    if norm == "false":
        return False
    return None


def _parse_escalation_hours(raw: str) -> Optional[Tuple[int, int]]:
    s = (raw or "").strip()
    if not s:
        return _DEFAULT_ESCALATION
    parts = [p.strip() for p in s.split("|")]
    if len(parts) != 2:
        return None
    try:
        sup, sen = int(parts[0]), int(parts[1])
    except ValueError:
        return None
    if sup <= 0 or sen <= 0:
        return None
    return (sup, sen)


@dataclass(frozen=True)
class FieldSpec:
    field_id: str
    prompt: str
    field_type: str
    constraint: str
    int_min: Optional[int] = None
    int_max: Optional[int] = None
    enum_choices: Tuple[str, ...] = ()

    def validate_answer(self, present: bool, value: Any) -> Optional[str]:
        if not present or value is None:
            return "missing"
        if self.field_type == "text":
            if not isinstance(value, str) or not value.strip():
                return "invalid: expected non-empty text"
            return None
        if self.field_type == "integer":
            if isinstance(value, bool) or not isinstance(value, int):
                return "invalid: expected whole JSON integer"
            if self.int_min is not None and value < self.int_min:
                return f"invalid: value {value} below minimum {self.int_min}"
            if self.int_max is not None and value > self.int_max:
                return f"invalid: value {value} above maximum {self.int_max}"
            return None
        if self.field_type == "boolean":
            if not isinstance(value, bool):
                return "invalid: expected JSON boolean true/false"
            return None
        if self.field_type == "enum":
            if not isinstance(value, str) or value not in self.enum_choices:
                return f"invalid: expected one of {'|'.join(self.enum_choices)}"
            return None
        return "invalid: unsupported field type"


@dataclass
class PolicySnapshot:
    version: str
    checksum: str
    activated_at: str
    departments: Dict[str, Dict[str, Any]]
    categories: Dict[str, Dict[str, Any]]
    local_rules: Dict[Tuple[str, str], Dict[str, Any]]
    fields: Dict[str, FieldSpec]
    has_evidence_mode: bool = False
    has_escalation_hours: bool = False

    def summary(self) -> Dict[str, Any]:
        return {
            "version": self.version,
            "checksum": self.checksum[:16],
            "activatedAt": self.activated_at,
            "departmentsCount": len(self.departments),
            "categoriesCount": len(self.categories),
            "localRulesCount": len(self.local_rules),
            "fieldsCount": len(self.fields),
            "hasEvidenceMode": self.has_evidence_mode,
            "hasEscalationHours": self.has_escalation_hours,
        }


def validate_and_build_snapshot(
    version: str,
    *,
    dept_csv: str,
    cat_csv: str,
    local_csv: Optional[str] = None,
    fields_csv: Optional[str] = None,
) -> Tuple[Optional[PolicySnapshot], List[Dict[str, Any]]]:
    """
    Atomically validates all 4 HackFusion policy CSVs.
    Returns (snapshot, []) when valid, or (None, [errors...]) when rejected.
    Each error includes file, row, key/id, and human-readable cause (zero citizen PII).
    """
    errors: List[Dict[str, Any]] = []

    def add_err(filename: str, row_num: Optional[int], key: Optional[str], cause: str) -> None:
        errors.append({"file": filename, "row": row_num, "id": key, "cause": cause})

    # 1. departments
    d_headers, d_rows = _parse_csv_text(dept_csv)
    missing_d = sorted(_REQUIRED_DEPT_COLS - set(d_headers))
    if missing_d:
        add_err("department_directory.csv", 1, None, f"Missing required columns: {', '.join(missing_d)}")
    departments: Dict[str, Dict[str, Any]] = {}
    for row_num, r in d_rows:
        did = r.get("department_id", "")
        if not did:
            add_err("department_directory.csv", row_num, None, "Empty department_id")
            continue
        if did in departments:
            add_err("department_directory.csv", row_num, did, f"Duplicate department_id '{did}'")
            continue
        name = r.get("department_name", "")
        if not name:
            add_err("department_directory.csv", row_num, did, "Empty department_name")
        departments[did] = {
            "department_id": did,
            "department_name": name,
            "service_scope": r.get("service_scope", ""),
            "jurisdiction_type": r.get("jurisdiction_type", ""),
            "contact_email_demo": r.get("contact_email_demo", ""),
            "mock_webhook_id": r.get("mock_webhook_id", ""),
            "is_real_contact": _parse_strict_bool(r.get("is_real_contact", "False")) or False,
            "default_duty_officer": f"{name} - Duty Officer (Demo)" if name else f"{did} - Duty Officer (Demo)",
        }

    # 2. fields (optional for V1)
    fields: Dict[str, FieldSpec] = {}
    if fields_csv is not None and fields_csv.strip():
        f_headers, f_rows = _parse_csv_text(fields_csv)
        missing_f = sorted(_REQUIRED_FIELD_COLS - set(f_headers))
        if missing_f:
            add_err("fields.csv", 1, None, f"Missing required columns: {', '.join(missing_f)}")
        for row_num, r in f_rows:
            fid = r.get("field_id", "")
            ftype = r.get("type", "").lower()
            constraint = r.get("constraint", "")
            if not fid:
                add_err("fields.csv", row_num, None, "Empty field_id")
                continue
            if fid in fields:
                add_err("fields.csv", row_num, fid, f"Duplicate field_id '{fid}'")
                continue
            if ftype not in _VALID_FIELD_TYPES:
                add_err("fields.csv", row_num, fid, f"Invalid field type '{ftype}' (allowed: text|integer|boolean|enum)")
                continue
            int_min = int_max = None
            choices: Tuple[str, ...] = ()
            if ftype == "integer":
                m = _RANGE_RE.match(constraint)
                if not m:
                    add_err("fields.csv", row_num, fid, f"Invalid integer range constraint '{constraint}' (expected a..b)")
                    continue
                int_min, int_max = int(m.group(1)), int(m.group(2))
                if int_min > int_max:
                    add_err("fields.csv", row_num, fid, f"Integer range min ({int_min}) > max ({int_max})")
                    continue
            elif ftype == "enum":
                choices = tuple(c.strip() for c in constraint.split("|") if c.strip())
                if not choices:
                    add_err("fields.csv", row_num, fid, "Enum field must list at least one choice separated by '|'")
                    continue
            fields[fid] = FieldSpec(
                field_id=fid,
                prompt=r.get("prompt", fid),
                field_type=ftype,
                constraint=constraint,
                int_min=int_min,
                int_max=int_max,
                enum_choices=choices,
            )

    # 3. grievance_category_master
    c_headers, c_rows = _parse_csv_text(cat_csv)
    missing_c = sorted(_REQUIRED_CAT_COLS - set(c_headers))
    if missing_c:
        add_err("grievance_category_master.csv", 1, None, f"Missing required columns: {', '.join(missing_c)}")
    has_evidence_mode = "evidence_mode" in c_headers
    has_escalation_hours = "escalation_hours" in c_headers
    categories: Dict[str, Dict[str, Any]] = {}

    for row_num, r in c_rows:
        cid = r.get("category_id", "")
        if not cid:
            add_err("grievance_category_master.csv", row_num, None, "Empty category_id")
            continue
        if cid in categories:
            add_err(
                "grievance_category_master.csv",
                row_num,
                cid,
                f"Duplicate category_id '{cid}' (already defined earlier in master sheet)",
            )
            continue

        dept_id = r.get("responsible_department_id", "")
        if dept_id not in departments:
            add_err(
                "grievance_category_master.csv",
                row_num,
                cid,
                f"Unknown responsible_department_id '{dept_id}' (not found in department_directory.csv)",
            )

        try:
            sla_days = int(r.get("sla_days", ""))
            if sla_days <= 0:
                add_err("grievance_category_master.csv", row_num, cid, f"Nonpositive sla_days '{sla_days}' (must be >= 1)")
        except ValueError:
            sla_days = 0
            add_err("grievance_category_master.csv", row_num, cid, f"Invalid integer sla_days '{r.get('sla_days', '')}'")

        sensitive = _parse_strict_bool(r.get("sensitive", ""))
        identity_hiding = _parse_strict_bool(r.get("identity_hiding", ""))
        auto_res = _parse_strict_bool(r.get("auto_resolution_allowed", ""))
        if sensitive is None:
            add_err("grievance_category_master.csv", row_num, cid, f"Invalid boolean sensitive='{r.get('sensitive', '')}'")
        if identity_hiding is None:
            add_err("grievance_category_master.csv", row_num, cid, f"Invalid boolean identity_hiding='{r.get('identity_hiding', '')}'")
        if auto_res is None:
            add_err("grievance_category_master.csv", row_num, cid, f"Invalid boolean auto_resolution_allowed='{r.get('auto_resolution_allowed', '')}'")

        # Critical safeguard: protected category can NEVER allow auto-resolution/auto-closure
        if (sensitive is True or identity_hiding is True) and auto_res is True:
            add_err(
                "grievance_category_master.csv",
                row_num,
                cid,
                f"Unsafe closure policy on protected category '{cid}' (sensitive={sensitive}, identity_hiding={identity_hiding}, auto_resolution_allowed=True is strictly forbidden)",
            )

        req_fields_raw = r.get("required_fields", "")
        req_fields = tuple(f.strip() for f in req_fields_raw.split("|") if f.strip())
        for rf in req_fields:
            if rf not in fields:
                add_err(
                    "grievance_category_master.csv",
                    row_num,
                    cid,
                    f"Unknown required field '{rf}' (not defined in fields.csv)",
                )

        ev_mode = r.get("evidence_mode", "").strip() if has_evidence_mode else ""
        if has_evidence_mode and ev_mode and ev_mode not in _VALID_EVIDENCE_MODES:
            add_err(
                "grievance_category_master.csv",
                row_num,
                cid,
                f"Invalid evidence_mode '{ev_mode}' (allowed: before_after|officer_note)",
            )

        esc_raw = r.get("escalation_hours", "").strip() if has_escalation_hours else ""
        esc_pair = _parse_escalation_hours(esc_raw) if has_escalation_hours else _DEFAULT_ESCALATION
        if has_escalation_hours and esc_pair is None:
            add_err(
                "grievance_category_master.csv",
                row_num,
                cid,
                f"Invalid escalation_hours '{esc_raw}' (expected positive ints 'supervisor|senior')",
            )

        categories[cid] = {
            "category_id": cid,
            "category": r.get("category", ""),
            "subcategory": r.get("subcategory", ""),
            "responsible_department_id": dept_id,
            "responsible_department": r.get("responsible_department", ""),
            "default_assignee": r.get("default_assignee", ""),
            "sla_days": sla_days,
            "sensitive": bool(sensitive),
            "identity_hiding": bool(identity_hiding),
            "default_priority": r.get("default_priority", "MEDIUM").upper(),
            "auto_resolution_allowed": bool(auto_res),
            "policy_note": r.get("policy_note", ""),
            "required_fields": req_fields,
            "evidence_mode": ev_mode or "original_rules",
            "escalation_hours": esc_pair or _DEFAULT_ESCALATION,
        }

    # 4. local_rules (optional for V1)
    local_rules: Dict[Tuple[str, str], Dict[str, Any]] = {}
    if local_csv is not None and local_csv.strip():
        l_headers, l_rows = _parse_csv_text(local_csv)
        missing_l = sorted(_REQUIRED_LOCAL_COLS - set(l_headers))
        if missing_l:
            add_err("local_rules.csv", 1, None, f"Missing required columns: {', '.join(missing_l)}")
        for row_num, r in l_rows:
            cid = r.get("category_id", "")
            taluka = r.get("taluka", "")
            key = (cid, taluka)
            key_str = f"{cid}:{taluka}"
            if not cid or not taluka:
                add_err("local_rules.csv", row_num, key_str, "Empty category_id or taluka")
                continue
            if key in local_rules:
                add_err("local_rules.csv", row_num, key_str, f"Duplicate local rule for ({cid}, {taluka})")
                continue
            if cid not in categories:
                add_err("local_rules.csv", row_num, key_str, f"Unknown category_id '{cid}' in local_rules.csv")
            did = r.get("department_id", "")
            if did not in departments:
                add_err("local_rules.csv", row_num, key_str, f"Unknown department_id '{did}' in local_rules.csv")
            try:
                l_sla = int(r.get("sla_days", ""))
                if l_sla <= 0:
                    add_err("local_rules.csv", row_num, key_str, f"Nonpositive sla_days '{l_sla}' in local_rules.csv")
            except ValueError:
                l_sla = 0
                add_err("local_rules.csv", row_num, key_str, f"Invalid integer sla_days '{r.get('sla_days', '')}'")
            req_rev = _parse_strict_bool(r.get("require_review", ""))
            if req_rev is None:
                add_err("local_rules.csv", row_num, key_str, f"Invalid boolean require_review='{r.get('require_review', '')}'")
            local_rules[key] = {
                "category_id": cid,
                "taluka": taluka,
                "department_id": did,
                "sla_days": l_sla,
                "require_review": bool(req_rev),
            }

    if errors:
        return None, errors

    checksum_payload = "\n".join([version, dept_csv, cat_csv, local_csv or "", fields_csv or ""]).encode("utf-8")
    digest = hashlib.sha256(checksum_payload).hexdigest()
    snap = PolicySnapshot(
        version=version,
        checksum=digest,
        activated_at=datetime.now(timezone.utc).isoformat(),
        departments=departments,
        categories=categories,
        local_rules=local_rules,
        fields=fields,
        has_evidence_mode=has_evidence_mode,
        has_escalation_hours=has_escalation_hours,
    )
    return snap, []


def evaluate_policy_case(
    snapshot: PolicySnapshot,
    *,
    category_id: str,
    taluka: str,
    submitted_on: str,
    answers_json: Any = None,
    reference_date: str = "2026-12-29",
    escalation_level: int = 0,
    triggers_count: int = 0,
) -> Dict[str, Any]:
    cid = (category_id or "").strip()
    tal = (taluka or "").strip()
    master = snapshot.categories.get(cid)
    if master is None:
        return {
            "policyVersion": snapshot.version,
            "error": f"Unknown category_id '{cid}' in {snapshot.version}",
            "humanReviewRequired": True,
            "autoClosePermitted": False,
        }

    local_rule = snapshot.local_rules.get((cid, tal))
    if local_rule:
        eff_dept_id = local_rule["department_id"]
        eff_sla_days = int(local_rule["sla_days"])
        local_req_review = bool(local_rule["require_review"])
        rule_source = f"LOCAL_RULE({cid},{tal})"
        dept = snapshot.departments.get(eff_dept_id, {})
        eff_owner = dept.get("default_duty_officer") or f"{eff_dept_id} - Duty Officer (Demo)"
    else:
        eff_dept_id = master["responsible_department_id"]
        eff_sla_days = int(master["sla_days"])
        local_req_review = False
        rule_source = "CATEGORY_MASTER_DEFAULT"
        dept = snapshot.departments.get(eff_dept_id, {})
        eff_owner = master.get("default_assignee") or dept.get("default_duty_officer") or ""

    sensitive = bool(master["sensitive"])
    identity_hiding = bool(master["identity_hiding"])
    identity_protected = sensitive or identity_hiding
    # Local rule False CANNOT remove master protections
    human_review_required = (
        sensitive
        or identity_hiding
        or (not master["auto_resolution_allowed"])
        or local_req_review
    )

    try:
        sub_date = date.fromisoformat(str(submitted_on).strip())
    except ValueError:
        sub_date = date.fromisoformat(reference_date)
    due_date = sub_date + timedelta(days=eff_sla_days)
    ref_date = date.fromisoformat(reference_date)
    is_overdue = ref_date > due_date
    days_overdue = max(0, (ref_date - due_date).days)

    # Parse answers_json strictly
    answers: Dict[str, Any] = {}
    answers_parse_error: Optional[str] = None
    if answers_json is not None and answers_json != "":
        if isinstance(answers_json, str):
            try:
                parsed = json.loads(answers_json)
                if isinstance(parsed, dict):
                    answers = parsed
                else:
                    answers_parse_error = "answers_json must be a JSON object"
            except json.JSONDecodeError as exc:
                answers_parse_error = f"Invalid JSON: {exc.msg}"
        elif isinstance(answers_json, dict):
            answers = answers_json
        else:
            answers_parse_error = "answers_json must be a JSON object"

    missing_fields: List[Dict[str, str]] = []
    invalid_fields: List[Dict[str, str]] = []
    for fid in master["required_fields"]:
        spec = snapshot.fields.get(fid)
        if not spec:
            continue
        if answers_parse_error:
            invalid_fields.append({"fieldId": fid, "prompt": spec.prompt, "reason": answers_parse_error})
            continue
        issue = spec.validate_answer(fid in answers, answers.get(fid))
        if issue == "missing":
            missing_fields.append({"fieldId": fid, "prompt": spec.prompt, "type": spec.field_type, "constraint": spec.constraint})
        elif issue is not None:
            invalid_fields.append({"fieldId": fid, "prompt": spec.prompt, "reason": issue, "constraint": spec.constraint})

    sup_h, sen_h = master["escalation_hours"]
    esc_levels = [
        {"level": 0, "role": "Assigned Duty Officer", "windowHours": None},
        {"level": 1, "role": "Supervisor", "windowHours": sup_h},
        {"level": 2, "role": "Senior Officer (Top Level)", "windowHours": sen_h},
    ]
    bounded_level = max(0, min(2, escalation_level))
    human_intervention_flag = bounded_level >= 2 and (is_overdue or triggers_count > 0)

    return {
        "policyVersion": snapshot.version,
        "categoryId": cid,
        "category": master["category"],
        "subcategory": master["subcategory"],
        "taluka": tal,
        "submittedOn": sub_date.isoformat(),
        "effectiveDepartmentId": eff_dept_id,
        "effectiveDepartmentName": dept.get("department_name", eff_dept_id),
        "mockWebhookId": dept.get("mock_webhook_id", ""),
        "effectiveOwner": "[IDENTITY_MASKED_PROTECTED]" if identity_protected else eff_owner,
        "effectiveOwnerRawRedacted": identity_protected,
        "effectiveSlaDays": eff_sla_days,
        "dueDate": due_date.isoformat(),
        "isOverdue": is_overdue,
        "daysOverdue": days_overdue,
        "ruleSource": rule_source,
        "localRuleMatched": local_rule is not None,
        "sensitive": sensitive,
        "identityHiding": identity_hiding,
        "identityProtected": identity_protected,
        "autoResolutionAllowed": bool(master["auto_resolution_allowed"]),
        "autoClosePermitted": False,  # Eligibility alone never closes a case
        "humanReviewRequired": human_review_required,
        "evidenceMode": master["evidence_mode"],
        "requiredFields": list(master["required_fields"]),
        "missingFields": missing_fields,
        "invalidFields": invalid_fields,
        "escalationHours": f"{sup_h}|{sen_h}",
        "escalationLevel": bounded_level,
        "escalationRole": esc_levels[bounded_level]["role"],
        "humanInterventionFlag": human_intervention_flag,
        "escalationLevels": esc_levels,
        "triggersCount": triggers_count,
        "agePreservedFrom": sub_date.isoformat(),
    }


@dataclass
class OpenDemoCase:
    case_id: str
    title: str
    category_id: str
    taluka: str
    locality: str
    submitted_on: str
    answers_json: Dict[str, Any] = field(default_factory=dict)
    reporter_label: str = "Citizen (Demo)"
    escalation_level: int = 0
    seen_triggers: List[str] = field(default_factory=list)
    history: List[Dict[str, Any]] = field(default_factory=list)
    last_eval: Optional[Dict[str, Any]] = None


class PolicyUpdateLabManager:
    def __init__(self) -> None:
        self.active_snapshot: PolicySnapshot = self._load_v1_snapshot()
        self.version_log: List[Dict[str, Any]] = []
        self._activated_checksums: Dict[str, str] = {self.active_snapshot.checksum: self.active_snapshot.version}
        self.open_cases: Dict[str, OpenDemoCase] = {}
        self._seed_demo_open_cases()
        self._log_event("ACTIVATED", "V1", self.active_snapshot.checksum, [], "Loaded original V1 baseline (3 CSVs, 800 history rows retained).")
        self._reevaluate_all_open_cases(record_diff=False)

    def _load_v1_snapshot(self) -> PolicySnapshot:
        dept_csv = (_V1_DATA_DIR / "department_directory.csv").read_text(encoding="utf-8-sig")
        cat_csv = (_V1_DATA_DIR / "grievance_category_master.csv").read_text(encoding="utf-8-sig")
        snap, errs = validate_and_build_snapshot("V1", dept_csv=dept_csv, cat_csv=cat_csv)
        if snap is None:
            raise RuntimeError(f"Failed to load baseline V1 policy CSVs: {errs}")
        return snap

    def _seed_demo_open_cases(self) -> None:
        self.open_cases["GRV-OPEN-C001"] = OpenDemoCase(
            case_id="GRV-OPEN-C001",
            title="Severe potholes near Nanded Main Chowk",
            category_id="C001",
            taluka="Nanded",
            locality="Vazirabad",
            submitted_on="2026-12-26",
            answers_json={"landmark": "Main Chowk Bus Stand"},
            reporter_label="Citizen-Ramesh-Demo",
        )
        self.open_cases["GRV-OPEN-C017"] = OpenDemoCase(
            case_id="GRV-OPEN-C017",
            title="Confidential women-safety support request",
            category_id="C017",
            taluka="Nanded",
            locality="Taroda",
            submitted_on="2026-12-28",
            answers_json={},
            reporter_label="Protected-Citizen-Demo",
        )

    def _log_event(self, event_type: str, version: str, checksum: str, errors: List[Dict[str, Any]], message: str) -> None:
        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "actor": "POLICY_LAB_GATE",
            "eventType": event_type,
            "version": version,
            "activeVersionAfter": self.active_snapshot.version,
            "checksum": checksum[:16] if checksum else None,
            "errorCount": len(errors),
            "errors": errors[:10],
            "message": message,
        }
        self.version_log.insert(0, entry)
        self.version_log = self.version_log[:100]
        try:
            if os.getenv("NIRIKSHAN_DISABLE_TRACE_PERSIST", "").lower() != "true":
                _PERSIST_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
                with _PERSIST_LOG_PATH.open("a", encoding="utf-8") as fh:
                    fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except Exception:
            pass

    def _diff_eval(self, before: Optional[Dict[str, Any]], after: Dict[str, Any]) -> Dict[str, Any]:
        if not before:
            return {}
        watched = (
            "effectiveDepartmentId",
            "effectiveOwner",
            "effectiveSlaDays",
            "dueDate",
            "humanReviewRequired",
            "evidenceMode",
            "escalationHours",
            "ruleSource",
        )
        changes: Dict[str, Dict[str, Any]] = {}
        for k in watched:
            if before.get(k) != after.get(k):
                changes[k] = {"before": before.get(k), "after": after.get(k)}
        before_miss = [m["fieldId"] for m in before.get("missingFields", [])]
        after_miss = [m["fieldId"] for m in after.get("missingFields", [])]
        if before_miss != after_miss:
            changes["missingFields"] = {"before": before_miss, "after": after_miss}
        return changes

    def _reevaluate_all_open_cases(self, record_diff: bool = True) -> List[Dict[str, Any]]:
        diffs: List[Dict[str, Any]] = []
        for case in self.open_cases.values():
            before = case.last_eval
            after = evaluate_policy_case(
                self.active_snapshot,
                category_id=case.category_id,
                taluka=case.taluka,
                submitted_on=case.submitted_on,
                answers_json=case.answers_json,
                escalation_level=case.escalation_level,
                triggers_count=len(case.seen_triggers),
            )
            diff = self._diff_eval(before, after) if record_diff else {}
            if record_diff and diff:
                case.history.append({
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "fromVersion": before.get("policyVersion") if before else None,
                    "toVersion": self.active_snapshot.version,
                    "changes": diff,
                })
            case.last_eval = after
            diffs.append({"caseId": case.case_id, "changes": diff, "evaluation": after})
        return diffs

    def _load_folder_files(self, folder: Path) -> Tuple[str, str, Optional[str], Optional[str]]:
        dept_csv = (folder / "department_directory.csv").read_text(encoding="utf-8-sig")
        cat_csv = (folder / "grievance_category_master.csv").read_text(encoding="utf-8-sig")
        local_path = folder / "local_rules.csv"
        fields_path = folder / "fields.csv"
        local_csv = local_path.read_text(encoding="utf-8-sig") if local_path.is_file() else None
        fields_csv = fields_path.read_text(encoding="utf-8-sig") if fields_path.is_file() else None
        return dept_csv, cat_csv, local_csv, fields_csv

    def activate_bundle(
        self,
        version: str,
        *,
        dept_csv: str,
        cat_csv: str,
        local_csv: Optional[str] = None,
        fields_csv: Optional[str] = None,
    ) -> Dict[str, Any]:
        checksum = hashlib.sha256(
            "\n".join([version, dept_csv, cat_csv, local_csv or "", fields_csv or ""]).encode("utf-8")
        ).hexdigest()
        # Idempotent repeat import check
        if self.active_snapshot.checksum == checksum:
            msg = f"Repeat import of {version} skipped (identical checksum); zero duplicate work orders or records created."
            self._log_event("DUPLICATE_SKIPPED", version, checksum, [], msg)
            return {
                "status": "DUPLICATE_SKIPPED",
                "activeVersion": self.active_snapshot.version,
                "message": msg,
                "snapshot": self.active_snapshot.summary(),
                "errors": [],
                "reevaluatedCases": self.list_open_cases(),
            }

        snap, errors = validate_and_build_snapshot(
            version, dept_csv=dept_csv, cat_csv=cat_csv, local_csv=local_csv, fields_csv=fields_csv
        )
        if snap is None:
            msg = f"Rejected {version} atomically ({len(errors)} validation error(s)). Active version remains {self.active_snapshot.version}."
            self._log_event("REJECTED", version, checksum, errors, msg)
            return {
                "status": "REJECTED",
                "activeVersion": self.active_snapshot.version,
                "message": msg,
                "errors": errors,
                "snapshot": self.active_snapshot.summary(),
                "reevaluatedCases": self.list_open_cases(),
            }

        prev_version = self.active_snapshot.version
        self.active_snapshot = snap
        self._activated_checksums[checksum] = version
        diffs = self._reevaluate_all_open_cases(record_diff=True)
        msg = f"Activated {version} atomically (replaced {prev_version}). Re-evaluated {len(diffs)} open case(s); original 800 history rows preserved."
        self._log_event("ACTIVATED", version, checksum, [], msg)
        return {
            "status": "ACTIVATED",
            "previousVersion": prev_version,
            "activeVersion": version,
            "message": msg,
            "snapshot": snap.summary(),
            "errors": [],
            "reevaluatedCases": self.list_open_cases(),
            "diffs": diffs,
        }

    def activate_preset(self, version: str) -> Dict[str, Any]:
        norm = version.strip().upper()
        if norm == "V1":
            dept_csv = (_V1_DATA_DIR / "department_directory.csv").read_text(encoding="utf-8-sig")
            cat_csv = (_V1_DATA_DIR / "grievance_category_master.csv").read_text(encoding="utf-8-sig")
            return self.activate_bundle("V1", dept_csv=dept_csv, cat_csv=cat_csv)

        if norm not in {"V2", "V3", "V4"}:
            return {"status": "REJECTED", "activeVersion": self.active_snapshot.version, "message": f"Unknown version '{version}'", "errors": []}

        folder = get_updates_dir() / norm
        if not folder.is_dir():
            return {"status": "REJECTED", "activeVersion": self.active_snapshot.version, "message": f"Policy folder not found: {folder}", "errors": []}

        dept_csv, cat_csv, local_csv, fields_csv = self._load_folder_files(folder)
        return self.activate_bundle(norm, dept_csv=dept_csv, cat_csv=cat_csv, local_csv=local_csv, fields_csv=fields_csv)

    def test_invalid_v3(self, scenario: str) -> Dict[str, Any]:
        allowed = {"duplicate_id", "unknown_department", "unknown_field", "unsafe_closure"}
        name = scenario.strip().lower().replace(".csv", "")
        if name not in allowed:
            return {"status": "ERROR", "message": f"Unknown scenario '{scenario}'. Allowed: {sorted(allowed)}"}

        base = get_updates_dir()
        v3_folder = base / "V3"
        bad_file = base / "invalid_V3" / f"{name}.csv"
        if not v3_folder.is_dir() or not bad_file.is_file():
            return {"status": "ERROR", "message": f"Missing supplied test file: {bad_file}"}

        dept_csv, _good_cat, local_csv, fields_csv = self._load_folder_files(v3_folder)
        bad_cat_csv = bad_file.read_text(encoding="utf-8-sig")
        return self.activate_bundle(
            f"V3-INVALID-{name}",
            dept_csv=dept_csv,
            cat_csv=bad_cat_csv,
            local_csv=local_csv,
            fields_csv=fields_csv,
        )

    def trigger_escalation(self, case_id: str, trigger_id: str, reason: str) -> Dict[str, Any]:
        case = self.open_cases.get(case_id)
        if case is None:
            return {"status": "NOT_FOUND", "message": f"Open case '{case_id}' not found"}
        if trigger_id in case.seen_triggers:
            return {
                "status": "TRIGGER_ALREADY_COUNTED",
                "message": f"Trigger '{trigger_id}' already counted once; escalation level unchanged.",
                "case": self._serialize_case(case),
            }
        case.seen_triggers.append(trigger_id)
        if case.escalation_level < 2:
            case.escalation_level += 1
        case.last_eval = evaluate_policy_case(
            self.active_snapshot,
            category_id=case.category_id,
            taluka=case.taluka,
            submitted_on=case.submitted_on,
            answers_json=case.answers_json,
            escalation_level=case.escalation_level,
            triggers_count=len(case.seen_triggers),
        )
        case.history.append({
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "event": "ESCALATION_TRIGGERED",
            "triggerId": trigger_id,
            "reason": reason,
            "newLevel": case.escalation_level,
            "role": case.last_eval["escalationRole"],
        })
        return {"status": "ESCALATED", "case": self._serialize_case(case)}

    def _serialize_case(self, case: OpenDemoCase) -> Dict[str, Any]:
        ev = case.last_eval or evaluate_policy_case(
            self.active_snapshot,
            category_id=case.category_id,
            taluka=case.taluka,
            submitted_on=case.submitted_on,
            answers_json=case.answers_json,
            escalation_level=case.escalation_level,
            triggers_count=len(case.seen_triggers),
        )
        protected = bool(ev.get("identityProtected"))
        return {
            "caseId": case.case_id,
            "title": "[CONFIDENTIAL_SUMMARY_PROTECTED]" if protected else case.title,
            "reporterLabel": "[IDENTITY_MASKED]" if protected else case.reporter_label,
            "categoryId": case.category_id,
            "taluka": case.taluka,
            "locality": case.locality,
            "submittedOn": case.submitted_on,
            "answersJson": {} if protected else case.answers_json,
            "evaluation": ev,
            "history": case.history[-10:],
        }

    def list_open_cases(self) -> List[Dict[str, Any]]:
        return [self._serialize_case(c) for c in self.open_cases.values()]

    def status(self) -> Dict[str, Any]:
        base = get_updates_dir()
        available_presets = ["V1"] + [v for v in ("V2", "V3", "V4") if (base / v).is_dir()]
        invalid_scenarios = [
            name for name in ("duplicate_id", "unknown_department", "unknown_field", "unsafe_closure")
            if (base / "invalid_V3" / f"{name}.csv").is_file()
        ]
        return {
            "activeVersion": self.active_snapshot.version,
            "snapshot": self.active_snapshot.summary(),
            "updatesDir": str(base),
            "availablePresets": available_presets,
            "invalidScenarios": invalid_scenarios,
            "openCases": self.list_open_cases(),
            "versionLog": self.version_log[:30],
            "talukas": sorted({k[1] for k in self.active_snapshot.local_rules.keys()}) or ["Nanded"],
            "categories": [
                {
                    "categoryId": c["category_id"],
                    "category": c["category"],
                    "subcategory": c["subcategory"],
                    "departmentId": c["responsible_department_id"],
                    "slaDays": c["sla_days"],
                    "sensitive": c["sensitive"],
                    "identityHiding": c["identity_hiding"],
                    "autoResolutionAllowed": c["auto_resolution_allowed"],
                    "requiredFields": list(c["required_fields"]),
                    "evidenceMode": c["evidence_mode"],
                    "escalationHours": f"{c['escalation_hours'][0]}|{c['escalation_hours'][1]}",
                }
                for c in sorted(self.active_snapshot.categories.values(), key=lambda x: x["category_id"])
            ],
        }


POLICY_LAB = PolicyUpdateLabManager()
