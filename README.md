# Nexus AI Tech Consultant

A working capstone prototype for grounded product knowledge, customer inbox assistance, and meeting-to-scope generation. It is not a fully production-ready customer-facing system yet; see **Deployment boundaries** below.

## Applications

- **Knowledge Chat:** [app/page.tsx](app/page.tsx) lets you type any question and start/check a polite sitemap import. The five clickable starter questions come from [knowledge_cases.json](task1-knowledge-brain/evaluation/knowledge_cases.json); they are examples, not a limit on what you can ask.
- **Inbox Review:** shows all 50 sample emails from [emails.json](task2-inbox-agent/tests/emails.json). Search by text or filter by category, then select an email to review its draft.
- **Scope Builder:** transcript processing, requirements, estimates, change comparison, and approval.

On a narrow screen, scroll vertically through Inbox Review and Scope Builder; their panels stack to fit. Scroll inside the email list or scope document when that panel contains more content than fits. The chat conversation also scrolls independently.

## Run

Copy `.env.example` to `.env` in the project root, replace the example values, and keep `.env` private. `GROQ_API_KEY` is used by the Knowledge Brain and Inbox draft service. In production, set the app username/password and service token; the app fails closed if production basic-auth credentials are missing. Restart all services after environment changes.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

In separate terminals:

```bash
cd task1-knowledge-brain
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8004
```

```bash
cd task3-meeting-to-scope
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8002
```

The browser calls same-origin Next.js routes; the Next.js server forwards requests to the Python services using private service URLs. This avoids exposing the Groq key or private service endpoints in browser code. Start the initial Knowledge Brain import from the Knowledge Library panel; it reads up to 5,000 sitemap entries at a one-second pace, resumes interrupted runs after service restarts, and refreshes daily. If the sitemap exceeds the configured limit, the run is marked partial and deletions are skipped until the limit is increased. Ingestion stores image URLs, alt text, and captions, but does not inspect image pixels or describe screenshots.

With `GROQ_API_KEY` configured, the Brain writes natural answers based on retrieved article evidence and returns validated citations. Without a key or if Groq is unavailable, the API marks its retrieved-source-only response. Inbox feedback and scope decisions are recorded in SQLite, but email delivery and client proposal delivery are not implemented. Scope generation's fallback is explicitly marked and needs human review.

The local inbox database is stored under `data/` and ignored by Git. For a single-host deployment, mount a persistent disk at that directory. Do not deploy the SQLite-backed inbox on ephemeral/serverless storage or multiple app replicas; use a shared database migration before scaling.

## Single-host deployment with Docker

1. Copy `.env.example` to `.env`.
2. Keep the Groq key private. Set separate long random values for `APP_BASIC_AUTH_PASSWORD` and `API_ACCESS_TOKEN`, and choose a private `APP_BASIC_AUTH_USER`. Change the example placeholders in `.env`; do not deploy with placeholder values.
3. Set `KNOWLEDGE_API_URL=http://knowledge-brain:8004` and `SCOPE_SERVICE_URL=http://meeting-scope:8002` for the Compose network.
4. Build and start the services:

```powershell
docker compose up --build -d
docker compose ps
```

5. Put an HTTPS reverse proxy in front of the local-only web port before sharing it publicly. The three persistent SQLite volumes are for a **single host/replica**; back them up, and move to a shared PostgreSQL database before scaling or using ephemeral hosting.

The Compose setup does not crawl articles automatically at deploy time. Start the initial import from the Knowledge Library panel after checking the source's crawling policy.

## Deployment boundaries

- The Compose configuration is for a **single host and one replica**, with persistent local SQLite volumes. Back up these volumes; use PostgreSQL/shared storage before scaling or moving to ephemeral/serverless hosting.
- Put a maintained HTTPS reverse proxy and firewall in front of the loopback-bound web port. Basic Auth is a shared demo gate, not individual accounts, roles, or an audit identity system.
- Customer email sending, client proposal delivery, payment/quote commitments, and automated inbox sending are deliberately disabled. The inbox approval flow records review and simulated delivery only.
- Screenshot/visual understanding is not implemented. The crawler stores image references and nearby text only.
- Live model quality, latency, cost, provider comparisons, real-mail integration, and public-host deployment have not been independently evaluated. See [EVALS.md](EVALS.md); do not treat the current prototype as a certified production service.

## Validation

Run the suites from the relevant project directory (running pytest at the workspace root mixes Python import roots):

```powershell
npm run build
npm test
npm run lint
Set-Location task1-knowledge-brain
python -m pytest -q
Set-Location ..\task3-meeting-to-scope
python -m pytest -q
```

## Repository structure

See the task directories for Python Knowledge Brain, TypeScript Inbox Agent, Python Meeting-to-Scope, datasets, evaluation data, and tests.
