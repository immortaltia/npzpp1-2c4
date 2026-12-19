import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import { Dashboard } from "../pages/Dashboard";
import { makeEvent } from "../test/factories";
import { renderWithRouter } from "../test/render";
import { RsvpWithEvent } from "../types";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

function rsvp(status: RsvpWithEvent["status"], id: string, title: string): RsvpWithEvent {
  return {
    id,
    status,
    createdAt: new Date().toISOString(),
    userId: "u1",
    eventId: id,
    event: makeEvent({ id, title }),
  };
}

function mockLists(events = [makeEvent()], rsvps: RsvpWithEvent[] = []) {
  vi.mocked(api.get).mockImplementation(async (path: string) =>
    (path === "/users/me/events" ? events : rsvps) as never
  );
}

const renderDashboard = () => renderWithRouter(<Dashboard />, { path: "/dashboard", route: "/dashboard" });

describe("Dashboard", () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset();
  });

  it("lists hosted events with date and RSVP count", async () => {
    mockLists([makeEvent({ id: "e7", title: "My meetup", _count: { rsvps: 4, reviews: 0 } })]);
    renderDashboard();

    const link = await screen.findByRole("link", { name: "My meetup" });
    expect(link).toHaveAttribute("href", "/events/e7");
    const item = link.closest("li") as HTMLElement;
    expect(within(item).getByText("10 Jan 2027")).toBeInTheDocument();
    expect(within(item).getByText("4 RSVPs")).toBeInTheDocument();
  });

  it("lists attended events with a readable status", async () => {
    mockLists([], [rsvp("GOING", "a", "Concert"), rsvp("NOT_GOING", "b", "Lecture")]);
    renderDashboard();

    expect(await screen.findByRole("link", { name: "Concert" })).toBeInTheDocument();
    expect(screen.getByText("going")).toBeInTheDocument();
    expect(screen.getByText("not going")).toBeInTheDocument();
  });

  it("shows friendly empty states", async () => {
    mockLists([], []);
    renderDashboard();

    expect(await screen.findByText(/You haven't hosted anything yet/)).toBeInTheDocument();
    expect(screen.getByText(/No RSVPs yet/)).toBeInTheDocument();
  });

  it("links to creating an event", async () => {
    mockLists();
    renderDashboard();

    expect(await screen.findByRole("link", { name: "Host an event" })).toHaveAttribute("href", "/events/new");
  });

  it("shows the error and loads again on request", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError("Cannot reach the server.", 0));
    const user = userEvent.setup();
    renderDashboard();
    expect(await screen.findByText("Cannot reach the server.")).toBeInTheDocument();
    mockLists([makeEvent({ title: "Recovered" })]);

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("link", { name: "Recovered" })).toBeInTheDocument();
  });
});
