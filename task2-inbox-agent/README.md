# Inbox Agent

TypeScript implementation of email classification, Knowledge Brain integration, structured drafting, human approval, feedback, and consecutive approval tracking.

The Next.js server endpoints in `app/api/inbox` fetch the sample email content, call the Knowledge Brain, create an evidence-based draft, and save draft/review records in SQLite. `src/knowledge-client/client.ts` is the typed Task 1 API client; it is called server-side so browser code does not receive service credentials.

The UI's 50 sample conversations are stored in `tests/emails.json` and displayed in Inbox Review. Search and category filters are available above the list. These are sample cases, not real customer emails.

Human approval/rejection/edited content is recorded in `data/inbox.sqlite` (configurable with `INBOX_DB_PATH`). The unchanged-approval counter is persisted and audited by category. Twenty unchanged approvals can make a non-protected category eligible for a controlled trial; automatic sending is deliberately disabled, and refund, quote, complaint, and project categories remain protected. Email delivery is simulated until a real mail provider and operational safeguards are configured.
