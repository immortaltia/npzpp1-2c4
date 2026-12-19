import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProtectedRoute } from "../components/ProtectedRoute";
import { setAuth, TEST_USER } from "../test/mockAuth";
import { renderWithRouter } from "../test/render";

vi.mock("../context/AuthContext", async () => (await import("../test/mockAuth")).authModule);

function renderProtected() {
  return renderWithRouter(
    <ProtectedRoute>
      <p>secret content</p>
    </ProtectedRoute>,
    { path: "/secret", route: "/secret" }
  );
}

describe("ProtectedRoute", () => {
  it("renders nothing while the session is being restored", () => {
    setAuth(null, true);
    const { container } = renderProtected();

    expect(container).toBeEmptyDOMElement();
  });

  it("redirects anonymous visitors to the login page", () => {
    setAuth(null);
    renderProtected();

    expect(screen.queryByText("secret content")).not.toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/login");
  });

  it("renders the content for signed-in users", () => {
    setAuth(TEST_USER);
    renderProtected();

    expect(screen.getByText("secret content")).toBeInTheDocument();
  });
});
