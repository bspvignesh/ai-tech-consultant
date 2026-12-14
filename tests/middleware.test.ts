import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";

afterEach(() => vi.unstubAllEnvs());

describe("production application access control", () => {
  it("fails closed in production when credentials have not been configured", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_BASIC_AUTH_USER", "");
    vi.stubEnv("APP_BASIC_AUTH_PASSWORD", "");

    const response = proxy(new NextRequest("https://example.test/"));
    expect(response.status).toBe(503);
  });

  it("allows valid basic-auth credentials", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_BASIC_AUTH_USER", "reviewer");
    vi.stubEnv("APP_BASIC_AUTH_PASSWORD", "long-test-password");
    const value = Buffer.from("reviewer:long-test-password").toString("base64");

    const response = proxy(new NextRequest("https://example.test/", {
      headers: { authorization: `Basic ${value}` },
    }));
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("rejects cross-origin browser requests", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_BASIC_AUTH_USER", "reviewer");
    vi.stubEnv("APP_BASIC_AUTH_PASSWORD", "long-test-password");
    const value = Buffer.from("reviewer:long-test-password").toString("base64");

    const response = proxy(new NextRequest("https://example.test/api/inbox", {
      headers: {
        authorization: `Basic ${value}`,
        origin: "https://attacker.test",
      },
    }));
    expect(response.status).toBe(403);
  });
});
