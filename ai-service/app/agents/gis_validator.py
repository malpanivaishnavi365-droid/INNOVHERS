import json
import math
import os
import re
import time
import urllib.request
from typing import Any, Dict, List, Optional, Tuple
from app.schemas.agentic import GisValidationResult, LocationFieldStatus, NearbyProjectMatch

# Administrative hierarchy for GIS validation (District -> Block -> Villages)
ADMIN_HIERARCHY: Dict[str, Dict[str, Any]] = {
    "Varanasi": {
        "state": "Uttar Pradesh",
        "aliases": ["varanasi", "banaras", "kashi", "वाराणसी", "बनारस"],
        "blocks": {
            "Pindra": ["baragaon", "pindra", "rampur", "बड़ागांव", "पिंडरा", "रामपुर"],
            "Cholapur": ["cholapur", "चोलापुर"],
            "Harhua": ["harhua", "हरहुआ"],
            "Kashi Vidyapeeth": ["rohania", "रोहनिया"],
            "Sewapuri": ["sewapuri", "सेवापुरी"],
        },
    },
    "Gorakhpur": {
        "state": "Uttar Pradesh",
        "aliases": ["gorakhpur", "गोरखपुर", "गोरखपूर"],
        "blocks": {
            "Pipraich": ["pipraich", "rampur", "पिपराइच", "रामपुर"],
            "Sahjanwa": ["sahjanwa", "सहजनवा"],
            "Campierganj": ["campierganj", "कैंपियरगंज"],
        },
    },
    "Pune": {
        "state": "Maharashtra",
        "aliases": ["pune", "पुणे"],
        "blocks": {
            "Haveli": ["haveli", "wagholi", "हवेली"],
            "Baramati": ["baramati", "बारामती"],
            "Mulshi": ["mulshi", "मुळशी"],
            "Maval": ["khandala", "lonavala", "खंडाळा"],
        },
    },
    "Nashik": {
        "state": "Maharashtra",
        "aliases": ["nashik", "नाशिक"],
        "blocks": {
            "Igatpuri": ["igatpuri", "इगतपुरी"],
            "Sinnar": ["sinnar", "सिन्नर"],
        },
    },
    "Ahilyanagar": {
        "state": "Maharashtra",
        "aliases": ["ahilyanagar", "ahmednagar", "अहमदनगर", "अहिल्यानगर"],
        "blocks": {
            "Rahata": ["shirdi", "pimpalwadi", "शिरडी", "पिंपळवाडी"],
        },
    },
    "Nagpur": {
        "state": "Maharashtra",
        "aliases": ["nagpur", "नागपूर", "नागपुर"],
        "blocks": {
            "Kamptee": ["kamptee", "कामठी"],
            "Hingna": ["hingna", "हिंगणा"],
        },
    },
    "Sambhajinagar": {
        "state": "Maharashtra",
        "aliases": [
            "sambhajinagar",
            "sambhaji nagar",
            "chhatrapati sambhajinagar",
            "aurangabad",
            "संभाजीनगर",
            "संभाजी नगर",
            "छत्रपती संभाजीनगर",
            "औरंगाबाद",
        ],
        "blocks": {
            "Gangapur": ["gangapur", "lasur", "गंगापूर", "लासुर"],
            "Paithan": ["paithan", "पैठण"],
        },
    },
}

STATE_ALIASES: Dict[str, List[str]] = {
    "Maharashtra": ["maharashtra", "महाराष्ट्र"],
    "Uttar Pradesh": ["uttar pradesh", "उत्तर प्रदेश"],
}

_IMPORTED_LOCATIONS_CACHE: Dict[str, Any] = {"ts": 0.0, "rows": []}
_CACHE_TTL_SECONDS = 30.0


