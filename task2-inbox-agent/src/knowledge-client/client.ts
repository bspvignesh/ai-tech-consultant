export type KnowledgeResponse = {
  answer: string;
  status: "answered" | "insufficient_evidence";
  sources: Array<{ title: string; url: string; relevance: number }>;
  confidence: number;
  needs_human: boolean;
  answer_mode?: "groq" | "retrieval_only";
  warning?: string | null;
};

export async function queryKnowledge(
  question: string,
  baseUrl = process.env.KNOWLEDGE_API_URL || "http://127.0.0.1:8004",
): Promise<KnowledgeResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (process.env.API_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.API_ACCESS_TOKEN}`;
    const response = await fetch(`${baseUrl}/query`, {
      method: "POST",
      headers,
      body: JSON.stringify({ question }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Knowledge API returned HTTP ${response.status}`);
    return await response.json() as KnowledgeResponse;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Knowledge API request timed out.");
    }
    if (error instanceof TypeError) {
      throw new Error("Could not reach the Knowledge API. Check its address and CORS settings.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
