import { NextResponse } from "next/server";
import { queryKnowledge } from "../../../../task2-inbox-agent/src/knowledge-client/client";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let payload: { question?: string; context?: string };
  try {
    payload = await request.json() as { question?: string; context?: string };
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (typeof payload.question !== "string" || !payload.question.trim() || payload.question.length > 1000) {
    return NextResponse.json({ error: "Question must contain 1–1000 characters." }, { status: 400 });
  }
  try {
    const baseUrl = process.env.KNOWLEDGE_API_URL
      || process.env.NEXT_PUBLIC_KNOWLEDGE_API_URL
      || "http://127.0.0.1:8004";
    return NextResponse.json(await queryKnowledge(payload.question, baseUrl));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Knowledge service unavailable.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
