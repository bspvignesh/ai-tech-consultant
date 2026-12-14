# Knowledge Brain

FastAPI knowledge service. It retrieves relevant articles first, then optionally asks Groq to write a natural answer using only that evidence. The API validates the model's cited source IDs before returning an AI-written answer. When Groq is not configured or unavailable, the response explicitly identifies itself as retrieved source text.

## Run

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

## Configure Groq

1. Copy the project-root `.env.example` to `.env`.
2. Replace `GROQ_API_KEY` with your own key from the Groq Console. Keep `.env` private and never paste the key into frontend code or commit it.
3. Optionally change `GROQ_MODEL` if Groq's available model list changes.
4. Restart the Knowledge Brain API after saving `.env`.

The API reads the key on the server. It does not expose the key to the browser. `/health` reports whether a key is configured, not the key itself. Without a key, `/query` still works in retrieval-only mode.

The service exposes `/query`, `/ingestion/run`, `/ingestion/status`, `/escalations`, and `/health`. New databases are empty until an ingestion run completes. Start the initial import with `POST /ingestion/run`; check `GET /ingestion/status` until it completes. Ingestion reads the public sitemap, stores page text and image references, and refreshes daily. The default crawl limit is 5,000 pages with a one-second pause between article requests. If that limit is reached, the run is marked partial and it deliberately does not remove any articles; increase `KNOWLEDGE_BRAIN_INGESTION_LIMIT` and run it again. Interrupted queued/running runs resume when the service restarts. When an expert resolves an escalation, the answer is indexed alongside the question as an internal knowledge source and survives normal sitemap refreshes.

## Image evidence

Ingestion persists each article image's resolved source URL, article URL, alt text, and nearby `<figcaption>` text in SQLite. It does not download images or infer visual contents. Groq vision/screenshot understanding is **unimplemented**: the current Groq text generation receives article text and URL metadata only and does not claim to understand images.

## Deployment authentication

For local development, no access token is required. To protect a deployed API, set `API_ACCESS_TOKEN` on the server and send `Authorization: Bearer <token>` on every non-health endpoint. `/health` remains public for probes. The token is never returned by the API; browser clients should call the Knowledge Brain through a server-side proxy that adds the bearer header.

Dependent applications can use `KNOWLEDGE_API_URL` to configure the base URL of this service. The Knowledge Brain API itself does not read that variable.
