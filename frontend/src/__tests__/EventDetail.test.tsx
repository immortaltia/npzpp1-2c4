import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import { EventDetail } from "../pages/EventDetail";
import { makeEvent, makeReview } from "../test/factories";
import { setAuth, TEST_USER } from "../test/mockAuth";
import { renderWithRouter } from "../test/render";
import { Attendee, EventItem, Review, Rsvp } from "../types";

vi.mock("../context/AuthContext", async () => (await import("../test/mockAuth")).authModule);
vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

const DAY = 86400000;
const started = () => new Date(Date.now() - 3 * DAY).toISOString();
const upcoming = () => new Date(Date.now() + 3 * DAY).toISOString();

interface Backend {
  event: EventItem;
  attendees: Attendee[];
  reviews: Review[];
  rsvp: Rsvp | null;
}

function makeRsvp(status: Rsvp["status"]): Rsvp {
  return { id: "rs1", status, createdAt: new Date().toISOString(), userId: TEST_USER.id, eventId: "e1" };
}

function mockBackend(overrides: Partial<Backend> = {}): Backend {
  const backend: Backend = {
    event: makeEvent({ startDate: upcoming() }),
    attendees: [],
    reviews: [],
    rsvp: null,
    ...overrides,
  };
  vi.mocked(api.get).mockImplementation(async (path: string) => {
    if (path.endsWith("/attendees")) return backend.attendees as never;
    if (path.endsWith("/reviews")) return backend.reviews as never;
    if (path.endsWith("/rsvp/me")) return backend.rsvp as never;
    return backend.event as never;
  });
  return backend;
}

async function renderDetail() {
  renderWithRouter(<EventDetail />, { path: "/events/:id", route: "/events/e1" });
  await screen.findByRole("heading", { level: 1 });
}

