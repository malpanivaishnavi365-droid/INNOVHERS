import hashlib
import json
import math
import os
import re
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from app.schemas.agentic import DuplicateGroupResult, RagSimilarCase

EMBEDDING_DIM = 384
_TOKEN_RE = re.compile(r"[a-zA-Z0-9\u0900-\u097F]+")
_STOPWORDS = {"the", "and", "for", "with", "this", "that", "near", "in", "of", "to", "a", "is", "work", "project"}

# Cross-lingual concept anchors so Marathi/Hindi/English queries share 384d vector space
_CONCEPT_ALIASES = {
    "पाणी": "water", "पानी": "water", "paani": "water", "नल": "water", "हैंडपंप": "handpump",
    "पीने": "drinking", "पिण्याच्या": "drinking", "टंचाई": "shortage", "कमी": "shortage",
    "नांदेड": "nanded", "नांदेड़": "nanded", "मुखेड": "mukhed", "मुखेड़": "mukhed",
    "रस्ता": "road", "सड़क": "road", "rasta": "road", "नाली": "drain", "पूल": "bridge", "पुलिया": "bridge",
    "शाळा": "school", "स्कूल": "school", "shala": "school", "वर्गखोली": "classroom", "विद्यालय": "school",
    "दवाखाना": "health", "अस्पताल": "health", "आरोग्य": "health", "चिकित्सा": "health",
    "सभागृह": "hall", "भवन": "hall", "सामुदायिक": "community",
    "सोलर": "solar", "दिवा": "light", "वीज": "electricity", "बिजली": "electricity",
    "अपूर्ण": "incomplete", "अधूरा": "incomplete", "बंद": "locked", "ताला": "locked",
    "पानी": "water", "पाणी": "water", "गळती": "leakage", "रिसाव": "leakage", "लीकेज": "leakage",
    "सड़क": "road", "सड़क": "road", "रस्ता": "road", "खड्डा": "pothole", "गड्ढा": "pothole",
    "कचरा": "waste", "सफाई": "sanitation", "नाली": "drain", "दिवा": "light", "लाईट": "light",
    "तार": "wire", "वायर": "wire", "महिला": "women", "बच्चा": "child", "बालक": "child", "धमकी": "threat",
}


def _tokenize(text: str) -> Counter:
    raw = [t.lower() for t in _TOKEN_RE.findall(text or "") if len(t) > 1 and t.lower() not in _STOPWORDS]
    expanded: List[str] = []
    for tok in raw:
        expanded.append(tok)
        if tok in _CONCEPT_ALIASES:
            expanded.append(_CONCEPT_ALIASES[tok])
    return Counter(expanded)


def _cosine_similarity(c1: Counter, c2: Counter) -> float:
    if not c1 or not c2:
        return 0.0
    common = set(c1.keys()) & set(c2.keys())
    num = sum(c1[k] * c2[k] for k in common)
    den1 = math.sqrt(sum(v * v for v in c1.values()))
    den2 = math.sqrt(sum(v * v for v in c2.values()))
    if den1 == 0.0 or den2 == 0.0:
        return 0.0
    return num / (den1 * den2)


def embed_text_384d(text: str) -> List[float]:
    """
    Deterministic 384-dimensional L2-normalized semantic vector using
    cross-lingual token + character n-gram feature hashing.
    Zero external model download required.
    """
    vec = [0.0] * EMBEDDING_DIM
    tokens = _tokenize(text)
    if not tokens:
        return vec

    features: List[Tuple[str, float]] = []
    for tok, freq in tokens.items():
        w = 1.0 + math.log1p(freq)
        features.append((f"tok:{tok}", w * 1.4))
        if len(tok) >= 3:
            for i in range(len(tok) - 2):
                features.append((f"tri:{tok[i:i+3]}", w * 0.6))

    for feat, weight in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % EMBEDDING_DIM
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * weight

    norm = math.sqrt(sum(x * x for x in vec))
    if norm > 0.0:
        vec = [x / norm for x in vec]
    return vec


def cosine_similarity_384d(v1: List[float], v2: List[float]) -> float:
    if not v1 or not v2 or len(v1) != len(v2):
        return 0.0
    dot = sum(a * b for a, b in zip(v1, v2))
    return max(0.0, min(1.0, dot))


def _parse_date(value: Any) -> Optional[datetime]:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)
    except (TypeError, ValueError):
        return None


