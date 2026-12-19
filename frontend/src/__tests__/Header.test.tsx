import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Header } from "../components/Header";
import { setAuth, TEST_USER } from "../test/mockAuth";
import { renderWithRouter } from "../test/render";

vi.mock("../context/AuthContext", async () => (await import("../test/mockAuth")).authModule);

function renderHeader(route = "/") {
  return renderWithRouter(<div>page</div>, { route, path: "/", chrome: <Header /> });
}

describe("Header", () => {
  beforeEach(() => {
    setAuth(null);
  });

  it("offers sign in and registration to visitors", () => {
    renderHeader();

    expect(screen.getByRole("link", { name: "Discover" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Join Gather" })).toHaveAttribute("href", "/register");
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Host an event" })).not.toBeInTheDocument();
  });

  it("shows the member navigation and name to signed-in users", () => {
    setAuth(TEST_USER);
    renderHeader();

    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: "Host an event" })).toHaveAttribute("href", "/events/new");
    expect(screen.getByText("Ann")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("signs the user out", async () => {
    const auth = setAuth(TEST_USER);
    const user = userEvent.setup();
    renderHeader("/");

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(auth.logout).toHaveBeenCalledTimes(1);
  });

  it("has a menu toggle that starts closed and reflects its state", async () => {
    const user = userEvent.setup();
    renderHeader();
    const toggle = screen.getByRole("button", { name: "Open menu" });

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", "header-menu");
    expect(document.getElementById("header-menu")).not.toHaveClass("is-open");

    await user.click(toggle);

    expect(screen.getByRole("button", { name: "Close menu" })).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById("header-menu")).toHaveClass("is-open");

    await user.click(screen.getByRole("button", { name: "Close menu" }));

    expect(document.getElementById("header-menu")).not.toHaveClass("is-open");
  });

  it("closes the menu with Escape", async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.click(screen.getByRole("button", { name: "Open menu" }));

    await user.keyboard("{Escape}");

    expect(document.getElementById("header-menu")).not.toHaveClass("is-open");
    expect(screen.getByRole("button", { name: "Open menu" })).toHaveFocus();
  });

  it("closes the menu after following a link", async () => {
    const user = userEvent.setup();
    renderHeader();
    await user.click(screen.getByRole("button", { name: "Open menu" }));

    await user.click(screen.getByRole("link", { name: "Sign in" }));

    expect(screen.getByTestId("location")).toHaveTextContent("/login");
    expect(document.getElementById("header-menu")).not.toHaveClass("is-open");
  });
});
