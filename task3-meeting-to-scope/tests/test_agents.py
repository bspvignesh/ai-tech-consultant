from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from agents.transcript_analyst import analyze, split_transcript
from app import main

client = TestClient(main.app)
TEST_DB = Path(__file__).with_name("scope-test.sqlite3")
REAL_CHECK_REQUIREMENT = main.check_requirement


@pytest.fixture(autouse=True)
def isolated_database_and_no_network(monkeypatch):
    if TEST_DB.exists():
        TEST_DB.unlink()
    monkeypatch.setenv("SCOPE_DB_PATH", str(TEST_DB))
    monkeypatch.delenv("API_ACCESS_TOKEN", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.setattr(
        main,
        "check_requirement",
        lambda description: {
            "classification": "Needs clarification",
            "evidence": [],
            "reason": "Mocked Knowledge Brain response.",
        },
    )
    yield
    if TEST_DB.exists():
        TEST_DB.unlink()


def valid_payload(**updates):
    payload = {
        "project_id": "test-project",
        "title": "Search",
        "transcript": "Client: Improve product search relevance\nClient: Add filters for product type.",
        "meeting_date": "2026-12-13",
    }
    payload.update(updates)
    return payload


def test_long_transcript_is_split():
    text = ("Speaker: requirement\n\n" * 300)
    chunks = split_transcript(text)
    assert len(chunks) > 1


def test_analysis_preserves_source():
    result = analyze("Client: add search filters\nConsultant: confirmed")
    assert result["source_preserved"] is True


def test_generate_uses_deterministic_fallback_and_marks_feasibility_uncertain():
    response = client.post("/projects/generate", json=valid_payload())
    assert response.status_code == 200
    result = response.json()
    assert result["requirements"]
    assert result["totals"]["likely"] > 0
    assert result["approval_required"] is True
    assert result["analysis_mode"] == "fallback"
    assert result["warning"]
    assert all(item["feasibility"]["classification"] == "Needs clarification" for item in result["requirements"])
    assert result["approved"] is False
    assert result["version_id"]


def test_groq_model_response_is_validated_and_used(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "mock-key")
    monkeypatch.setattr(
        main,
        "generate_with_groq",
        lambda text, title: {
            "requirements": [{"description": "Export a report", "priority": "must-have", "acceptance": "CSV export works"}],
            "tasks": [{"task": "Build export", "low": 2, "likely": 4, "high": 6}],
            "open_questions": ["Which fields are included?"],
            "proposal": {"summary": "Export proposal", "approach": "Implement CSV export", "assumptions": ["CSV"]},
        },
    )
    response = client.post("/projects/generate", json=valid_payload())
    assert response.status_code == 200
    result = response.json()
    assert result["analysis_mode"] == "groq"
    assert result["requirements"][0]["id"] == "REQ-001"
    assert result["totals"] == {"low": 2, "likely": 4, "high": 6}
    assert result["proposal"]["summary"] == "Export proposal"


def test_invalid_model_output_uses_safe_fallback(monkeypatch):
    monkeypatch.setattr(main, "generate_with_groq", lambda text, title: {"requirements": "not a list"})
    result = client.post("/projects/generate", json=valid_payload()).json()
    assert result["analysis_mode"] == "fallback"
    assert result["warning"]
    assert result["proposal"]["commercial_terms"] is None


def test_compare_uses_only_latest_approved_baseline_and_persists_history():
    first = client.post("/projects/generate", json=valid_payload()).json()
    approval = client.post(
        "/projects/test-project/approve",
        json={"version_id": first["version_id"]},
    )
    assert approval.status_code == 200

    second = client.post(
        "/projects/generate",
        json=valid_payload(transcript="Client: Add a reporting dashboard."),
    ).json()
    assert second["version_id"] != first["version_id"]
    followup = client.post(
        "/projects/compare",
        json=valid_payload(
            transcript="Client: Add a reporting dashboard.",
            baseline_requirements=[{"id": "CLIENT-DRAFT", "description": "Unapproved draft"}],
        ),
    )
    assert followup.status_code == 200
    assert followup.json()["baseline_version_id"] == first["version_id"]
    assert followup.json()["baseline_count"] == len(first["requirements"])
    assert any(change["type"] == "added" for change in followup.json()["changes"])

    project = client.get("/projects/test-project").json()
    assert project["approved_version_id"] == first["version_id"]
    assert len(project["versions"]) == 2
    assert project["versions"][1]["approved"] is True
    assert project["versions"][0]["approved"] is False
    assert len(project["approvals"]) == 1
    assert project["comparisons"][0]["baseline_version_id"] == first["version_id"]
    assert len(project["transcripts"]) == 3
    assert client.get("/projects").json()["projects"][0]["project_id"] == "test-project"
    assert client.get("/projects/list").json()["projects"][0]["project_id"] == "test-project"


def test_compare_requires_approved_baseline():
    client.post("/projects/generate", json=valid_payload())
    response = client.post("/projects/compare", json=valid_payload(baseline_requirements=[{"id": "REQ-X"}]))
    assert response.status_code == 409


def test_approval_rejects_version_from_another_project():
    first = client.post("/projects/generate", json=valid_payload()).json()
    response = client.post(
        "/projects/another-project/approve",
        json={"version_id": first["version_id"]},
    )
    assert response.status_code == 404


def test_inputs_are_validated_before_processing():
    assert client.post("/projects/generate", json=valid_payload(project_id="unsafe/id")).status_code == 422
    assert client.post("/projects/generate", json=valid_payload(transcript="  ")).status_code == 422
    assert client.post("/projects/generate", json=valid_payload(meeting_date="yesterday")).status_code == 422


def test_access_token_is_optional_locally_and_required_when_configured(monkeypatch):
    assert client.get("/projects").status_code == 200
    monkeypatch.setenv("API_ACCESS_TOKEN", "test-secret")
    assert client.get("/projects").status_code == 401
    assert client.get("/projects", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.get("/projects", headers={"Authorization": "Bearer test-secret"}).status_code == 200


def test_knowledge_brain_insufficient_and_unavailable_are_clarification(monkeypatch):
    class MockResponse:
        def __init__(self, data):
            self.data = data

        def raise_for_status(self):
            return None

        def json(self):
            return self.data

    monkeypatch.setenv("KNOWLEDGE_API_URL", "http://knowledge.test/")
    monkeypatch.setenv("API_ACCESS_TOKEN", "shared-token")
    observed = {}

    def fake_post(url, **kwargs):
        observed["url"] = url
        observed["headers"] = kwargs["headers"]
        return MockResponse({"status": "insufficient_evidence", "sources": []})

    monkeypatch.setattr(main.httpx, "post", fake_post)
    result = REAL_CHECK_REQUIREMENT("unknown requirement")
    assert observed["url"] == "http://knowledge.test/query"
    assert observed["headers"]["Authorization"] == "Bearer shared-token"
    assert result["classification"] == "Needs clarification"

    def fail_post(*args, **kwargs):
        raise httpx.ConnectError("unavailable")

    monkeypatch.setattr(main.httpx, "post", fail_post)
    unavailable = REAL_CHECK_REQUIREMENT("unknown requirement")
    assert unavailable["classification"] == "Needs clarification"
    assert "unavailable" in unavailable["reason"].lower()


def test_scope_api_allows_local_frontend_origin():
    response = client.options(
        "/projects/generate",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