def fetch_imported_admin_locations() -> List[Dict[str, Any]]:
    """Fetch read-only administrative master locations from Spring Boot (cached, graceful fallback)."""
    now = time.monotonic()
    if now - _IMPORTED_LOCATIONS_CACHE["ts"] < _CACHE_TTL_SECONDS:
        return list(_IMPORTED_LOCATIONS_CACHE["rows"])

    base_url = os.getenv("BACKEND_BASE_URL", "http://127.0.0.1:8080/api/v1").rstrip("/")
    url = f"{base_url}/public/locations/master"
    try:
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if isinstance(data, list):
                _IMPORTED_LOCATIONS_CACHE["ts"] = now
                _IMPORTED_LOCATIONS_CACHE["rows"] = data
                return list(data)
    except Exception:
        pass

    _IMPORTED_LOCATIONS_CACHE["ts"] = now
    return list(_IMPORTED_LOCATIONS_CACHE["rows"])


def _get_effective_hierarchy() -> Dict[str, Dict[str, Any]]:
    """Merge built-in ADMIN_HIERARCHY with imported PostgreSQL administrative locations."""
    effective: Dict[str, Dict[str, Any]] = {}
    for dist_name, meta in ADMIN_HIERARCHY.items():
        effective[dist_name] = {
            "state": meta["state"],
            "aliases": list(meta["aliases"]),
            "blocks": {blk: list(vils) for blk, vils in meta["blocks"].items()},
            "tehsils": {blk: blk for blk in meta["blocks"].keys()},
        }

    for row in fetch_imported_admin_locations():
        state_name = str(row.get("state") or "").strip()
        dist_name = str(row.get("district") or "").strip()
        village_name = str(row.get("village") or "").strip()
        block_name = str(row.get("block") or row.get("tehsil") or "").strip()
        tehsil_name = str(row.get("tehsil") or block_name or "").strip()
        if not (state_name and dist_name and village_name):
            continue

        if dist_name not in effective:
            effective[dist_name] = {
                "state": state_name,
                "aliases": [dist_name.lower()],
                "blocks": {},
                "tehsils": {},
            }
        blk_key = block_name or tehsil_name or dist_name
        v_list = effective[dist_name]["blocks"].setdefault(blk_key, [])
        v_low = village_name.lower()
        if v_low not in [x.lower() for x in v_list]:
            v_list.append(v_low)
        aliases_raw = str(row.get("aliases") or "").strip()
        if aliases_raw:
            for a in aliases_raw.split(","):
                a_clean = a.strip().lower()
                if a_clean and a_clean not in [x.lower() for x in v_list]:
                    v_list.append(a_clean)
        if tehsil_name:
            effective[dist_name]["tehsils"][blk_key] = tehsil_name

    return effective

_DEPARTMENT_CODE_MAP = {
    "DRINKING_WATER": "WATER",
    "WATER": "WATER",
    "HEALTH": "HEALTH",
    "ROADS": "ROADS_CIVIL",
    "ROADS_AND_BRIDGES": "ROADS_CIVIL",
    "EDUCATION": "EDUCATION",
    "ENERGY": "ELECTRICAL",
    "ELECTRICAL": "ELECTRICAL",
    "COMMUNITY_BUILDINGS": "COMMUNITY_BUILDINGS",
    "COMMUNITY_INFRASTRUCTURE": "COMMUNITY_BUILDINGS",
}


def map_category_to_department_code(category: str) -> str:
    norm = (category or "").strip().upper().replace(" ", "_").replace("-", "_")
    return _DEPARTMENT_CODE_MAP.get(norm, "COMMUNITY_BUILDINGS")


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


_NON_VILLAGE_TOKENS = {
    "mein", "me", "in", "at", "ka", "ki", "ke", "ko", "se", "is", "are", "was", "were",
    "has", "had", "have", "faces", "facing", "needs", "suffers", "suffering", "the", "a", "an",
    "madhe", "maddhe", "paanyachi", "panyachi", "kamtarta", "kamtarata", "tanchai", "panitanchai",
    "my", "our", "hamare", "mere", "majhya", "mazya", "village", "gaon", "gaav", "gram",
    "district", "zila", "zilla", "tehsil", "taluka", "block", "state",
    "paani", "pani", "water", "road", "school", "hospital", "problem", "issue", "need", "needed",
    "zarurat", "samasya", "hai", "he", "ahe", "aahe", "and", "to", "from", "near", "name",
    "में", "मे", "का", "की", "के", "को", "से", "है", "हैं", "और", "पानी", "पाणी", "पाण्याची",
    "रस्ता", "सड़क", "शाळा", "स्कूल", "अस्पताल", "दवाखाना", "समस्या", "जरूरत", "आवश्यकता",
    "आहे", "नाही", "गाँव", "गांव", "गाव", "गावात", "गावाचे", "नाव", "माझ्या", "माझे", "हमारे", "मेरे",
    "जिल्हा", "जिला", "तालुका", "तहसील", "ब्लॉक", "राज्य", "मध्ये", "कमतरता", "टंचाई", "कमी",
}

