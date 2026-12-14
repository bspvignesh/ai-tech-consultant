import { NextResponse } from "next/server";

export const runtime = "nodejs";

function knowledgeUrl() {
  return (process.env.KNOWLEDGE_API_URL || "http://127.0.0.1:8004").replace(/\/+$/, "");
}

function headers() {
  const result: Record<string, string> = { Accept: "application/json" };
  if (process.env.API_ACCESS_TOKEN) result.Authorization = `Bearer ${process.env.API_ACCESS_TOKEN}`;
  return result;
}

export async function GET() {
  try {
    const response = await fetch(`${knowledgeUrl()}/ingestion/status`, {
      headers: headers(),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch {
    return NextResponse.json({ error: "Could not read Knowledge Brain ingestion status." }, { status: 502 });
  }
}

export async function POST() {
  try {
    const response = await fetch(`${knowledgeUrl()}/ingestion/run`, {
      method: "POST",
      headers: headers(),
      signal: AbortSignal.timeout(8000),
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch {
    return NextResponse.json({ error: "Could not start Knowledge Brain ingestion." }, { status: 502 });
  }
}
