# Evaluation Plan and Results

Groq integration is available, but no live model evaluation or production run was performed for this report. The evaluation records remain pending rather than containing fabricated scores.

## Dataset coverage

- Knowledge Brain: 5 seeded API cases plus 20-row evaluation result template.
- Inbox: 50 realistic emails in `task2-inbox-agent/tests/emails.json`.
- Meeting: 3 stored role-played transcripts.
- Shared result record: `evaluation-results.csv`.

## Model comparison

The required fair comparison must run Claude model A and Claude model B with identical prompts and frozen datasets. Record:

- quality
- median and p95 latency
- cost per task
- retry and failure rates
- human edit and unsafe-action rates

## Actual local test status

Run:

```bash
npm test
```

On Windows PowerShell, run the Python suites from each project directory:

```powershell
Set-Location task1-knowledge-brain
python -m pytest -q
Set-Location ..\task3-meeting-to-scope
python -m pytest -q
```
