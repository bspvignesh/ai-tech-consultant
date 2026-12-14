import { afterEach, describe, expect, it, vi } from "vitest";
import { draftEmail } from "../src/drafting/draft";
import type { KnowledgeResponse } from "../src/knowledge-client/client";

const groundedKnowledge: KnowledgeResponse = {
  answer: "The logo uploader supports PNG files up to 5 MB.",
  status: "answered",
  sources: [{ title: "Logo upload", url: "https://example.test/logo", relevance: 0.9 }],
  confidence: 0.9,
  needs_human: false,
};

describe("Inbox Agent drafting", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("does not draft factual claims when the Knowledge Brain has insufficient evidence", async () => {
    vi.stubEnv("GROQ_API_KEY", "test-key-not-real");
    const result = await draftEmail("Please refund my payment.", {
      ...groundedKnowledge,
      answer: "I do not have enough verified evidence.",
      status: "insufficient_evidence",
      sources: [],
      needs_human: true,
    });

    expect(result.humanApprovalRequired).toBe(true);
    expect(result.riskLevel).toBe("high");
    expect(result.suggestedReply).toContain("specialist");
    expect(result.model).toBe("none");
  });

  it("uses a safe evidence-based fallback without a Groq key", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    const result = await draftEmail("How do I upload my logo?", groundedKnowledge);

    expect(result.suggestedReply).toContain(groundedKnowledge.answer);
    expect(result.evidence).toEqual(groundedKnowledge.sources);
    expect(result.humanApprovalRequired).toBe(true);
    expect(result.model).toBe("retrieval-only");
  });
});
