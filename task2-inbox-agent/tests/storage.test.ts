import { afterAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { existsSync, unlinkSync } from "node:fs";

const databasePath = join(tmpdir(), `nexus-inbox-${randomUUID()}.sqlite`);
process.env.INBOX_DB_PATH = databasePath;
const storage = await import("../../app/api/inbox/storage");

afterAll(() => {
  storage.closeDatabase();
  for (const suffix of ["", "-shm", "-wal"]) {
    const file = `${databasePath}${suffix}`;
    if (existsSync(file)) unlinkSync(file);
  }
});

describe("Inbox feedback storage", () => {
  it("counts consecutive unchanged approvals and resets on an edit", () => {
    const draftId = storage.saveDraft({
      email_id: "TEST-001",
      category: `safe-test-${randomUUID()}`,
      summary: "test",
      generated_reply: "Thank you.",
      sources_json: "[]",
      model: "test",
      prompt_version: "test-v1",
      created_at: new Date().toISOString(),
    });
    const draft = storage.getDraft(draftId);
    if (!draft) throw new Error("Saved test draft was not found.");
    for (let index = 0; index < 20; index += 1) {
      storage.saveReview({
        draftId,
        outcome: "approved",
        finalReply: draft.generated_reply,
        reviewer: "test",
        unchanged: true,
      });
    }
    expect(storage.consecutiveUneditedApprovals(draft.category)).toBe(20);

    storage.saveReview({
      draftId,
      outcome: "edited",
      finalReply: "An edited reply.",
      reviewer: "test",
      unchanged: false,
    });
    expect(storage.consecutiveUneditedApprovals(draft.category)).toBe(0);
    expect(storage.listEmailHistory("TEST-001")).toHaveLength(21);
  });
});
