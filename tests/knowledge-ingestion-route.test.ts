import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../app/api/knowledge/ingestion/route";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Knowledge Brain ingestion proxy", () => {
  it("forwards status requests with the private service token", async () => {
    vi.stubEnv("KNOWLEDGE_API_URL", "https://brain.example/");
    vi.stubEnv("API_ACCESS_TOKEN", "test-service-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: "running" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "running" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://brain.example/ingestion/status",
      expect.objectContaining({
        headers: { Accept: "application/json", Authorization: "Bearer test-service-token" },
      }),
    );
  });

  it("starts an ingestion run and forwards the service response", async () => {
    vi.stubEnv("KNOWLEDGE_API_URL", "https://brain.example");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: "queued" }), { status: 202 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST();

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: "queued" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://brain.example/ingestion/run",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
