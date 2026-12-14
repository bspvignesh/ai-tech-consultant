import { NextResponse } from "next/server";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ path: string[] }> };

function getUpstreamUrl(path: string[]) {
  const safePath = path.map(part => encodeURIComponent(part)).join("/");
  return `${process.env.SCOPE_SERVICE_URL || process.env.NEXT_PUBLIC_SCOPE_API_URL || "http://127.0.0.1:8002"}/${safePath}`;
}

function headers() {
  const result: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.API_ACCESS_TOKEN) result.Authorization = `Bearer ${process.env.API_ACCESS_TOKEN}`;
  return result;
}

function allowedPath(path: string[]) {
  return path.join("/") === "projects/generate"
    || path.join("/") === "projects/compare"
    || path.join("/") === "projects"
    || (path.length === 2 && path[0] === "projects" && /^[a-zA-Z0-9_-]+$/.test(path[1]))
    || (path.length === 3 && path[0] === "projects" && /^[a-zA-Z0-9_-]+$/.test(path[1]) && path[2] === "approve");
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { path } = await params;
  if (!allowedPath(path) || path.join("/") === "projects/generate" || path.join("/") === "projects/compare") {
    return NextResponse.json({ error: "Scope API path is not available." }, { status: 404 });
  }
  try {
    const response = await fetch(getUpstreamUrl(path), { headers: headers(), signal: AbortSignal.timeout(12000), cache: "no-store" });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch {
    return NextResponse.json({ error: "Could not reach the Scope service." }, { status: 502 });
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  const { path } = await params;
  if (!allowedPath(path) || path.length !== 2 && path.length !== 3) {
    return NextResponse.json({ error: "Scope API path is not available." }, { status: 404 });
  }
  try {
    const response = await fetch(getUpstreamUrl(path), {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(await request.json()),
      signal: AbortSignal.timeout(90000),
    });
    return NextResponse.json(await response.json(), { status: response.status });
  } catch {
    return NextResponse.json({ error: "Could not reach the Scope service." }, { status: 502 });
  }
}
