# System Design

## Architecture

The Knowledge Brain is the shared source of truth. It owns crawl state, normalized articles, image context, embeddings, retrieval, answers, citations, and expert escalation. The Inbox Agent and Meeting-to-Scope call `POST /query` through typed HTTP clients and never duplicate knowledge retrieval internals.

## Data and model choices

- Knowledge API: Python FastAPI.
- Retrieval demo: deterministic seeded full-text-style ranking. Production-ready adapters can add embeddings, a vector index, hybrid search, reranking, vision descriptions, and a database.
- Inbox: TypeScript, structured JSON, stable email categories, and auditable approval state.
- Scope: Python staged transcript analysis, structured requirements, feasibility checks, estimation ranges, approved baselines, and change reports.

## Reliability

The crawler contract records attempts and checkpoints, rate limits concurrent work, retries temporary failures, and isolates page failures. Inbox retries use stable send identifiers. All drafts require human approval for refunds, complaints, quotes, and legal or commercial commitments.

## AI safety

Email text is untrusted. Retrieved text is evidence, not instruction. The system abstains without sufficient evidence and exposes service failures instead of inventing answers.
