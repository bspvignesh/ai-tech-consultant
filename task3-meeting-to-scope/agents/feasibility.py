import os
from pathlib import Path
from typing import Optional

import httpx
from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[1]
load_dotenv(PROJECT_ROOT.parent / ".env")


def check_requirement(description: str, knowledge_url: Optional[str] = None) -> dict:
    base_url = (
        knowledge_url or os.getenv("KNOWLEDGE_API_URL", "http://127.0.0.1:8004")
    ).rstrip("/")
    headers = {}
    token = os.getenv("API_ACCESS_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        response = httpx.post(
            f"{base_url}/query",
            json={"question": description},
            headers=headers,
            timeout=5,
        )
        response.raise_for_status()
        data = response.json()
        sources = data.get("sources")
        if data.get("status") != "answered" or not isinstance(sources, list) or not sources:
            return {
                "classification": "Needs clarification",
                "evidence": [],
                "reason": "Knowledge Brain did not provide sufficient evidence.",
            }
        return {"classification": "Existing configuration", "evidence": sources}
    except (httpx.HTTPError, ValueError, TypeError, AttributeError):
        return {
            "classification": "Needs clarification",
            "evidence": [],
            "reason": "Knowledge Brain is unavailable or returned an invalid response.",
        }
