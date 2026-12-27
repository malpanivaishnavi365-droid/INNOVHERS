import csv
import os
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional


@dataclass(frozen=True)
class CategoryMasterRule:
    category: str
    subcategory: str
    responsible_department: str
    default_assignee: str
    sla_days: int
    sensitive_flag: bool
    identity_hiding_flag: bool
    priority: str
    auto_resolution_eligible: bool
    category_id: str = ""
    responsible_department_id: str = ""
    policy_note: str = ""


@dataclass(frozen=True)
class DepartmentEntry:
    department_id: str
    department_name: str
    category: str
    contact_channel_mock: str


_BASE_DATA_DIR = Path(__file__).resolve().parents[2] / "data"

# Approved NIRIKSHAN MPLADS + Grievance domain categories when external CSV is absent
_BUILTIN_ALLOWED_CATEGORIES = {
    "DRINKING_WATER",
    "ROADS",
    "EDUCATION",
    "HEALTH",
    "ENERGY",
    "COMMUNITY_BUILDINGS",
    "IRRIGATION_DRAINAGE",
    "SANITATION",
    "ANIMAL_HUSBANDRY",
    "AGRICULTURE",
    "ENVIRONMENT",
    "SPORTS_PARKS",
    "OTHER",
}


def _parse_bool(val: Optional[str]) -> bool:
    return str(val or "").strip().lower() in {"1", "true", "yes", "y"}


def _resolve_path(env_key: str, default_filename: str) -> Path:
    custom = os.getenv(env_key, "").strip()
    return Path(custom) if custom else (_BASE_DATA_DIR / default_filename)


