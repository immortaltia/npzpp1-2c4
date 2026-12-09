import { afterEach, describe, expect, it } from "vitest";
import { parseAllowedOrigins } from "../src/middleware/security";
import { api } from "./helpers";

describe("parseAllowedOrigins", () => {
  it("falls back to the local frontend origin when unset or blank", () => {
    expect(parseAllowedOrigins(undefined)).toEqual(["http://localhost:5173"]);
    expect(parseAllowedOrigins("")).toEqual(["http://localhost:5173"]);
    expect(parseAllowedOrigins(" , ,")).toEqual(["http://localhost:5173"]);
  });

  it("splits, trims and strips trailing slashes", () => {
    expect(parseAllowedOrigins(" https://a.example.com/ , http://b.example.com ")).toEqual([
      "https://a.example.com",
      "http://b.example.com",
    ]);
  });
});

describe("security headers", () => {
  it("sets helmet headers and hides the framework", async () => {
    const res = await api().get("/api/health");

    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBeDefined();
    expect(res.headers["content-security-policy"]).toBeDefined();
    expect(res.headers["strict-transport-security"]).toBeDefined();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("keeps the headers on error responses", async () => {
    const res = await api().get("/api/auth/me");

    expect(res.status).toBe(401);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });
});

describe("CORS", () => {
  it("allows configured origins, including one configured with a trailing slash", async () => {
    for (const origin of ["http://allowed.test", "https://app.allowed.test"]) {
      const res = await api().get("/api/health").set("Origin", origin);
      expect(res.headers["access-control-allow-origin"]).toBe(origin);
    }
  });

  it("does not grant access to other origins", async () => {
    const res = await api().get("/api/health").set("Origin", "http://evil.test");

    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("answers a preflight from an allowed origin with the permitted methods and headers", async () => {
    const res = await api()
      .options("/api/events")
      .set("Origin", "http://allowed.test")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "Authorization, Content-Type");

    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe("http://allowed.test");
    expect(res.headers["access-control-allow-methods"]).toContain("POST");
    expect(res.headers["access-control-allow-headers"]).toContain("Authorization");
  });

  it("does not grant a preflight from a foreign origin", async () => {
    const res = await api()
      .options("/api/events")
      .set("Origin", "http://evil.test")
      .set("Access-Control-Request-Method", "POST");

    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("rate limiting", () => {
  afterEach(() => {
    process.env.RATE_LIMIT_DISABLED = "true";
  });

  it("blocks the 11th failed login attempt with 429", async () => {
    process.env.RATE_LIMIT_DISABLED = "false";
    const attempt = () =>
      api().post("/api/auth/login").send({ email: "nobody@example.com", password: "wrong-password" });

    for (let i = 0; i < 10; i += 1) {
      const res = await attempt();
      expect(res.status).toBe(401);
    }
    const blocked = await attempt();

    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: "Too many attempts. Please try again later." });
  });

  it("blocks the 11th registration attempt with 429", async () => {
    process.env.RATE_LIMIT_DISABLED = "false";
    const attempt = () =>
      api().post("/api/auth/register").send({ email: "bad", password: "x", name: "x" });

    for (let i = 0; i < 10; i += 1) {
      const res = await attempt();
      expect(res.status).toBe(400);
    }
    const blocked = await attempt();

    expect(blocked.status).toBe(429);
  });
});
