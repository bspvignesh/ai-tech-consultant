import { afterEach, describe, expect, it, vi } from "vitest";
import { queryKnowledge } from "../src/knowledge-client/client";

describe("Knowledge Brain API client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns grounded answers and source citations from the API", async () => {
    const result = {
      answer: "Use Settings > Domains.",
      status: "answered",
      sources: [{ title: "Domain setup", url: "https://example.test/domain", relevance: 0.9 }],
      confidence: 0.9,
      needs_human: false,
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(result), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(queryKnowledge("How to update a domain?", "http://127.0.0.1:8004")).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8004/query",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows a clear error for API failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Unavailable", { status: 503 })));
    await expect(queryKnowledge("Question", "http://127.0.0.1:8004")).rejects.toThrow("HTTP 503");
  });
});