describe("EventDetail", () => {
  beforeEach(() => {
    setAuth(null);
    vi.mocked(api.get).mockReset();
    vi.mocked(api.post).mockReset();
    vi.mocked(api.delete).mockReset();
  });

  describe("loading", () => {
    it("shows the event details, tags and attendee count", async () => {
      mockBackend({
        event: makeEvent({ startDate: upcoming(), tags: "node,react", coverImage: "https://img.example.com/c.png" }),
        attendees: [
          { id: "a1", status: "GOING", user: { id: "u5", name: "Iryna" } },
          { id: "a2", status: "GOING", user: { id: "u6", name: "Taras" } },
        ],
      });
      renderWithRouter(<EventDetail />, { path: "/events/:id", route: "/events/e1" });
      expect(screen.getByText("Loading…")).toBeInTheDocument();

      expect(await screen.findByRole("heading", { level: 1, name: "Kyiv Tech Meetup" })).toBeInTheDocument();
      expect(screen.getByText("Hosted by Olena")).toBeInTheDocument();
      expect(screen.getByText("Kyiv, Khreshchatyk 1")).toBeInTheDocument();
      expect(screen.getByText("2 going")).toBeInTheDocument();
      expect(screen.getByText("Iryna")).toBeInTheDocument();
      expect(screen.getByText("node")).toBeInTheDocument();
      expect(screen.getByText("react")).toBeInTheDocument();
      expect(document.querySelector(".event-detail__cover")).toHaveAttribute("src", "https://img.example.com/c.png");
    });

    it("says so when nobody is going yet", async () => {
      mockBackend();
      await renderDetail();

      expect(screen.getByText("0 going")).toBeInTheDocument();
      expect(screen.getByText("No one yet — be the first.")).toBeInTheDocument();
    });

    it("shows a not-found message with a link back", async () => {
      vi.mocked(api.get).mockRejectedValue(new ApiError("Event not found", 404));
      renderWithRouter(<EventDetail />, { path: "/events/:id", route: "/events/e1" });

      expect(await screen.findByText("Event not found.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Back to events" })).toHaveAttribute("href", "/");
    });

    it("offers to retry after a failure and recovers", async () => {
      vi.mocked(api.get).mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0));
      const user = userEvent.setup();
      renderWithRouter(<EventDetail />, { path: "/events/:id", route: "/events/e1" });
      expect(await screen.findByText("Cannot reach the server.")).toBeInTheDocument();
      mockBackend();

      await user.click(screen.getByRole("button", { name: "Try again" }));

      expect(await screen.findByRole("heading", { level: 1, name: "Kyiv Tech Meetup" })).toBeInTheDocument();
    });
  });

  describe("RSVP", () => {
    it("sends visitors to the login page instead of saving an RSVP", async () => {
      mockBackend();
      const user = userEvent.setup();
      await renderDetail();

      await user.click(screen.getByRole("button", { name: "Going" }));

      expect(api.post).not.toHaveBeenCalled();
      expect(screen.getByTestId("location")).toHaveTextContent("/login");
    });

    it("saves the status, refreshes the counters and highlights the choice", async () => {
      setAuth(TEST_USER);
      const backend = mockBackend();
      vi.mocked(api.post).mockImplementation(async () => {
        backend.rsvp = makeRsvp("GOING");
        backend.attendees = [{ id: "a1", status: "GOING", user: { id: TEST_USER.id, name: "Ann" } }];
        return backend.rsvp as never;
      });
      const user = userEvent.setup();
      await renderDetail();

      await user.click(screen.getByRole("button", { name: "Going" }));

      await waitFor(() => expect(screen.getByText("1 going")).toBeInTheDocument());
      expect(api.post).toHaveBeenCalledWith("/events/e1/rsvp", { status: "GOING" });
      expect(screen.getByRole("button", { name: "Going" })).toHaveClass("btn-primary");
      expect(screen.getByRole("button", { name: "Interested" })).toHaveClass("btn-outline");
    });

    it("shows the current status of the member when the page opens", async () => {
      setAuth(TEST_USER);
      mockBackend({ rsvp: makeRsvp("INTERESTED") });
      await renderDetail();

      expect(screen.getByRole("button", { name: "Interested" })).toHaveClass("btn-primary");
    });

    it("shows an error when the RSVP cannot be saved", async () => {
      setAuth(TEST_USER);
      mockBackend();
      vi.mocked(api.post).mockRejectedValue(new ApiError("Cannot reach the server.", 0));
      const user = userEvent.setup();
      await renderDetail();

      await user.click(screen.getByRole("button", { name: "Going" }));

      expect(await screen.findByText("Cannot reach the server.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Going" })).toBeEnabled();
    });
  });

  describe("organizer actions", () => {
    const ownEvent = () => makeEvent({ organizerId: TEST_USER.id, startDate: upcoming() });

    it("shows Edit and Delete instead of RSVP buttons", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: ownEvent() });
      await renderDetail();

      expect(screen.getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/events/e1/edit");
      expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Going" })).not.toBeInTheDocument();
    });

    it("hides organizer actions from other members", async () => {
      setAuth(TEST_USER);
      mockBackend();
      await renderDetail();

      expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    });

    it("does nothing when the deletion is not confirmed", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: ownEvent() });
      vi.spyOn(window, "confirm").mockReturnValue(false);
      const user = userEvent.setup();
      await renderDetail();

      await user.click(screen.getByRole("button", { name: "Delete" }));

      expect(api.delete).not.toHaveBeenCalled();
    });

    it("deletes the event and goes to the dashboard after confirmation", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: ownEvent() });
      vi.spyOn(window, "confirm").mockReturnValue(true);
      vi.mocked(api.delete).mockResolvedValue(undefined as never);
      const user = userEvent.setup();
      await renderDetail();

      await user.click(screen.getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/events/e1"));
      expect(await screen.findByTestId("location")).toHaveTextContent("/dashboard");
    });

    it("keeps the page and shows the error when deletion fails", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: ownEvent() });
      vi.spyOn(window, "confirm").mockReturnValue(true);
      vi.mocked(api.delete).mockRejectedValue(new ApiError("Forbidden", 403));
      const user = userEvent.setup();
      await renderDetail();

      await user.click(screen.getByRole("button", { name: "Delete" }));

      expect(await screen.findByText("Forbidden")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    });
  });

  describe("online link", () => {
    const onlineEvent = (overrides: Partial<EventItem> = {}) =>
      makeEvent({
        startDate: upcoming(),
        isOnline: true,
        location: "",
        onlineUrl: "https://meet.example.com/room",
        ...overrides,
      });

    it("says the event is online instead of showing a venue", async () => {
      mockBackend({ event: onlineEvent() });
      await renderDetail();

      expect(screen.getByText("Online event")).toBeInTheDocument();
    });

    it("is shown to members who are going", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: onlineEvent(), rsvp: makeRsvp("GOING") });
      await renderDetail();

      expect(screen.getByRole("link", { name: "https://meet.example.com/room" })).toBeInTheDocument();
    });

    it("is shown to the organizer", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: onlineEvent({ organizerId: TEST_USER.id }) });
      await renderDetail();

      expect(screen.getByRole("link", { name: "https://meet.example.com/room" })).toBeInTheDocument();
    });

    it("is hidden from visitors", async () => {
      mockBackend({ event: onlineEvent() });
      await renderDetail();

      expect(screen.queryByText(/Join link/)).not.toBeInTheDocument();
    });

    it("is hidden from members who are only interested", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: onlineEvent(), rsvp: makeRsvp("INTERESTED") });
      await renderDetail();

      expect(screen.queryByText(/Join link/)).not.toBeInTheDocument();
    });

    it("is never rendered as a link when it is not an http or https address", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: onlineEvent({ onlineUrl: "javascript:alert(1)" }), rsvp: makeRsvp("GOING") });
      await renderDetail();

      expect(screen.queryByText(/Join link/)).not.toBeInTheDocument();
      expect(document.querySelector("a[href^='javascript']")).toBeNull();
    });
  });

  describe("reviews", () => {
    const reviewForm = () => screen.queryByRole("button", { name: "Post review" });

    it("shows existing reviews with their average rating", async () => {
      mockBackend({
        reviews: [
          makeReview({ id: "r1", rating: 5, comment: "Loved it", user: { id: "u2", name: "Bohdan" } }),
          makeReview({ id: "r2", rating: 4, comment: "Good", user: { id: "u3", name: "Iryna" } }),
        ],
      });
      await renderDetail();

      expect(screen.getByRole("heading", { level: 2, name: /Reviews/ })).toHaveTextContent("4.5 / 5");
      expect(screen.getByText("Loved it")).toBeInTheDocument();
      expect(screen.getByText("Iryna")).toBeInTheDocument();
    });

    it("says there are no reviews yet", async () => {
      mockBackend();
      await renderDetail();

      expect(screen.getByText("No reviews yet.")).toBeInTheDocument();
    });

    it("offers the form to a member after the event has started", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: makeEvent({ startDate: started() }) });
      await renderDetail();

      expect(reviewForm()).toBeInTheDocument();
      expect(document.querySelector(".event-detail__review-note")).toBeNull();
    });

    it("hides the form and explains why before the event starts", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: makeEvent({ startDate: upcoming() }) });
      await renderDetail();

      expect(reviewForm()).not.toBeInTheDocument();
      expect(screen.getByText("Reviews open once the event has started.")).toBeInTheDocument();
    });

    it("hides the form for the organizer without a note", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: makeEvent({ startDate: started(), organizerId: TEST_USER.id }) });
      await renderDetail();

      expect(reviewForm()).not.toBeInTheDocument();
      expect(document.querySelector(".event-detail__review-note")).toBeNull();
    });

    it("hides the form for visitors without a note", async () => {
      mockBackend({ event: makeEvent({ startDate: started() }) });
      await renderDetail();

      expect(reviewForm()).not.toBeInTheDocument();
      expect(document.querySelector(".event-detail__review-note")).toBeNull();
    });

    it("hides the form once the member has reviewed the event", async () => {
      setAuth(TEST_USER);
      mockBackend({
        event: makeEvent({ startDate: started() }),
        reviews: [makeReview({ user: { id: TEST_USER.id, name: "Ann" }, userId: TEST_USER.id })],
      });
      await renderDetail();

      expect(reviewForm()).not.toBeInTheDocument();
      expect(screen.getByText("You have already reviewed this event.")).toBeInTheDocument();
    });

    it("posts a review, lists it first and replaces the form with a note", async () => {
      setAuth(TEST_USER);
      mockBackend({
        event: makeEvent({ startDate: started() }),
        reviews: [makeReview({ id: "old", comment: "Earlier review" })],
      });
      vi.mocked(api.post).mockResolvedValue(
        makeReview({ id: "mine", rating: 3, comment: "Decent", user: { id: TEST_USER.id, name: "Ann" } })
      );
      const user = userEvent.setup();
      await renderDetail();

      await user.selectOptions(screen.getByLabelText("Rating"), "3");
      await user.type(screen.getByLabelText("Comment"), "Decent");
      await user.click(screen.getByRole("button", { name: "Post review" }));

      await waitFor(() => expect(api.post).toHaveBeenCalledWith("/events/e1/reviews", { rating: 3, comment: "Decent" }));
      const items = within(document.querySelector(".event-detail__review-list") as HTMLElement).getAllByRole("listitem");
      expect(items[0]).toHaveTextContent("Decent");
      expect(items[1]).toHaveTextContent("Earlier review");
      expect(reviewForm()).not.toBeInTheDocument();
      expect(screen.getByText("You have already reviewed this event.")).toBeInTheDocument();
    });

    it("shows the server message when a review is rejected and keeps the typed comment", async () => {
      setAuth(TEST_USER);
      mockBackend({ event: makeEvent({ startDate: started() }) });
      vi.mocked(api.post).mockRejectedValue(new ApiError("You have already reviewed this event", 409));
      const user = userEvent.setup();
      await renderDetail();

      await user.type(screen.getByLabelText("Comment"), "Second try");
      await user.click(screen.getByRole("button", { name: "Post review" }));

      expect(await screen.findByText("You have already reviewed this event")).toBeInTheDocument();
      expect(screen.getByLabelText("Comment")).toHaveValue("Second try");
    });
  });
});