_VILLAGE_PREFIX_RE = re.compile(
    r"(?:my\s+village(?:\s+name)?(?:\s+is)?|hamare\s+gaon|mere\s+gaon|gaon\s+ka\s+naam|gaav\s+ka\s+naam|"
    r"village\s+name(?:\s+is)?|village|gram|गावाचे\s+नाव|माझ्या\s+गावात|माझे\s+गाव|"
    r"हमारे\s+गांव|हमारे\s+गाँव|मेरे\s+गांव|मेरे\s+गाँव|गाँव|गांव|गाव)\s*[:\-]?\s*([A-Za-z\u0900-\u097F]+)",
    re.IGNORECASE,
)
_VILLAGE_SUFFIX_RE = re.compile(
    r"([A-Za-z\u0900-\u097F]+)\s+(?:village|gaon|gaav|gram|गाँव|गांव|गाव|गावात|गावातील|गावामध्ये)(?=\s|$|[.,!?;।])",
    re.IGNORECASE,
)
_DISTRICT_PREFIX_RE = re.compile(
    r"(?:district|zila|zilla|जिल्हा|जिला)\s*[:\-]?\s*([A-Za-z\u0900-\u097F]+)",
    re.IGNORECASE,
)
_DISTRICT_SUFFIX_RE = re.compile(
    r"([A-Za-z\u0900-\u097F]+)\s+(?:district|zila|zilla|जिल्हा|जिला)(?=\s|$|[.,!?;।])",
    re.IGNORECASE,
)
_TEHSIL_PREFIX_RE = re.compile(
    r"(?:tehsil|taluka|तहसील|तालुका)\s*[:\-]?\s*([A-Za-z\u0900-\u097F]+)",
    re.IGNORECASE,
)
_TEHSIL_SUFFIX_RE = re.compile(
    r"([A-Za-z\u0900-\u097F]+)\s+(?:tehsil|taluka|तहसील|तालुका)(?=\s|$|[.,!?;।])",
    re.IGNORECASE,
)
_BLOCK_PREFIX_RE = re.compile(
    r"(?:block|ब्लॉक)\s*[:\-]?\s*([A-Za-z\u0900-\u097F]+)",
    re.IGNORECASE,
)
_BLOCK_SUFFIX_RE = re.compile(
    r"([A-Za-z\u0900-\u097F]+)\s+(?:block|ब्लॉक)(?=\s|$|[.,!?;।])",
    re.IGNORECASE,
)
_STATE_PREFIX_RE = re.compile(
    r"(?:state|राज्य)\s*[:\-]?\s*([A-Za-z\u0900-\u097F]+(?:\s+[A-Za-z\u0900-\u097F]+)?)",
    re.IGNORECASE,
)


def _normalize_token(tok: str) -> str:
    clean = tok.strip(".,!?;:\"'()[]{}").strip()
    return clean.title() if clean.isascii() else clean


def _canonicalize_district(raw_dist: Optional[str], hierarchy: Optional[Dict[str, Dict[str, Any]]] = None) -> Tuple[Optional[str], bool]:
    if not raw_dist or not raw_dist.strip():
        return None, False
    h = hierarchy if hierarchy is not None else _get_effective_hierarchy()
    low = raw_dist.strip().lower()
    for dist_name, meta in h.items():
        if low == dist_name.lower() or low in [a.lower() for a in meta["aliases"]]:
            return dist_name, True
    return _normalize_token(raw_dist), False


