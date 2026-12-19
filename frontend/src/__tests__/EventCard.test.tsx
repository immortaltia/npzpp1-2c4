import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EventCard } from "../components/EventCard";
import { makeEvent } from "../test/factories";
import { renderWithRouter } from "../test/render";

function renderCard(overrides = {}) {
  return renderWithRouter(<EventCard event={makeEvent(overrides)} />);
}

describe("EventCard", () => {
  it("links to the event page", () => {
    renderCard({ id: "abc" });

    expect(screen.getByRole("link")).toHaveAttribute("href", "/events/abc");
  });

  it("shows title, category, organizer and the going counter", () => {
    renderCard();

    expect(screen.getByRole("heading", { name: "Kyiv Tech Meetup" })).toBeInTheDocument();
    expect(screen.getByText("Tech")).toBeInTheDocument();
    expect(screen.getByText("by Olena")).toBeInTheDocument();
    expect(screen.getByText("3 going")).toBeInTheDocument();
  });

  it("shows day, month and 24-hour time", () => {
    renderCard();

    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("Jan")).toBeInTheDocument();
    expect(screen.getByText("15:30")).toBeInTheDocument();
  });

  it("shows the location for in-person events and Online for online ones", () => {
    const { unmount } = renderCard();
    expect(screen.getByText("Kyiv, Khreshchatyk 1")).toBeInTheDocument();
    unmount();

    renderCard({ isOnline: true, location: "" });
    expect(screen.getByText("Online")).toBeInTheDocument();
  });

  it("renders the cover image only when the event has one", () => {
    const { container, unmount } = renderCard();
    expect(container.querySelector("img")).toBeNull();
    unmount();

    const withCover = renderCard({ coverImage: "https://img.example.com/c.png" });
    expect(withCover.container.querySelector("img")).toHaveAttribute("src", "https://img.example.com/c.png");
  });
});
