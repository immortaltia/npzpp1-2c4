import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, UNAUTHORIZED_EVENT } from "../api/client";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { TEST_USER } from "../test/mockAuth";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

function Probe() {
  const { user, loading, login, register, logout } = useAuth();
  return (
    <div>
      <p data-testid="state">{loading ? "loading" : user ? `user:${user.name}` : "anonymous"}</p>
      <button onClick={() => login("ann@example.com", "secret123").catch(() => null)}>login</button>
      <button onClick={() => register("ann@example.com", "secret123", "Ann").catch(() => null)}>register</button>
      <button onClick={logout}>logout</button>
    </div>
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>
  );
}

describe("AuthProvider", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
    vi.mocked(api.post).mockReset();
  });

  it("is anonymous without a stored token and does not call the API", async () => {
    renderProvider();

    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("anonymous"));
    expect(api.get).not.toHaveBeenCalled();
  });

  it("restores the user from a stored token", async () => {
    localStorage.setItem("gather_token", "t");
    vi.mocked(api.get).mockResolvedValue(TEST_USER);

    renderProvider();

    expect(screen.getByTestId("state")).toHaveTextContent("loading");
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("user:Ann"));
    expect(api.get).toHaveBeenCalledWith("/auth/me");
  });

  it("discards a token the server rejects", async () => {
    localStorage.setItem("gather_token", "stale");
    vi.mocked(api.get).mockRejectedValue(new ApiError("Invalid token", 401));

    renderProvider();

    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("anonymous"));
    expect(localStorage.getItem("gather_token")).toBeNull();
  });

  it("stores the token and the user after login", async () => {
    vi.mocked(api.post).mockResolvedValue({ token: "new-token", user: TEST_USER });
    const user = userEvent.setup();
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("anonymous"));

    await user.click(screen.getByText("login"));

    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("user:Ann"));
    expect(localStorage.getItem("gather_token")).toBe("new-token");
    expect(api.post).toHaveBeenCalledWith("/auth/login", { email: "ann@example.com", password: "secret123" });
  });

  it("stays anonymous and stores nothing when login fails", async () => {
    vi.mocked(api.post).mockRejectedValue(new ApiError("Invalid credentials", 401));
    const user = userEvent.setup();
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("anonymous"));

    await user.click(screen.getByText("login"));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(screen.getByTestId("state")).toHaveTextContent("anonymous");
    expect(localStorage.getItem("gather_token")).toBeNull();
  });

  it("registers a user and signs them in", async () => {
    vi.mocked(api.post).mockResolvedValue({ token: "reg-token", user: TEST_USER });
    const user = userEvent.setup();
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("anonymous"));

    await user.click(screen.getByText("register"));

    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("user:Ann"));
    expect(localStorage.getItem("gather_token")).toBe("reg-token");
    expect(api.post).toHaveBeenCalledWith("/auth/register", {
      email: "ann@example.com",
      password: "secret123",
      name: "Ann",
    });
  });

  it("clears the user and the token on logout", async () => {
    localStorage.setItem("gather_token", "t");
    vi.mocked(api.get).mockResolvedValue(TEST_USER);
    const user = userEvent.setup();
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("user:Ann"));

    await user.click(screen.getByText("logout"));

    expect(screen.getByTestId("state")).toHaveTextContent("anonymous");
    expect(localStorage.getItem("gather_token")).toBeNull();
  });

  it("signs the user out when the API client reports an expired session", async () => {
    localStorage.setItem("gather_token", "t");
    vi.mocked(api.get).mockResolvedValue(TEST_USER);
    renderProvider();
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("user:Ann"));

    act(() => {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    });

    expect(screen.getByTestId("state")).toHaveTextContent("anonymous");
  });
});

describe("useAuth", () => {
  it("throws outside of the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(() => render(<Probe />)).toThrow("useAuth must be used within AuthProvider");

    spy.mockRestore();
  });
});