def _same_location(query_location: str, record: Dict[str, Any], district: Optional[str]) -> bool:
    query_parts = {part.strip().casefold() for part in query_location.split(",") if part.strip()}
    rec_parts = {
        str(record.get(key)).strip().casefold()
        for key in ("locality", "broad_location_locality", "village", "taluka", "broad_location_taluka")
        if record.get(key)
    }
    # A district-only match is useful RAG context but too broad to group incidents.
    if query_parts & rec_parts:
        return True
    record_district = str(record.get("district") or "").strip().casefold()
    return bool(district and record_district and district.strip().casefold() == record_district
                and not query_parts and not rec_parts)


class VectorCaseIndex:
    """384d vector index backed by persistent PostgreSQL embeddings with safe local fallback."""

    def __init__(self) -> None:
        self._records: Dict[str, Tuple[List[float], Dict[str, Any]]] = {}
        self.last_db_sync_count: int = 0
        self.storage_mode: str = "IN_MEMORY_FALLBACK"

    def upsert_many(self, records: List[Dict[str, Any]]) -> None:
        for rec in records:
            ref_id = str(rec.get("referenceId") or rec.get("id") or "")
            if not ref_id:
                continue
            precomputed = rec.get("embedding384")
            if isinstance(precomputed, list) and len(precomputed) == EMBEDDING_DIM:
                vec = [float(x) for x in precomputed]
            else:
                rec_text = f"{rec.get('title', '')} {rec.get('description', '')} {rec.get('category', '')} {rec.get('district', '')}"
                vec = embed_text_384d(rec_text)
            self._records[ref_id] = (vec, rec)

    def hydrate_from_persistent_db(self, limit: int = 900) -> List[Dict[str, Any]]:
        backend_url = os.getenv("NIRIKSHAN_BACKEND_URL", "http://localhost:8080/api/v1").rstrip("/")
        sync_key = os.getenv("NIRIKSHAN_INTERNAL_RAG_SYNC_KEY", "nirikshan-local-rag-sync")
        url = f"{backend_url}/internal/rag/cases?limit={limit}"
        try:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            req = urllib.request.Request(url, headers={"X-Nirikshan-Internal-Key": sync_key}, method="GET")
            with opener.open(req, timeout=10.0) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
                cases = payload.get("cases") if isinstance(payload, dict) else []
                if isinstance(cases, list) and cases:
                    self.upsert_many(cases)
                    self.last_db_sync_count = len(cases)
                    self.storage_mode = str(payload.get("vectorStorageMode") or "POSTGRES_DOUBLE_PRECISION_ARRAY_384D")
                    return cases
        except Exception:
            pass
        return []

    def refresh_from_persistent_db(self, limit: int = 900) -> Dict[str, Any]:
        self._records.clear()
        self.last_db_sync_count = 0
        cases = self.hydrate_from_persistent_db(limit=limit)
        return {
            "refreshedCount": len(cases),
            "storageMode": self.storage_mode,
            "embeddingDim": EMBEDDING_DIM,
        }

    def all_records(self) -> List[Dict[str, Any]]:
        return [rec for _vec, rec in self._records.values()]

    def stats(self) -> Dict[str, Any]:
        return {
            "embeddingDim": EMBEDDING_DIM,
            "indexedCases": len(self._records),
            "lastDbSyncCount": self.last_db_sync_count,
            "storageMode": self.storage_mode,
        }


VECTOR_INDEX = VectorCaseIndex()


