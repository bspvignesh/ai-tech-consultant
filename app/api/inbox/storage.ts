import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const databasePath = process.env.INBOX_DB_PATH || join(process.cwd(), "data", "inbox.sqlite");
mkdirSync(join(databasePath, ".."), { recursive: true });

const database = new Database(databasePath);
database.pragma("journal_mode = WAL");
database.exec(`
  CREATE TABLE IF NOT EXISTS inbox_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email_id TEXT NOT NULL,
    category TEXT NOT NULL,
    summary TEXT NOT NULL,
    generated_reply TEXT NOT NULL,
    sources_json TEXT NOT NULL,
    model TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS inbox_drafts_email_idx ON inbox_drafts(email_id, id DESC);
  CREATE TABLE IF NOT EXISTS inbox_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    draft_id INTEGER NOT NULL REFERENCES inbox_drafts(id),
    outcome TEXT NOT NULL CHECK(outcome IN ('approved', 'edited', 'rejected', 'escalated')),
    final_reply TEXT NOT NULL,
    reason TEXT,
    reviewer TEXT NOT NULL,
    unchanged INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS inbox_reviews_draft_idx ON inbox_reviews(draft_id, id DESC);
`);

export type DraftRecord = {
  id: number;
  email_id: string;
  category: string;
  summary: string;
  generated_reply: string;
  sources_json: string;
  model: string;
  prompt_version: string;
  created_at: string;
};

export function saveDraft(record: Omit<DraftRecord, "id">): number {
  const result = database.prepare(`
    INSERT INTO inbox_drafts (email_id, category, summary, generated_reply, sources_json, model, prompt_version, created_at)
    VALUES (@email_id, @category, @summary, @generated_reply, @sources_json, @model, @prompt_version, @created_at)
  `).run(record);
  return Number(result.lastInsertRowid);
}

export function getDraft(id: number): DraftRecord | undefined {
  return database.prepare("SELECT * FROM inbox_drafts WHERE id = ?").get(id) as DraftRecord | undefined;
}

export function saveReview(input: {
  draftId: number;
  outcome: "approved" | "edited" | "rejected" | "escalated";
  finalReply: string;
  reason?: string;
  reviewer: string;
  unchanged: boolean;
}): number {
  const result = database.prepare(`
    INSERT INTO inbox_reviews (draft_id, outcome, final_reply, reason, reviewer, unchanged, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.draftId,
    input.outcome,
    input.finalReply,
    input.reason || null,
    input.reviewer,
    input.unchanged ? 1 : 0,
    new Date().toISOString(),
  );
  return Number(result.lastInsertRowid);
}

export function consecutiveUneditedApprovals(category: string): number {
  const records = database.prepare(`
    SELECT r.outcome, r.unchanged
    FROM inbox_reviews r
    JOIN inbox_drafts d ON d.id = r.draft_id
    WHERE d.category = ?
    ORDER BY r.id DESC
  `).all(category) as Array<{ outcome: string; unchanged: number }>;

  let count = 0;
  for (const record of records) {
    if (record.outcome !== "approved" || record.unchanged !== 1) break;
    count += 1;
  }
  return count;
}

export function listEmailHistory(emailId: string) {
  return database.prepare(`
    SELECT d.id AS draft_id, d.category, d.summary, d.generated_reply, d.sources_json,
           d.model, d.prompt_version, d.created_at AS drafted_at,
           r.outcome, r.final_reply, r.reason, r.reviewer, r.created_at AS reviewed_at
    FROM inbox_drafts d
    LEFT JOIN inbox_reviews r ON r.draft_id = d.id
    WHERE d.email_id = ? AND r.id IS NOT NULL
    ORDER BY d.id DESC, r.id DESC
  `).all(emailId);
}

export function closeDatabase() {
  database.close();
}