def _find_village_matches(village: str, hierarchy: Optional[Dict[str, Dict[str, Any]]] = None) -> List[Tuple[str, str, str, str]]:
    """Return list of (district, state, block, tehsil) for a village name in hierarchy."""
    h = hierarchy if hierarchy is not None else _get_effective_hierarchy()
    low = village.strip().lower()
    matches: List[Tuple[str, str, str, str]] = []
    for dist_name, meta in h.items():
        state_name = meta["state"]
        tehsils = meta.get("tehsils", {})
        for block_name, villages in meta["blocks"].items():
            for v in villages:
                if low == v.lower():
                    teh = tehsils.get(block_name, block_name)
                    matches.append((dist_name, state_name, block_name, teh))
                    break
    return matches


def _is_known_district_or_state(tok: str, hierarchy: Optional[Dict[str, Dict[str, Any]]] = None) -> bool:
    h = hierarchy if hierarchy is not None else _get_effective_hierarchy()
    low = tok.strip().lower()
    for dist_name, meta in h.items():
        if low == dist_name.lower() or low in [a.lower() for a in meta["aliases"]]:
            return True
    for st_name, aliases in STATE_ALIASES.items():
        if low == st_name.lower() or low in [a.lower() for a in aliases]:
            return True
    for meta in h.values():
        if low == str(meta.get("state", "")).lower():
            return True
    return False


def _find_block_matches(block_or_tehsil: str, hierarchy: Optional[Dict[str, Dict[str, Any]]] = None) -> List[Tuple[str, str, str, str]]:
    h = hierarchy if hierarchy is not None else _get_effective_hierarchy()
    low = block_or_tehsil.strip().lower()
    matches: List[Tuple[str, str, str, str]] = []
    for dist_name, meta in h.items():
        tehsils = meta.get("tehsils", {})
        for block_name in meta["blocks"].keys():
            teh = tehsils.get(block_name, block_name)
            if low == block_name.lower() or low == teh.lower():
                matches.append((dist_name, meta["state"], block_name, teh))
    return matches


def extract_village_candidates(text: str, hierarchy: Optional[Dict[str, Dict[str, Any]]] = None) -> List[str]:
    h = hierarchy if hierarchy is not None else _get_effective_hierarchy()
    candidates: List[str] = []
    seen_lower: set[str] = set()

    def _add(raw_tok: str) -> None:
        clean = raw_tok.strip(".,!?;:\"'()[]{}").strip()
        if len(clean) < 2:
            return
        low = clean.lower()
        if low in _NON_VILLAGE_TOKENS:
            return
        for dist_name, meta in h.items():
            if low == dist_name.lower() or low in [a.lower() for a in meta["aliases"]]:
                return
        if low not in seen_lower:
            seen_lower.add(low)
            candidates.append(_normalize_token(clean))

    for m in _VILLAGE_PREFIX_RE.finditer(text or ""):
        _add(m.group(1))

    for m in _VILLAGE_SUFFIX_RE.finditer(text or ""):
        _add(m.group(1))

    lower = (text or "").lower()
    for dist_name, meta in h.items():
        for block_name, villages in meta["blocks"].items():
            for v in villages:
                if v == block_name.lower():
                    continue
                if re.search(rf"(?<!\w){re.escape(v)}(?!\w)", lower):
                    _add(v)

    return candidates


