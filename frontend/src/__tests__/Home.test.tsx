import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import { Home } from "../pages/Home";
import { makeEvent, makePage } from "../test/factories";
import { renderWithRouter } from "../test/render";

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return { ...actual, api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } };
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const requested = () => vi.mocked(api.get).mock.calls.map((call) => call[0]);

function setup() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderWithRouter(<Home />);
  return user;
}

describe("Home", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(api.get).mockReset();
    vi.mocked(api.get).mockResolvedValue(makePage([makeEvent()]));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads the first page and renders the events", async () => {
    setup();

    expect(screen.getByText("Loading events…")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Kyiv Tech Meetup" })).toBeInTheDocument();
    expect(requested()).toEqual(["/events?page=1&limit=12"]);
    expect(screen.queryByText("Loading events…")).not.toBeInTheDocument();
  });

  it("explains that nothing matches when the list is empty", async () => {
    vi.mocked(api.get).mockResolvedValue(makePage([]));
    setup();

    expect(await screen.findByText(/No events match yet/)).toBeInTheDocument();
  });

  it("shows the server error instead of an empty-state message", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError("Cannot reach the server.", 0));
    setup();

    expect(await screen.findByText("Cannot reach the server.")).toBeInTheDocument();
    expect(screen.queryByText(/No events match yet/)).not.toBeInTheDocument();
  });

  it("waits for a pause in typing before searching", async () => {
    const user = setup();
    await screen.findByRole("heading", { name: "Kyiv Tech Meetup" });

    await user.type(screen.getByPlaceholderText(/Search events/), "kyiv");
    expect(requested()).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(requested()).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    await waitFor(() => expect(requested()).toHaveLength(2));
    expect(requested()[1]).toBe("/events?search=kyiv&page=1&limit=12");
  });

  it("encodes the search term and ignores surrounding spaces", async () => {
    const user = setup();
    await screen.findByRole("heading", { name: "Kyiv Tech Meetup" });

    await user.type(screen.getByPlaceholderText(/Search events/), "  Київ & кава ");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    await waitFor(() => expect(requested()).toHaveLength(2));
    const params = new URLSearchParams(requested()[1].split("?")[1]);
    expect(params.get("search")).toBe("Київ & кава");
  });

  it("does not search for a blank input", async () => {
    const user = setup();
    await screen.findByRole("heading", { name: "Kyiv Tech Meetup" });

    await user.type(screen.getByPlaceholderText(/Search events/), "   ");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(requested()).toHaveLength(1);
  });

  it("filters by category and by mode", async () => {
    const user = setup();
    await screen.findByRole("heading", { name: "Kyiv Tech Meetup" });
    const [category, mode] = screen.getAllByRole("combobox");

    await user.selectOptions(category, "Tech");
    await waitFor(() => expect(requested()).toHaveLength(2));
    await user.selectOptions(mode, "online");
    await waitFor(() => expect(requested()).toHaveLength(3));

    expect(requested()[1]).toBe("/events?category=Tech&page=1&limit=12");
    expect(requested()[2]).toBe("/events?category=Tech&mode=online&page=1&limit=12");
  });

  it("shows the page counter and requests the next page", async () => {
    vi.mocked(api.get).mockResolvedValue(makePage([makeEvent()], { totalPages: 3, total: 30 }));
    const user = setup();

    expect(await screen.findByText("Page 1 of 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => expect(requested()).toHaveLength(2));
    expect(requested()[1]).toBe("/events?page=2&limit=12");
    expect(window.scrollTo).toHaveBeenCalled();
    expect(await screen.findByText("Page 2 of 3")).toBeInTheDocument();
  });

  it("hides the pager when everything fits on one page", async () => {
    setup();
    await screen.findByRole("heading", { name: "Kyiv Tech Meetup" });

    expect(screen.queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
  });

  it("goes back to the first page with a single request when a filter changes", async () => {
    vi.mocked(api.get).mockResolvedValue(makePage([makeEvent()], { totalPages: 3, total: 30 }));
    const user = setup();
    await screen.findByText("Page 1 of 3");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Page 2 of 3");
    const before = requested().length;

    await user.selectOptions(screen.getAllByRole("combobox")[0], "Art");

    await waitFor(() => expect(requested().length).toBe(before + 1));
    expect(requested()[before]).toBe("/events?category=Art&page=1&limit=12");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(requested().length).toBe(before + 1);
  });

  it("steps back to the last existing page when the current one no longer exists", async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce(makePage([makeEvent()], { totalPages: 3, total: 30 }))
      .mockResolvedValueOnce(makePage([], { page: 2, totalPages: 1, total: 5 }))
      .mockResolvedValue(makePage([makeEvent()], { page: 1, totalPages: 1, total: 5 }));
    const user = setup();
    await screen.findByText("Page 1 of 3");

    await user.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => expect(requested()).toHaveLength(3));
    expect(requested()[2]).toBe("/events?page=1&limit=12");
    expect(await screen.findByRole("heading", { name: "Kyiv Tech Meetup" })).toBeInTheDocument();
  });

  it("disables the pager while a page is loading", async () => {
    vi.mocked(api.get).mockResolvedValueOnce(makePage([makeEvent()], { totalPages: 3, total: 30 }));
    const user = setup();
    await screen.findByText("Page 1 of 3");
    const pending = deferred<ReturnType<typeof makePage>>();
    vi.mocked(api.get).mockReturnValueOnce(pending.promise);

    await user.click(screen.getByRole("button", { name: "Next" }));

    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

    await act(async () => {
      pending.resolve(makePage([makeEvent()], { page: 2, totalPages: 3, total: 30 }));
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Next" })).toBeEnabled());
  });

  it("keeps showing the loading state until the latest request finishes", async () => {
    const first = deferred<ReturnType<typeof makePage>>();
    const second = deferred<ReturnType<typeof makePage>>();
    vi.mocked(api.get).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const user = setup();

    await user.selectOptions(screen.getAllByRole("combobox")[0], "Tech");
    await waitFor(() => expect(requested()).toHaveLength(2));
    await act(async () => {
      first.resolve(makePage([makeEvent({ id: "old", title: "Outdated result" })]));
    });

    expect(screen.getByText("Loading events…")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Outdated result" })).not.toBeInTheDocument();

    await act(async () => {
      second.resolve(makePage([makeEvent({ id: "tech", title: "Tech result" })]));
    });

    expect(await screen.findByRole("heading", { name: "Tech result" })).toBeInTheDocument();
    expect(screen.queryByText("Loading events…")).not.toBeInTheDocument();
  });

  it("ignores a late response that belongs to outdated filters", async () => {
    const slow = deferred<ReturnType<typeof makePage>>();
    vi.mocked(api.get)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(makePage([makeEvent({ id: "tech", title: "Tech result" })]));
    const user = setup();

    await user.selectOptions(screen.getAllByRole("combobox")[0], "Tech");
    expect(await screen.findByRole("heading", { name: "Tech result" })).toBeInTheDocument();

    await act(async () => {
      slow.resolve(makePage([makeEvent({ id: "old", title: "Outdated result" })]));
    });

    expect(screen.getByRole("heading", { name: "Tech result" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Outdated result" })).not.toBeInTheDocument();
  });
});