class HackFusionDatasetRegistry:
    """
    Loads authoritative HackFusion CSV datasets when supplied on disk:
    - grievance_category_master.csv
    - mock_grievance_history.csv
    - department_directory.csv
    Never fabricates official records when files are absent.
    """

    def __init__(self) -> None:
        self.category_rules: Dict[str, CategoryMasterRule] = {}
        self.category_rows: List[CategoryMasterRule] = []
        self.category_rules_by_id: Dict[str, CategoryMasterRule] = {}
        self.history_records: List[Dict[str, Any]] = []
        self.departments: Dict[str, DepartmentEntry] = {}
        self.loaded_files: List[str] = []
        self.missing_files: List[str] = []
        self.reload()

    def reload(self) -> None:
        self.category_rules.clear()
        self.category_rows.clear()
        self.category_rules_by_id.clear()
        self.history_records.clear()
        self.departments.clear()
        self.loaded_files.clear()
        self.missing_files.clear()

        cat_path = _resolve_path("GRIEVANCE_CATEGORY_MASTER_PATH", "grievance_category_master.csv")
        if cat_path.is_file():
            with cat_path.open("r", encoding="utf-8-sig", newline="") as f:
                for row in csv.DictReader(f):
                    cat = (row.get("category") or row.get("Category") or "").strip().upper()
                    if not cat:
                        continue
                    cat_id = (row.get("category_id") or "").strip().upper()
                    rule = CategoryMasterRule(
                        category=cat,
                        subcategory=(row.get("subcategory") or row.get("Subcategory") or "General").strip(),
                        responsible_department=(row.get("responsible_department") or row.get("Department") or "District Authority").strip(),
                        default_assignee=(row.get("default_assignee") or "District Reviewer").strip(),
                        sla_days=int(row.get("sla_days") or 7),
                        sensitive_flag=_parse_bool(row.get("sensitive") or row.get("sensitive_flag") or row.get("Sensitive")),
                        identity_hiding_flag=_parse_bool(row.get("identity_hiding") or row.get("identity_hiding_flag") or row.get("Identity_Hiding")),
                        priority=(row.get("default_priority") or row.get("priority") or "MEDIUM").strip().upper(),
                        auto_resolution_eligible=_parse_bool(row.get("auto_resolution_allowed") or row.get("auto_resolution_eligible")),
                        category_id=cat_id,
                        responsible_department_id=(row.get("responsible_department_id") or "").strip().upper(),
                        policy_note=(row.get("policy_note") or "").strip(),
                    )
                    self.category_rows.append(rule)
                    if cat_id:
                        self.category_rules_by_id[cat_id] = rule
                    # Preserve strictest sensitivity/identity-hiding rule if multiple subcategories share a category name
                    existing = self.category_rules.get(cat)
                    if existing is None or (rule.sensitive_flag and not existing.sensitive_flag):
                        self.category_rules[cat] = rule
            self.loaded_files.append(str(cat_path))
        else:
            self.missing_files.append(cat_path.name)

        hist_path = _resolve_path("MOCK_GRIEVANCE_HISTORY_PATH", "mock_grievance_history.csv")
        if hist_path.is_file():
            with hist_path.open("r", encoding="utf-8-sig", newline="") as f:
                for idx, row in enumerate(csv.DictReader(f), start=1):
                    complaint_text = (row.get("complaint_text") or row.get("description") or "").strip()
                    title = (row.get("title") or row.get("summary") or complaint_text[:90] or "Historical Case").strip()
                    taluka = (row.get("broad_location_taluka") or "").strip()
                    locality = (row.get("broad_location_locality") or "").strip()
                    district = (row.get("district") or row.get("taluka") or "").strip()
                    if not district and (taluka or locality):
                        district = f"{taluka} ({locality})" if taluka and locality else (taluka or locality)
                    res_hours = float(row["resolution_hours"]) if row.get("resolution_hours") else None
                    if res_hours is None and row.get("submission_date") and row.get("resolution_date"):
                        try:
                            d1 = date.fromisoformat(row["submission_date"].strip())
                            d2 = date.fromisoformat(row["resolution_date"].strip())
                            res_hours = max(1.0, float((d2 - d1).days * 24))
                        except ValueError:
                            res_hours = None
                    self.history_records.append({
                        "referenceId": (row.get("grievance_id") or row.get("reference_id") or f"HIST-{idx:04d}").strip(),
                        "title": title,
                        "description": complaint_text,
                        "categoryId": (row.get("category_id") or "").strip().upper() or None,
                        "category": (row.get("category") or "OTHER").strip().upper(),
                        "subcategory": (row.get("subcategory") or "").strip() or None,
                        "departmentId": (row.get("department_id") or "").strip().upper() or None,
                        "district": district or None,
                        "resolutionSummary": (row.get("resolution_text") or row.get("resolution_summary") or row.get("resolution") or "").strip() or None,
                        "resolutionHours": res_hours,
                        "status": (row.get("status") or "").strip() or None,
                        "sensitive": _parse_bool(row.get("sensitive")),
                        "identityHiding": _parse_bool(row.get("identity_hiding")),
                        "sourceType": (row.get("data_origin") or "SYNTHETIC_DEMO").strip(),
                        "submissionDate": (row.get("submission_date") or row.get("submitted_at") or "").strip() or None,
                        "locality": locality or None,
                        "taluka": taluka or None,
                    })
            self.loaded_files.append(str(hist_path))
        else:
            self.missing_files.append(hist_path.name)

        dept_path = _resolve_path("DEPARTMENT_DIRECTORY_PATH", "department_directory.csv")
        if dept_path.is_file():
            with dept_path.open("r", encoding="utf-8-sig", newline="") as f:
                for idx, row in enumerate(csv.DictReader(f), start=1):
                    dept_id = (row.get("department_id") or f"DEPT-{idx:03d}").strip().upper()
                    mock_channel = (
                        row.get("mock_webhook_id")
                        or row.get("contact_email_demo")
                        or row.get("mock_contact")
                        or "mock-channel://disabled"
                    ).strip()
                    self.departments[dept_id] = DepartmentEntry(
                        department_id=dept_id,
                        department_name=(row.get("department_name") or row.get("department") or dept_id).strip(),
                        category=(row.get("category") or row.get("service_scope") or "OTHER").strip().upper(),
                        contact_channel_mock=mock_channel,
                    )
            self.loaded_files.append(str(dept_path))
        else:
            self.missing_files.append(dept_path.name)

    def get_rule(self, category: str, subcategory: Optional[str] = None) -> Optional[CategoryMasterRule]:
        norm = (category or "").strip().upper()
        if norm in self.category_rules_by_id:
            return self.category_rules_by_id[norm]
        if subcategory:
            sub_norm = subcategory.strip().lower()
            for r in self.category_rows:
                if r.category == norm and r.subcategory.lower() == sub_norm:
                    return r
        return self.category_rules.get(norm)

    def get_exact_rule(self, category: str, subcategory: str) -> Optional[CategoryMasterRule]:
        """Return one exact category/subcategory row; never collapse sibling policies."""
        category_norm = (category or "").strip().casefold()
        subcategory_norm = (subcategory or "").strip().casefold()
        matches = [
            row for row in self.category_rows
            if row.category.casefold() == category_norm
            and row.subcategory.casefold() == subcategory_norm
        ]
        return matches[0] if len(matches) == 1 else None

    def valid_categories(self) -> set[str]:
        return set(self.category_rules.keys()) | set(_BUILTIN_ALLOWED_CATEGORIES)

    def is_valid_category(self, category: str) -> bool:
        norm = (category or "").strip().upper()
        if norm in self.category_rules_by_id:
            return True
        if self.category_rules:
            return norm in self.category_rules or norm in _BUILTIN_ALLOWED_CATEGORIES
        return norm in _BUILTIN_ALLOWED_CATEGORIES

    def status(self) -> Dict[str, Any]:
        return {
            "categoryRulesCount": len(self.category_rows),
            "historicalRecordsCount": len(self.history_records),
            "departmentsCount": len(self.departments),
            "loadedFiles": self.loaded_files,
            "missingFiles": self.missing_files,
            "dataSourceNote": "Synthetic HackFusion 4.0 demo dataset loaded dynamically when present; missing files reported honestly.",
        }


DATASET_REGISTRY = HackFusionDatasetRegistry()
