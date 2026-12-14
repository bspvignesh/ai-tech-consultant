import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main
from app.main import app
from retrieval.store import ArticleStore


client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_store(tmp_path, monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    test_store = ArticleStore(tmp_path / "knowledge.sqlite3")
    test_store.upsert_article(
        "https://support.example.test/articles/primary-domain",
        "Change your primary domain",
        "To change the primary domain, open Settings, choose Domains, add the new domain, "
        "then select Set as Primary. Update the DNS records at the domain provider.",
        "https://support.example.test/sitemap.xml",
        "2026-01-01T00:00:00+00:00",
    )
    test_store.upsert_article(
        "https://support.example.test/articles/logo-upload",
        "Supported logo image formats",
        "The website logo uploader supports JPG, PNG, and SVG files up to 5 MB.",
        "https://support.example.test/sitemap.xml",
        "2026-01-01T00:00:00+00:00",
    )
    monkeypatch.setattr(main, "store", test_store)
    return test_store


def test_health_reports_provider_configuration(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"
    assert response.json()["articles"] == 2
    assert response.json()["groq_configured"] is False


def test_answered_query_without_key_uses_explicit_retrieval_mode(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    response = client.post("/query", json={"question": "How do I change my primary domain?"})
    assert response.status_code == 200
    assert response.json()["status"] == "answered"
    assert response.json()["sources"]
    assert response.json()["answer_mode"] == "retrieval_only"


def test_auth_is_optional_for_local_development(monkeypatch):
    monkeypatch.delenv("API_ACCESS_TOKEN", raising=False)
    assert client.get("/ingestion/status").status_code == 200


def test_auth_requires_bearer_token_without_leaking_it(monkeypatch):
    monkeypatch.setenv("API_ACCESS_TOKEN", "deployment-secret")

    missing = client.get("/ingestion/status")
    incorrect = client.get(
        "/ingestion/status",
        headers={"Authorization": "Bearer incorrect"},
    )
    accepted = client.get(
        "/ingestion/status",
        headers={"Authorization": "Bearer deployment-secret"},
    )

    assert missing.status_code == 401
    assert incorrect.status_code == 401
    assert accepted.status_code == 200
    assert "deployment-secret" not in missing.text
    assert "deployment-secret" not in incorrect.text


def test_health_remains_public_when_auth_is_configured(monkeypatch):
    monkeypatch.setenv("API_ACCESS_TOKEN", "deployment-secret")
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_insufficient_evidence():
    response = client.post("/query", json={"question": "What is a quantum firewall setting?"})
    assert response.status_code == 200
    assert response.json()["needs_human"] is True
    assert response.json()["sources"] == []


def test_unknown_refund_policy_abstains_without_unsupported_keyword(isolated_store, monkeypatch):
    isolated_store.upsert_article(
        "https://support.example.test/articles/payment-gateways",
        "Payment gateway integrations",
        "Supported payment gateways depend on the account tier and active integrations. "
        "Stripe and PayPal are documented integrations; connect them in Settings, Payments.",
        "https://support.example.test/sitemap.xml",
        "2026-01-01T00:00:00+00:00",
    )
    monkeypatch.setenv("GROQ_API_KEY", "test-key-not-real")

    async def unexpected_groq_call(*args):
        raise AssertionError("Groq must not run without retrieved refund-policy evidence")

    monkeypatch.setattr(main, "_call_groq", unexpected_groq_call)
    response = client.post(
        "/query",
        json={"question": "What is your refund policy?"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "insufficient_evidence"
    assert response.json()["needs_human"] is True
    assert response.json()["sources"] == []


def test_groq_answer_is_returned_with_only_validated_citations(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key-not-real")

    async def fake_groq(question, context, evidence):
        assert question == "How do I change my primary domain?"
        assert len(evidence) == 1
        return json.dumps({
            "can_answer": True,
            "answer": "Open Settings, then Domains, and choose Set as Primary.",
            "source_ids": ["S1"],
        })

    monkeypatch.setattr(main, "_call_groq", fake_groq)
    response = client.post("/query", json={"question": "How do I change my primary domain?"})

    assert response.status_code == 200
    assert response.json()["answer_mode"] == "groq"
    assert response.json()["answer"].startswith("Open Settings")
    assert [source["title"] for source in response.json()["sources"]] == [
        "Change your primary domain"
    ]


def test_groq_failure_is_reported_and_uses_retrieved_evidence(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key-not-real")

    async def failed_groq(question, context, evidence):
        request = httpx.Request("POST", "https://api.groq.com")
        raise httpx.ConnectError("network unavailable", request=request)

    monkeypatch.setattr(main, "_call_groq", failed_groq)
    response = client.post("/query", json={"question": "How do I change my primary domain?"})

    assert response.status_code == 200
    assert response.json()["answer_mode"] == "retrieval_only"
    assert "could not be reached" in response.json()["warning"]
    assert response.json()["sources"]


def test_groq_cannot_cite_sources_outside_retrieval(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key-not-real")

    async def fake_groq(question, context, evidence):
        return json.dumps({
            "can_answer": True,
            "answer": "Unsupported answer.",
            "source_ids": ["S99"],
        })

    monkeypatch.setattr(main, "_call_groq", fake_groq)
    response = client.post("/query", json={"question": "How do I change my primary domain?"})

    assert response.status_code == 200
    assert response.json()["answer_mode"] == "retrieval_only"
    assert "did not cite any retrieved source" in response.json()["warning"]


def test_groq_can_abstain_when_retrieved_articles_do_not_answer(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key-not-real")

    async def abstain(question, context, evidence):
        return json.dumps({"can_answer": False, "answer": "", "source_ids": []})

    monkeypatch.setattr(main, "_call_groq", abstain)
    response = client.post(
        "/query",
        json={"question": "How do I add an AI-powered search ranking?"},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "insufficient_evidence"
    assert response.json()["needs_human"] is True
    assert response.json()["answer_mode"] == "groq"


def test_ingestion_status_is_persisted(isolated_store):
    isolated_store.create_run("ing-test", "https://support.example.test/sitemap.xml", "2026-01-01")
    isolated_store.update_run(
        "ing-test",
        status="partial",
        completed_at="2026-01-01T00:01:00+00:00",
        discovered=3,
        processed=2,
        failed=1,
        error="1 page(s) failed",
    )

    response = client.get("/ingestion/status")

    assert response.status_code == 200
    assert response.json()["job_id"] == "ing-test"
    assert response.json()["status"] == "partial"
    assert response.json()["failed"] == 1


def test_escalation_resolution_stores_separate_retrievable_answer(isolated_store):
    created = client.post(
        "/escalations",
        json={"question": "Can we use a custom payment provider?", "context": "Enterprise account"},
    )
    assert created.status_code == 201
    escalation_id = created.json()["id"]
    assert "expert_answer" not in created.json()

    resolved = client.post(
        f"/escalations/{escalation_id}/resolve",
        json={"expert_answer": "Yes, contact the integrations team for approval."},
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"
    assert "expert_answer" not in resolved.json()

    answer = client.get(f"/escalations/{escalation_id}/answer")
    assert answer.status_code == 200
    assert answer.json()["answer"] == "Yes, contact the integrations team for approval."

    learned = client.post(
        "/query",
        json={"question": "Can we use a custom payment provider?"},
    ).json()
    assert learned["status"] == "answered"
    assert learned["sources"][0]["url"] == f"expert://{escalation_id}"

    removed = isolated_store.remove_missing(
        [],
        "2026-01-02T00:00:00+00:00",
        source="https://support.example.test/sitemap.xml",
    )
    assert removed == 2
    assert isolated_store.search(["custom", "payment", "provider"], limit=1)[0]["url"] == f"expert://{escalation_id}"

    answer = client.get(f"/escalations/{escalation_id}/answer")
    assert answer.status_code == 200
    assert answer.json()["escalation_id"] == escalation_id
    assert answer.json()["answer"].startswith("Yes")
