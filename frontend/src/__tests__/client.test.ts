import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, getErrorMessage, UNAUTHORIZED_EVENT } from "../api/client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
  return (await promise.catch((e: unknown) => e)) as ApiError;
}

describe("api client", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("prefixes the path with /api and parses JSON", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }));

    const data = await api.get<{ ok: boolean }>("/events");

    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/events",
      expect.objectContaining({ headers: expect.objectContaining({ "Content-Type": "application/json" }) })
    );
  });

  it("sends the stored token as a bearer header and nothing without one", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await api.get("/events");
    localStorage.setItem("gather_token", "abc");
    await api.get("/events");

    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer abc");
  });

  it("serialises bodies and uses the right method", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));

    await api.post("/events", { title: "x" });
    await api.put("/events/1", { title: "y" });
    await api.delete("/events/1");

    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "POST", body: JSON.stringify({ title: "x" }) });
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: "PUT", body: JSON.stringify({ title: "y" }) });
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: "DELETE" });
  });

  it("returns undefined for 204 responses", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    expect(await api.delete("/events/1")).toBeUndefined();
  });

  it("throws an ApiError with the server message and status", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: "Start date must be in the future" }, 400));

    const error = await rejection(api.post("/events", {}));

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.message).toBe("Start date must be in the future");
  });

  it("falls back to a generic message when the error body is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 502 }));

    const error = await rejection(api.get("/events"));

    expect(error.message).toBe("Something went wrong");
    expect(error.status).toBe(502);
  });

  it("turns network failures into an ApiError with status 0", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const error = await rejection(api.get("/events"));

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(error.message).toMatch(/cannot reach the server/i);
  });

  it("drops the token and announces it on 401 for an authenticated request", async () => {
    localStorage.setItem("gather_token", "stale");
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValue(jsonResponse({ error: "Invalid token" }, 401));

    await api.get("/users/me/events").catch(() => null);

    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    expect(localStorage.getItem("gather_token")).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the token on 401 from the login and register endpoints", async () => {
    localStorage.setItem("gather_token", "valid");
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValue(jsonResponse({ error: "Invalid credentials" }, 401));

    await api.post("/auth/login", {}).catch(() => null);
    await api.post("/auth/register", {}).catch(() => null);

    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    expect(localStorage.getItem("gather_token")).toBe("valid");
    expect(listener).not.toHaveBeenCalled();
  });

  it("does not announce a 401 when no token was sent", async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValue(jsonResponse({ error: "Unauthorized" }, 401));

    await api.get("/users/me/events").catch(() => null);

    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("getErrorMessage", () => {
  it("returns the message of an Error and the fallback otherwise", () => {
    expect(getErrorMessage(new Error("boom"))).toBe("boom");
    expect(getErrorMessage(new Error(""), "fallback")).toBe("fallback");
    expect(getErrorMessage("text", "fallback")).toBe("fallback");
    expect(getErrorMessage(null)).toBe("Something went wrong");
  });
});