def run_rag_and_duplicate_agents(
    query_text: str,
    category: str,
    district: Optional[str],
    related_project_code: Optional[str],
    existing_records: List[Dict[str, Any]],
    top_k: int = 3,
    *,
    category_id: Optional[str] = None,
    subcategory: Optional[str] = None,
    location: Optional[str] = None,
    submission_time: Optional[datetime] = None,
    duplicate_window_days: Optional[int] = None,
) -> Tuple[List[RagSimilarCase], DuplicateGroupResult]:
    if not existing_records:
        existing_records = VECTOR_INDEX.hydrate_from_persistent_db() or VECTOR_INDEX.all_records()
    if not existing_records:
        return [], DuplicateGroupResult(
            hasPotentialDuplicates=False,
            similarityExplanation="No authorized historical records provided for comparison.",
            retainsIndividualRecords=True,
        )

    VECTOR_INDEX.upsert_many(existing_records)
    try:
        window_days = duplicate_window_days or int(os.getenv("NIRIKSHAN_DUPLICATE_WINDOW_DAYS", "365"))
    except ValueError:
        window_days = 365
    window_days = max(1, min(window_days, 3650))
    submitted_at = submission_time or datetime.now(timezone.utc)
    if submitted_at.tzinfo is None:
        submitted_at = submitted_at.replace(tzinfo=timezone.utc)
    submitted_at = submitted_at.astimezone(timezone.utc)
    query_location = location or district or ""
    q_lex = _tokenize(query_text)
    q_vec384 = embed_text_384d(f"{query_text} {category} {subcategory or ''} {query_location}")
    scored: List[Tuple[float, float, Dict[str, Any], bool, float]] = []

    for rec in existing_records:
        rec_text = f"{rec.get('title', '')} {rec.get('description', '')}"
        lex_sim = _cosine_similarity(q_lex, _tokenize(rec_text))
        rec_category = str(rec.get("category") or "").strip().casefold()
        rec_category_id = str(rec.get("categoryId") or "").strip().upper()
        rec_subcategory = str(rec.get("subcategory") or "").strip().casefold()
        same_category = (
            category_id.strip().upper() == rec_category_id
            if category_id and rec_category_id
            else bool(category and rec_category == category.strip().casefold())
        )
        same_subcategory = bool(subcategory and rec_subcategory
                                and subcategory.strip().casefold() == rec_subcategory)
        location_match = _same_location(query_location, rec, district)
        rec_time = _parse_date(rec.get("submissionDate") or rec.get("submission_date") or rec.get("submittedAt"))
        within_window = bool(rec_time and abs((submitted_at - rec_time).total_seconds()) <= window_days * 86400)
        precomputed = rec.get("embedding384")
        if isinstance(precomputed, list) and len(precomputed) == EMBEDDING_DIM:
            rec_vec = [float(x) for x in precomputed]
        else:
            rec_context = (
                f"{rec_text} {rec.get('category', '')} {rec.get('subcategory', '')} {rec.get('district', '')} "
                f"{rec.get('locality', '')} {rec.get('broad_location_locality', '')}"
            )
            rec_vec = embed_text_384d(rec_context)
        vec_sim = cosine_similarity_384d(q_vec384, rec_vec)
        semantic = 0.60 * vec_sim + 0.40 * lex_sim
        context_score = (0.08 if same_category else 0.0) + (0.08 if same_subcategory else 0.0)
        context_score += (0.06 if location_match else 0.0)
        context_score += (0.08 if related_project_code and rec.get("relatedProjectCode") == related_project_code else 0.0)
        total_sim = min(1.0, semantic * 0.80 + context_score)
        duplicate_score = min(1.0, semantic * 0.72 + (0.10 if same_category else 0.0)
                              + (0.08 if same_subcategory else 0.0) + (0.10 if location_match else 0.0))
        duplicate_eligible = same_category and location_match and within_window
        if subcategory and rec_subcategory:
            duplicate_eligible = duplicate_eligible and same_subcategory
        if total_sim >= 0.20:
            scored.append((total_sim, vec_sim, rec, duplicate_eligible, duplicate_score))

    scored.sort(key=lambda x: x[0], reverse=True)
    top_cases: List[RagSimilarCase] = []
    for sim, vec_sim, rec, _duplicate_eligible, _duplicate_score in scored[:top_k]:
        top_cases.append(
            RagSimilarCase(
                referenceId=str(rec.get("referenceId") or rec.get("id") or "UNKNOWN"),
                title=str(rec.get("title") or "Recorded Case"),
                category=str(rec.get("category") or category),
                district=rec.get("district"),
                similarityScore=round(sim, 3),
                vectorScore384d=round(vec_sim, 3),
                embeddingDim=EMBEDDING_DIM,
                resolutionSummary=rec.get("resolutionSummary"),
                sourceType=str(rec.get("sourceType") or "AUTHORIZED_HISTORY"),
            )
        )

    dup_refs = [
        str(rec.get("referenceId") or rec.get("id"))
        for _sim, _vec, rec, eligible, duplicate_score in scored
        if eligible and duplicate_score >= 0.72 and (rec.get("referenceId") or rec.get("id"))
    ][:top_k]
    if dup_refs:
        dup_result = DuplicateGroupResult(
            hasPotentialDuplicates=True,
            rootIncidentReference=dup_refs[0],
            relatedReferences=dup_refs,
            similarityExplanation=(
                f"Detected {len(dup_refs)} potentially related record(s) via 384d vector + category/district signals. "
                "Individual citizen tracking references are preserved."
            ),
            retainsIndividualRecords=True,
        )
    else:
        dup_result = DuplicateGroupResult(
            hasPotentialDuplicates=False,
            similarityExplanation="No high-similarity duplicate incident group detected (384d vector index checked).",
            retainsIndividualRecords=True,
        )

    return top_cases, dup_result
