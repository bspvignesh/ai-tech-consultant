import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const baseUrl = process.env.KNOWLEDGE_API_URL
    || process.env.NEXT_PUBLIC_KNOWLEDGE_API_URL
    || "http://127.0.0.1:8004";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.API_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.API_ACCESS_TOKEN}`;
  try {
    const response = await fetch(`${baseUrl}/escalations`, {
      method: "POST",
      headers,
      body: JSON.stringify(await request.json()),
      signal: AbortSignal.timeout(8000),
    });
    const body = await response.json();
    return NextResponse.json(body, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Knowledge service unavailable.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
