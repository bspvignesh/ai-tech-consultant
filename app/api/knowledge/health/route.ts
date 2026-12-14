import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const baseUrl = process.env.KNOWLEDGE_API_URL
    || process.env.NEXT_PUBLIC_KNOWLEDGE_API_URL
    || "http://127.0.0.1:8004";
  const headers: Record<string, string> = {};
  if (process.env.API_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.API_ACCESS_TOKEN}`;
  try {
    const response = await fetch(`${baseUrl}/health`, { headers, signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (!response.ok) return NextResponse.json({ status: "unavailable", upstream_status: response.status }, { status: 502 });
    return NextResponse.json(await response.json());
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 502 });
  }
}
