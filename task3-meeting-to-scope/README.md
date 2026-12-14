# Meeting to Scope API

Task 3 is a FastAPI service that turns meeting transcripts into draft requirements,
effort estimates, open questions, and proposal data. Drafts are not approvals or
commercial commitments. Nothing is sent to a client.

## Run locally

From this directory:

```powershell
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8002
```

The SQLite database defaults to `scope.sqlite3` in this directory. Set
`SCOPE_DB_PATH` to choose another persistent location. Project versions,
transcripts, comparisons, and each approval are stored durably.

## Configuration

The API reads the repository-root `.env` using `python-dotenv`; do not commit or
expose that file.

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | unset | Enables Groq transcript analysis, estimates, and proposal drafting. |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Groq chat-completions model. |
| `KNOWLEDGE_API_URL` | `http://127.0.0.1:8004` | Task 1 Knowledge Brain base URL. |
| `API_ACCESS_TOKEN` | unset | Optional bearer token for Scope API and Task 1 calls. |
| `SCOPE_DB_PATH` | `scope.sqlite3` in this directory | SQLite database location. |

With no Groq key, or if Groq returns unusable data, the API returns a deterministic
transcript-based draft and marks it `analysis_mode: "fallback"` with a warning.
Fallback requirements and acceptance criteria remain unconfirmed. Commercial
terms are never invented. Each generated requirement is checked with Task 1's
`POST /query`. Insufficient evidence and unavailable/invalid responses are
classified as **Needs clarification**, not custom development.

When `API_ACCESS_TOKEN` is configured, send `Authorization: Bearer <token>` to
all Scope API endpoints. Requests to Task 1 use the same token. When unset, the
API remains available for local development without authentication. The Task 2
server-side proxy can add this header without exposing the token to browsers.

## API

All request and response bodies are JSON.

### Generate a draft

`POST /projects/generate`

Required request fields preserve the browser contract:

```json
{
  "project_id": "website-search-upgrade",
  "title": "Website search upgrade",
  "transcript": "Client: Improve product search relevance.",
  "meeting_date": "2026-12-13",
  "baseline_requirements": []
}
```

`baseline_requirements` is accepted for backward compatibility and is not used
as an approved baseline. Existing response fields (`project_id`,
`requirements`, `tasks`, `totals`, `open_questions`, `approval_required`, and
`approved`) remain available. Responses also include proposal data, version
metadata, analysis mode, and warnings.

### Projects and history

* `GET /projects` or `GET /projects/list` lists projects and their current
  approved baseline. `/projects/list` also fits the existing Task 2 proxy route.
* `GET /projects/{project_id}` loads project versions, full transcript history,
  approvals, and saved comparison history.

### Approve a version

`POST /projects/{project_id}/approve`

```json
{"version_id": "the-version-id-returned-by-generate"}
```

Approval is explicit and recorded as an append-only history entry. The latest
approved version becomes the baseline for subsequent comparisons.

### Compare a follow-up

`POST /projects/compare` accepts the same transcript fields. Comparison always
loads the latest approved version from SQLite for that `project_id`; any
client-supplied `baseline_requirements` are ignored. If no approved version
exists, the API returns HTTP 409. Follow-up transcripts and comparison results
are persisted.

No endpoint sends proposals or messages externally.

## Tests

```powershell
python -m pytest -q
```

Tests replace both the Groq model and Knowledge Brain calls with local mocks;
they do not require either service or make outbound network requests.
