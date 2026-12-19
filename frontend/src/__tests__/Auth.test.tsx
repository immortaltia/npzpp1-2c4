import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Login } from "../pages/Login";
import { Register } from "../pages/Register";
import { setAuth } from "../test/mockAuth";
import { renderWithRouter } from "../test/render";

vi.mock("../context/AuthContext", async () => (await import("../test/mockAuth")).authModule);

describe("Login page", () => {
  let auth: ReturnType<typeof setAuth>;

  beforeEach(() => {
    auth = setAuth(null);
  });

  it("signs in with the entered credentials and returns to the home page", async () => {
    auth.login.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderWithRouter(<Login />, { path: "/login", route: "/login" });

    await user.type(screen.getByLabelText("Email"), "ann@example.com");
    await user.type(screen.getByLabelText("Password"), "secret123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(auth.login).toHaveBeenCalledWith("ann@example.com", "secret123"));
    expect(await screen.findByTestId("location")).toHaveTextContent("/");
  });

  it("shows the server message and stays on the page when sign in fails", async () => {
    auth.login.mockRejectedValue(new Error("Invalid credentials"));
    const user = userEvent.setup();
    renderWithRouter(<Login />, { path: "/login", route: "/login" });

    await user.type(screen.getByLabelText("Email"), "ann@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Invalid credentials")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.queryByTestId("location")).not.toBeInTheDocument();
  });

  it("disables the button while the request is running", async () => {
    let finish!: () => void;
    auth.login.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    renderWithRouter(<Login />, { path: "/login", route: "/login" });
    await user.type(screen.getByLabelText("Email"), "ann@example.com");
    await user.type(screen.getByLabelText("Password"), "secret123");

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.getByTestId("location")).toBeInTheDocument());
  });

  it("links to the registration page", () => {
    renderWithRouter(<Login />, { path: "/login", route: "/login" });

    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/register");
  });
});

describe("Register page", () => {
  let auth: ReturnType<typeof setAuth>;

  beforeEach(() => {
    auth = setAuth(null);
  });

  it("creates the account with name, email and password and returns to the home page", async () => {
    auth.register.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderWithRouter(<Register />, { path: "/register", route: "/register" });

    await user.type(screen.getByLabelText("Full name"), "Ann Shevchenko");
    await user.type(screen.getByLabelText("Email"), "ann@example.com");
    await user.type(screen.getByLabelText("Password"), "secret123");
    await user.click(screen.getByRole("button", { name: /create|join|sign up/i }));

    await waitFor(() =>
      expect(auth.register).toHaveBeenCalledWith("ann@example.com", "secret123", "Ann Shevchenko")
    );
    expect(await screen.findByTestId("location")).toHaveTextContent("/");
  });

  it("requires a password of at least 8 characters", () => {
    renderWithRouter(<Register />, { path: "/register", route: "/register" });

    expect(screen.getByLabelText("Password")).toHaveAttribute("minLength", "8");
  });

  it("shows the server message when registration fails", async () => {
    auth.register.mockRejectedValue(new Error("Email already registered"));
    const user = userEvent.setup();
    renderWithRouter(<Register />, { path: "/register", route: "/register" });

    await user.type(screen.getByLabelText("Full name"), "Ann");
    await user.type(screen.getByLabelText("Email"), "ann@example.com");
    await user.type(screen.getByLabelText("Password"), "secret123");
    await user.click(screen.getByRole("button", { name: /create|join|sign up/i }));

    expect(await screen.findByText("Email already registered")).toBeInTheDocument();
  });
});
