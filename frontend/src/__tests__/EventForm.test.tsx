import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import { EventForm } from "../pages/EventForm";
import { makeEvent } from "../test/factories";
import { renderWithRouter } from "../test/render";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const inDays = (days: number) => new Date(Date.now() + days * 86400000);

function renderNew() {
  return renderWithRouter(<EventForm />, { path: "/events/new", route: "/events/new" });
}

async function renderEdit(event = makeEvent({ startDate: inDays(5).toISOString() })) {
  vi.mocked(api.get).mockResolvedValue(event);
  renderWithRouter(<EventForm />, { path: "/events/:id/edit", route: `/events/${event.id}/edit` });
  await screen.findByRole("heading", { name: "Edit event" });
}

function submitForm() {
  fireEvent.submit(screen.getByRole("button", { name: /Publish event|Save changes/ }).closest("form")!);
}

async function fillValidOffline(user: ReturnType<typeof userEvent.setup>, startDate = inDays(3)) {
  await user.type(screen.getByLabelText("Title"), "Board games night");
  await user.type(screen.getByLabelText("Description"), "Bring your favourites");
  fireEvent.change(screen.getByLabelText("Date and time"), { target: { value: toLocalInput(startDate) } });
  await user.type(screen.getByLabelText("Location"), "  Lviv, Rynok 1  ");
}