def extract_administrative_entities(
    text: str,
    explicit_district: Optional[str] = None,
    hierarchy: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    h = hierarchy if hierarchy is not None else _get_effective_hierarchy()
    raw_text = text or ""
    lower = raw_text.lower()
    entities: List[str] = []

    mentioned_state: Optional[str] = None
    for st_name, aliases in STATE_ALIASES.items():
        if any(re.search(rf"(?<!\w){re.escape(a)}(?!\w)", lower) for a in aliases):
            mentioned_state = st_name
            entities.append(st_name)
            break
    if not mentioned_state:
        for meta in h.values():
            st_cand = str(meta.get("state") or "").strip()
            if st_cand and re.search(rf"(?<!\w){re.escape(st_cand.lower())}(?!\w)", lower):
                mentioned_state = st_cand
                entities.append(st_cand)
                break
    if not mentioned_state:
        m_st = _STATE_PREFIX_RE.search(raw_text)
        if m_st:
            cand = _normalize_token(m_st.group(1))
            if cand.lower() not in _NON_VILLAGE_TOKENS:
                mentioned_state = cand
                entities.append(cand)

    mentioned_district: Optional[str] = (
        explicit_district.strip() if explicit_district and explicit_district.strip() else None
    )
    if not mentioned_district:
        for dist_name, meta in h.items():
            if any(re.search(rf"(?<!\w){re.escape(alias)}(?!\w)", lower) for alias in meta["aliases"]):
                mentioned_district = dist_name
                entities.append(dist_name)
                break
    if not mentioned_district:
        m_dist = _DISTRICT_PREFIX_RE.search(raw_text) or _DISTRICT_SUFFIX_RE.search(raw_text)
        if m_dist:
            tok = m_dist.group(1).strip()
            if tok.lower() not in _NON_VILLAGE_TOKENS:
                mentioned_district = _normalize_token(tok)
                entities.append(mentioned_district)
    elif mentioned_district:
        canon_d, _ = _canonicalize_district(mentioned_district, h)
        mentioned_district = canon_d
        entities.append(canon_d)

    mentioned_tehsil: Optional[str] = None
    for m_teh in list(_TEHSIL_PREFIX_RE.finditer(raw_text)) + list(_TEHSIL_SUFFIX_RE.finditer(raw_text)):
        tok = m_teh.group(1).strip()
        if tok.lower() not in _NON_VILLAGE_TOKENS and not _is_known_district_or_state(tok, h):
            mentioned_tehsil = _normalize_token(tok)
            entities.append(mentioned_tehsil)
            break

    mentioned_block: Optional[str] = None
    for dist_name, meta in h.items():
        for block_name in meta["blocks"].keys():
            if re.search(rf"(?<!\w){re.escape(block_name.lower())}(?!\w)", lower):
                mentioned_block = block_name
                entities.append(block_name)
                break
        if mentioned_block:
            break
    if not mentioned_block:
        for m_blk in list(_BLOCK_PREFIX_RE.finditer(raw_text)) + list(_BLOCK_SUFFIX_RE.finditer(raw_text)):
            tok = m_blk.group(1).strip()
            if tok.lower() not in _NON_VILLAGE_TOKENS and not _is_known_district_or_state(tok, h):
                mentioned_block = _normalize_token(tok)
                entities.append(mentioned_block)
                break

    village_candidates = extract_village_candidates(raw_text, h)
    entities.extend(village_candidates)

    return {
        "mentioned_state": mentioned_state,
        "mentioned_district": mentioned_district,
        "mentioned_tehsil": mentioned_tehsil,
        "mentioned_block": mentioned_block,
        "village_candidates": village_candidates,
        "entities": list(dict.fromkeys(entities)),
    }


def extract_location_entities(
    text: str,
    explicit_district: Optional[str] = None,
) -> Tuple[Optional[str], Optional[str], Optional[str], List[str]]:
    ext = extract_administrative_entities(text, explicit_district)
    village_candidates: List[str] = ext["village_candidates"]
    matched_village: Optional[str] = village_candidates[0] if len(village_candidates) == 1 else None
    matched_district: Optional[str] = ext["mentioned_district"]
    matched_block: Optional[str] = ext["mentioned_block"] or ext["mentioned_tehsil"]

    if matched_village and not matched_district:
        v_matches = _find_village_matches(matched_village)
        if len(v_matches) == 1:
            matched_district = v_matches[0][0]
            if not matched_block:
                matched_block = v_matches[0][2]
    elif matched_block and not matched_district:
        b_matches = _find_block_matches(matched_block)
        if len(b_matches) == 1:
            matched_district = b_matches[0][0]
            matched_block = b_matches[0][2]

    return matched_district, matched_block, matched_village, ext["entities"]


def validate_gis_location(
    text: str,
    category: str,
    explicit_district: Optional[str] = None,
    related_project_code: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    existing_records: Optional[List[Dict[str, Any]]] = None,
) -> GisValidationResult:
    hierarchy = _get_effective_hierarchy()
    ext = extract_administrative_entities(text, explicit_district, hierarchy)
    mentioned_state: Optional[str] = ext["mentioned_state"]
    mentioned_district: Optional[str] = ext["mentioned_district"]
    mentioned_tehsil: Optional[str] = ext["mentioned_tehsil"]
    mentioned_block: Optional[str] = ext["mentioned_block"]
    village_candidates: List[str] = ext["village_candidates"]
    entities: List[str] = ext["entities"]

    village_ambiguous = len(village_candidates) > 1
    village: Optional[str] = village_candidates[0] if len(village_candidates) == 1 else None
    dept_code = map_category_to_department_code(category)

    field_status = LocationFieldStatus()
    district: Optional[str] = mentioned_district
    block: Optional[str] = mentioned_block
    tehsil: Optional[str] = mentioned_tehsil
    state_name: Optional[str] = mentioned_state
    matching_districts: List[str] = []
    requires_conf = True
    uncertainty_reason: Optional[str] = None
    status = "UNVERIFIED_UNCERTAIN"

    # Resolve village against master hierarchy
    village_matches = _find_village_matches(village, hierarchy) if village else []

    if village_ambiguous:
        field_status.village = "NEEDS_CONFIRMATION"
        if mentioned_district:
            canon_d, dist_known = _canonicalize_district(mentioned_district, hierarchy)
            district = canon_d
            if dist_known:
                field_status.district = "VERIFIED"
                state_name = state_name or hierarchy[canon_d]["state"]
                field_status.state = "VERIFIED"
                status = "PARTIAL_LOCATION"
            else:
                field_status.district = "PENDING_VERIFICATION"
        uncertainty_reason = (
            f"Multiple potential village names detected ({', '.join(village_candidates)}). "
            "Please confirm the exact village name."
        )
    elif mentioned_district:
        canon_d, dist_known = _canonicalize_district(mentioned_district, hierarchy)
        district = canon_d
        if not dist_known:
            # District not in master DB — preserve citizen input, mark pending verification
            field_status.district = "PENDING_VERIFICATION"
            if village:
                field_status.village = "PENDING_VERIFICATION"
            if block:
                field_status.block = "PENDING_VERIFICATION"
            if tehsil:
                field_status.tehsil = "PENDING_VERIFICATION"
            if state_name:
                field_status.state = "VERIFIED" if state_name in STATE_ALIASES else "PENDING_VERIFICATION"
            status = "UNVERIFIED_UNCERTAIN"
            requires_conf = True
            uncertainty_reason = (
                f"District '{district}' is not yet in the administrative master database; marked pending verification."
            )
        else:
            master_state = hierarchy[canon_d]["state"]
            field_status.district = "VERIFIED"
            if mentioned_state and mentioned_state.lower() != master_state.lower():
                # Conflict between citizen-mentioned state and district's master state
                field_status.state = "NEEDS_CONFIRMATION"
                requires_conf = True
                uncertainty_reason = (
                    f"State mismatch: '{mentioned_state}' conflicts with district '{canon_d}' ({master_state}). Please confirm."
                )
            else:
                state_name = master_state
                field_status.state = "VERIFIED"

            if village:
                in_dist_matches = [m for m in village_matches if m[0].lower() == canon_d.lower()]
                if in_dist_matches:
                    _, _, matched_blk, matched_teh = in_dist_matches[0]
                    block = block or matched_blk
                    tehsil = tehsil or matched_teh
                    field_status.village = "VERIFIED"
                    field_status.block = "VERIFIED" if block.lower() == matched_blk.lower() else "NEEDS_CONFIRMATION"
                    field_status.tehsil = "VERIFIED" if tehsil.lower() == matched_teh.lower() else "NEEDS_CONFIRMATION"
                    if field_status.state == "VERIFIED" and field_status.block == "VERIFIED" and field_status.tehsil == "VERIFIED":
                        status = "VERIFIED_HIERARCHY"
                        requires_conf = False
                    else:
                        status = "PARTIAL_LOCATION"
                        requires_conf = True
                        if not uncertainty_reason:
                            uncertainty_reason = f"Block/Tehsil mismatch with village '{village}' in {canon_d}. Please confirm."
                elif village_matches:
                    # Conflicting location: village belongs to different district(s); NEVER silently replace citizen's district
                    other_dists = sorted(set(m[0] for m in village_matches))
                    matching_districts = other_dists
                    field_status.district = "NEEDS_CONFIRMATION"
                    field_status.village = "NEEDS_CONFIRMATION"
                    status = "PARTIAL_LOCATION"
                    requires_conf = True
                    uncertainty_reason = (
                        f"Location conflict: village '{village}' maps to {', '.join(other_dists)}, "
                        f"which differs from mentioned district '{canon_d}'. Please confirm the correct district and village."
                    )
                else:
                    # Village not in master DB for this verified district
                    field_status.village = "PENDING_VERIFICATION"
                    if block and block in hierarchy[canon_d]["blocks"]:
                        field_status.block = "VERIFIED"
                        tehsil = tehsil or hierarchy[canon_d].get("tehsils", {}).get(block, block)
                        field_status.tehsil = "VERIFIED"
                    elif block:
                        field_status.block = "PENDING_VERIFICATION"
                    if tehsil and field_status.tehsil == "NOT_FOUND":
                        field_status.tehsil = "VERIFIED" if tehsil in hierarchy[canon_d]["blocks"] else "PENDING_VERIFICATION"
                    status = "PARTIAL_LOCATION"
                    requires_conf = True
                    uncertainty_reason = (
                        f"District '{canon_d}' verified, but village '{village}' is not in the master directory (pending verification)."
                    )
            else:
                # District-only (or district + block/tehsil without village)
                if block and block in hierarchy[canon_d]["blocks"]:
                    field_status.block = "VERIFIED"
                    tehsil = tehsil or hierarchy[canon_d].get("tehsils", {}).get(block, block)
                    field_status.tehsil = "VERIFIED"
                elif block:
                    field_status.block = "PENDING_VERIFICATION"
                elif tehsil and tehsil in hierarchy[canon_d]["blocks"]:
                    block = tehsil
                    field_status.block = "VERIFIED"
                    field_status.tehsil = "VERIFIED"
                elif tehsil:
                    field_status.tehsil = "PENDING_VERIFICATION"
                status = "PARTIAL_LOCATION"
                requires_conf = True
                if not uncertainty_reason:
                    uncertainty_reason = (
                        f"District '{canon_d}' verified, but village could not be identified. Please enter or confirm village name."
                    )
    elif village:
        # Village-only (no district mentioned)
        if len(village_matches) == 1:
            m_dist, m_state, m_blk, m_teh = village_matches[0]
            district = m_dist
            block = block or m_blk
            tehsil = tehsil or m_teh
            if mentioned_state and mentioned_state.lower() != m_state.lower():
                field_status.state = "NEEDS_CONFIRMATION"
                requires_conf = True
                status = "PARTIAL_LOCATION"
                uncertainty_reason = (
                    f"State mismatch: '{mentioned_state}' conflicts with derived state '{m_state}' for village '{village}'."
                )
            else:
                state_name = m_state
                field_status.state = "VERIFIED"
                requires_conf = False
                status = "VERIFIED_HIERARCHY"
            field_status.village = "VERIFIED"
            field_status.district = "VERIFIED"
            field_status.block = "VERIFIED" if block.lower() == m_blk.lower() else "NEEDS_CONFIRMATION"
            field_status.tehsil = "VERIFIED" if tehsil.lower() == m_teh.lower() else "NEEDS_CONFIRMATION"
            if field_status.block != "VERIFIED" or field_status.tehsil != "VERIFIED":
                requires_conf = True
                status = "PARTIAL_LOCATION"
        elif len(village_matches) > 1:
            # Duplicate village name across multiple districts — ask citizen to confirm!
            matching_districts = sorted(set(m[0] for m in village_matches))
            matched_states = sorted(set(m[1] for m in village_matches))
            if not state_name and len(matched_states) == 1:
                state_name = matched_states[0]
                field_status.state = "VERIFIED"
            field_status.village = "NEEDS_CONFIRMATION"
            field_status.district = "NEEDS_CONFIRMATION"
            status = "UNVERIFIED_UNCERTAIN"
            requires_conf = True
            uncertainty_reason = (
                f"Village '{village}' exists in multiple districts ({', '.join(matching_districts)}). "
                "Please confirm the correct district."
            )
        else:
            # Village not found in master DB
            field_status.village = "PENDING_VERIFICATION"
            if block:
                field_status.block = "PENDING_VERIFICATION"
            if tehsil:
                field_status.tehsil = "PENDING_VERIFICATION"
            if state_name:
                field_status.state = "VERIFIED" if state_name in STATE_ALIASES else "PENDING_VERIFICATION"
            status = "UNVERIFIED_UNCERTAIN"
            requires_conf = True
            uncertainty_reason = (
                f"Village '{village}' could not be verified against administrative master records (pending verification); "
                "please confirm district and village name."
            )
    else:
        # No village and no district mentioned
        if block or tehsil:
            lookup = block or tehsil
            b_matches = _find_block_matches(lookup, hierarchy) if lookup else []
            if len(b_matches) == 1:
                m_dist, m_state, m_blk, m_teh = b_matches[0]
                district = m_dist
                state_name = m_state
                block = m_blk
                tehsil = m_teh
                field_status.district = "VERIFIED"
                field_status.state = "VERIFIED"
                field_status.block = "VERIFIED"
                field_status.tehsil = "VERIFIED"
                status = "PARTIAL_LOCATION"
            else:
                if block:
                    field_status.block = "PENDING_VERIFICATION"
                if tehsil:
                    field_status.tehsil = "PENDING_VERIFICATION"
        if state_name and field_status.state == "NOT_FOUND":
            field_status.state = "VERIFIED" if state_name in STATE_ALIASES else "PENDING_VERIFICATION"
        requires_conf = True
        uncertainty_reason = (
            "Administrative district/block/village could not be verified from complaint text; coordinates were not invented."
        )

    nearby: List[NearbyProjectMatch] = []
    has_query_coords = (
        latitude is not None
        and longitude is not None
        and -90.0 <= latitude <= 90.0
        and -180.0 <= longitude <= 180.0
    )

    for rec in existing_records or []:
        rec_ref = str(rec.get("referenceId") or rec.get("workCode") or rec.get("id") or "")
        if not rec_ref:
            continue
        rec_title = str(rec.get("title") or rec.get("description") or rec_ref)
        rec_dist = rec.get("district")
        rec_lat = rec.get("latitude")
        rec_lon = rec.get("longitude")

        dist_m: Optional[float] = None
        if has_query_coords and isinstance(rec_lat, (int, float)) and isinstance(rec_lon, (int, float)):
            dist_m = round(_haversine_meters(latitude, longitude, float(rec_lat), float(rec_lon)), 1)

        code_match = bool(related_project_code and related_project_code.upper() == rec_ref.upper())
        geo_near = dist_m is not None and dist_m <= 1500.0
        same_dist_loc = bool(
            district
            and rec_dist
            and district.lower() == str(rec_dist).lower()
            and ((village and village.lower() in rec_title.lower()) or (block and block.lower() in rec_title.lower()))
        )

        if code_match or geo_near or same_dist_loc:
            nearby.append(
                NearbyProjectMatch(
                    referenceId=rec_ref,
                    title=rec_title[:140],
                    category=str(rec.get("category") or "UNKNOWN"),
                    district=str(rec_dist) if rec_dist else None,
                    distanceMeters=dist_m,
                    matchReason=(
                        "Exact work code match"
                        if code_match
                        else f"Spatial proximity ({dist_m}m)"
                        if geo_near
                        else "Matching district and block/village locality"
                    ),
                )
            )
        if len(nearby) >= 5:
            break

    return GisValidationResult(
        jurisdictionStatus=status,
        verifiedDistrict=district,
        verifiedState=state_name,
        verifiedTehsil=tehsil,
        verifiedBlock=block,
        verifiedVillage=village,
        villageAmbiguous=village_ambiguous,
        villageCandidates=village_candidates,
        matchingDistricts=matching_districts,
        locationEntities=entities,
        locationVerification=field_status,
        recommendedDepartmentCode=dept_code,
        requiresLocationConfirmation=requires_conf,
        uncertaintyReason=uncertainty_reason,
        coordinatesProvided=has_query_coords,
        nearbyProjects=nearby,
    )
