import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { api } from "../api/client";
import { makeEvent, makePage } from "../test/factories";
import { TEST_USER } from "../test/mockAuth";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

function mockApi() {
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path === "/auth/me") return TEST_USER as never;
    if (path.startsWith("/events?")) return makePage([makeEvent()]) as never;
    if (path.startsWith("/users/me/")) return [] as never;
    return null as never;
  });
}

function open(path: string) {
  window.history.pushState({}, "", path);
  return render(<App />);
}

describe("App routing", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
    mockApi();
  });

  it("shows the event list on the home page", async () => {
    open("/");

    expect(await screen.findByRole("heading", { name: "Kyiv Tech Meetup" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("sends anonymous visitors from protected pages to the login page", async () => {
    open("/dashboard");

    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/login");
  });

  it("protects the event form for anonymous visitors", async () => {
    open("/events/new");

    expect(await screen.findByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
  });

  it("opens the dashboard for a signed-in user and shows their name in the header", async () => {
    localStorage.setItem("gather_token", "t");
    open("/dashboard");

    expect(await screen.findByRole("heading", { name: "Your dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Ann")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("opens the registration page", async () => {
    open("/register");

    expect(await screen.findByRole("heading", { name: "Join Gather" })).toBeInTheDocument();
  });
});