describe("EventForm (create)", () => {
  beforeEach(() => {
    vi.mocked(api.post).mockReset();
    vi.mocked(api.put).mockReset();
    vi.mocked(api.get).mockReset();
    vi.mocked(api.post).mockResolvedValue(makeEvent({ id: "new1" }));
  });

  it("shows the location field for in-person events and the link field for online ones", async () => {
    const user = userEvent.setup();
    renderNew();

    expect(screen.getByLabelText("Location")).toBeInTheDocument();
    expect(screen.queryByLabelText("Online link")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText("This is an online event"));

    expect(screen.getByLabelText("Online link")).toBeRequired();
    expect(screen.queryByLabelText("Location")).not.toBeInTheDocument();
  });

  it("rejects a start date in the past without calling the API", async () => {
    const user = userEvent.setup();
    renderNew();
    await fillValidOffline(user, inDays(-1));

    submitForm();

    expect(await screen.findByText("Start date must be in the future")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("rejects an empty or invalid date", async () => {
    const user = userEvent.setup();
    renderNew();
    await user.type(screen.getByLabelText("Title"), "Board games night");
    await user.type(screen.getByLabelText("Description"), "Bring your favourites");
    await user.type(screen.getByLabelText("Location"), "Lviv");

    submitForm();

    expect(await screen.findByText("Enter a valid date and time")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("requires a location for in-person events, ignoring blank input", async () => {
    const user = userEvent.setup();
    renderNew();
    await fillValidOffline(user);
    await user.clear(screen.getByLabelText("Location"));
    await user.type(screen.getByLabelText("Location"), "   ");

    submitForm();

    expect(await screen.findByText("Enter the event location")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("requires a link for online events", async () => {
    const user = userEvent.setup();
    renderNew();
    await fillValidOffline(user);
    await user.click(screen.getByLabelText("This is an online event"));

    submitForm();

    expect(await screen.findByText("Enter the link to your online event")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("rejects links and cover images that are not http or https", async () => {
    const user = userEvent.setup();
    renderNew();
    await fillValidOffline(user);
    await user.type(screen.getByLabelText("Cover image URL"), "javascript:alert(1)");

    submitForm();

    expect(await screen.findByText(/Cover image URL must start with http/)).toBeInTheDocument();

    await user.clear(screen.getByLabelText("Cover image URL"));
    await user.click(screen.getByLabelText("This is an online event"));
    await user.type(screen.getByLabelText("Online link"), "ftp://example.com/room");
    submitForm();

    expect(await screen.findByText(/Online link must start with http/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("sends a trimmed location, parsed tags and no link for an in-person event", async () => {
    const user = userEvent.setup();
    renderNew();
    await fillValidOffline(user);
    await user.type(screen.getByLabelText("Tags"), " games , , board ,fun");

    submitForm();

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    const [path, payload] = vi.mocked(api.post).mock.calls[0] as [string, Record<string, unknown>];
    expect(path).toBe("/events");
    expect(payload).toMatchObject({
      title: "Board games night",
      description: "Bring your favourites",
      category: "Music",
      location: "Lviv, Rynok 1",
      isOnline: false,
      tags: ["games", "board", "fun"],
    });
    expect(payload.onlineUrl).toBeUndefined();
    expect(payload.coverImage).toBeUndefined();
    expect(new Date(payload.startDate as string).getTime()).toBeGreaterThan(Date.now());
  });

  it("sends the link and an empty location for an online event even if a venue was typed first", async () => {
    const user = userEvent.setup();
    renderNew();
    await fillValidOffline(user);
    await user.click(screen.getByLabelText("This is an online event"));
    await user.type(screen.getByLabelText("Online link"), " https://meet.example.com/room ");

    submitForm();

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0][1]).toMatchObject({
      isOnline: true,
      location: "",
      onlineUrl: "https://meet.example.com/room",
    });
  });

  it("opens the created event after saving", async () => {
    const user = userEvent.setup();
    renderNew();
    await fillValidOffline(user);

    submitForm();

    expect(await screen.findByTestId("location")).toHaveTextContent("/events/new1");
  });

  it("shows the server error and stays on the form", async () => {
    vi.mocked(api.post).mockRejectedValue(new ApiError("Offline events require a location", 400));
    const user = userEvent.setup();
    renderNew();
    await fillValidOffline(user);

    submitForm();

    expect(await screen.findByText("Offline events require a location")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish event" })).toBeEnabled();
  });
});

describe("EventForm (edit)", () => {
  beforeEach(() => {
    vi.mocked(api.post).mockReset();
    vi.mocked(api.put).mockReset();
    vi.mocked(api.get).mockReset();
    vi.mocked(api.put).mockResolvedValue(makeEvent());
  });

  it("loads the event into the form", async () => {
    await renderEdit(makeEvent({ title: "Existing title", tags: "a,b", coverImage: "https://img.example.com/c.png" }));

    expect(screen.getByLabelText("Title")).toHaveValue("Existing title");
    expect(screen.getByLabelText("Location")).toHaveValue("Kyiv, Khreshchatyk 1");
    expect(screen.getByLabelText("Tags")).toHaveValue("a,b");
    expect(screen.getByLabelText("Cover image URL")).toHaveValue("https://img.example.com/c.png");
  });

  it("shows the online link of an online event", async () => {
    await renderEdit(makeEvent({ isOnline: true, location: "", onlineUrl: "https://meet.example.com/room" }));

    expect(screen.getByLabelText("This is an online event")).toBeChecked();
    expect(screen.getByLabelText("Online link")).toHaveValue("https://meet.example.com/room");
  });

  it("shows an error with a way back when the event cannot be loaded", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError("Event not found", 404));
    renderWithRouter(<EventForm />, { path: "/events/:id/edit", route: "/events/x/edit" });

    expect(await screen.findByText("Event not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute("href", "/dashboard");
  });

  it("saves changes with PUT and returns to the event", async () => {
    const user = userEvent.setup();
    await renderEdit();
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Renamed");

    submitForm();

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.put).mock.calls[0][0]).toBe("/events/e1");
    expect(vi.mocked(api.put).mock.calls[0][1]).toMatchObject({ title: "Renamed" });
    expect(await screen.findByTestId("location")).toHaveTextContent("/events/e1");
  });

  it("lets the organizer edit an event that has already started when the date is untouched", async () => {
    const user = userEvent.setup();
    await renderEdit(makeEvent({ startDate: inDays(-2).toISOString() }));
    await user.clear(screen.getByLabelText("Description"));
    await user.type(screen.getByLabelText("Description"), "Fixed a typo");

    submitForm();

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Start date must be in the future")).not.toBeInTheDocument();
  });

  it("rejects moving the date of an event into the past", async () => {
    await renderEdit();
    fireEvent.change(screen.getByLabelText("Date and time"), { target: { value: toLocalInput(inDays(-1)) } });

    submitForm();

    expect(await screen.findByText("Start date must be in the future")).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
  });

  it("drops the link when an online event is switched to in-person", async () => {
    const user = userEvent.setup();
    await renderEdit(makeEvent({ isOnline: true, location: "", onlineUrl: "https://meet.example.com/room" }));
    await user.click(screen.getByLabelText("This is an online event"));
    await user.type(screen.getByLabelText("Location"), "Kyiv");

    submitForm();

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(api.put).mock.calls[0][1] as Record<string, unknown>;
    expect(payload).toMatchObject({ isOnline: false, location: "Kyiv" });
    expect(payload.onlineUrl).toBeUndefined();
  });
});
