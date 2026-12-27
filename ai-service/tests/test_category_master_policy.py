from datetime import datetime, timedelta, timezone

from app.agents.rag_duplicate import _tokenize, run_rag_and_duplicate_agents
from app.agents.intake_classifier import _deterministic_intake
from app.agents.policy_sla_verification import evaluate_policy_gate
from app.data.dataset_loader import DATASET_REGISTRY
from app.schemas.agentic import PolicyEvaluationRequest


def test_exact_category_rows_preserve_distinct_sensitive_departments():
    women = DATASET_REGISTRY.get_rule("C017")
    child = DATASET_REGISTRY.get_rule("C018")

    assert women is not None and child is not None
    assert women.category_id == "C017"
    assert child.category_id == "C018"
    assert women.subcategory != child.subcategory
    assert women.responsible_department_id == "D017"
    assert child.responsible_department_id == "D018"


def test_all_sensitive_registry_rows_force_human_review():
    for category_id in ("C010", "C017", "C018", "C026", "C030"):
        row = DATASET_REGISTRY.get_rule(category_id)
        assert row is not None
        assert row.sensitive_flag is True
        assert row.identity_hiding_flag is True
        assert row.auto_resolution_eligible is False

        result = evaluate_policy_gate(PolicyEvaluationRequest(
            workflowType="JAN_AAVASHYAKTA",
            category=row.category,
            categoryId=row.category_id,
            subcategory=row.subcategory,
            text="Synthetic policy test case",
            confidence=0.99,
        ))
        assert result.humanReviewRequired is True
        assert result.identityProtected is True
        assert result.autoClosePermitted is False
        assert result.autoRejectPermitted is False


def test_inconsistent_or_unknown_category_fails_closed():
    result = evaluate_policy_gate(PolicyEvaluationRequest(
        workflowType="JAN_AAVASHYAKTA",
        category="Women and Child Welfare",
        categoryId="C017",
        subcategory="Child safety / protection concern",
        text="Synthetic ambiguous classification",
        confidence=0.99,
    ))

    assert result.outcome == "MANDATORY_HUMAN_REVIEW"
    assert result.humanReviewRequired is True
    assert result.autoClosePermitted is False
    assert result.autoRejectPermitted is False


def test_deterministic_intake_returns_exact_registry_identity_for_clear_multilingual_water_case():
    for text in (
        "There is no water supply in our village",
        "आमच्या गावात पाणी नाही",
        "हमारे गांव में पानी नहीं है",
    ):
        draft, classification, _follow_ups = _deterministic_intake(text, district="Bhokar")
        assert classification.category == "WATER SUPPLY"
        assert classification.categoryId == "C004"
        assert classification.subcategory == "Irregular water supply"
        assert draft.recommendedDepartmentCode == "D002"


def test_duplicate_requires_category_location_and_configured_time_window():
    now = datetime(2026, 12, 26, tzinfo=timezone.utc)
    query = "Water pipe leakage beside the school in Bhokar"
    exact = {
        "referenceId": "GRV-SYN-101",
        "title": "Water pipe leakage beside school",
        "description": query,
        "categoryId": "C003",
        "category": "Water Supply",
        "subcategory": "Pipeline leakage",
        "district": "Bhokar",
        "locality": "Bhokar Town",
        "submissionDate": (now - timedelta(days=4)).isoformat(),
        "sourceType": "SYNTHETIC_DEMO",
    }
    similar, duplicate = run_rag_and_duplicate_agents(
        query, "Water Supply", "Bhokar", None, [exact], category_id="C003",
        subcategory="Pipeline leakage", location="Bhokar Town, Bhokar",
        submission_time=now, duplicate_window_days=30,
    )
    assert similar
    assert duplicate.hasPotentialDuplicates is True
    assert duplicate.relatedReferences == ["GRV-SYN-101"]
    assert duplicate.retainsIndividualRecords is True

    far_away = {**exact, "district": "Different District", "locality": "Different locality"}
    _, location_result = run_rag_and_duplicate_agents(
        query, "Water Supply", "Bhokar", None, [far_away], category_id="C003",
        subcategory="Pipeline leakage", location="Bhokar Town, Bhokar",
        submission_time=now, duplicate_window_days=30,
    )
    assert location_result.hasPotentialDuplicates is False

    old = {**exact, "submissionDate": (now - timedelta(days=31)).isoformat()}
    _, old_result = run_rag_and_duplicate_agents(
        query, "Water Supply", "Bhokar", None, [old], category_id="C003",
        subcategory="Pipeline leakage", location="Bhokar Town, Bhokar",
        submission_time=now, duplicate_window_days=30,
    )
    assert old_result.hasPotentialDuplicates is False


def test_marathi_hindi_and_english_aliases_share_concept_tokens():
    assert "water" in _tokenize("पाणी गळती")
    assert "water" in _tokenize("पानी रिसाव")
    assert "water" in _tokenize("water leakage")
