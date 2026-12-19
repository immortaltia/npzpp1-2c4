import { EventItem, Paginated, Review } from "../types";

export function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: "e1",
    title: "Kyiv Tech Meetup",
    description: "Talks and networking",
    coverImage: null,
    startDate: new Date(2027, 0, 10, 15, 30).toISOString(),
    location: "Kyiv, Khreshchatyk 1",
    isOnline: false,
    onlineUrl: null,
    category: "Tech",
    tags: "node,react",
    createdAt: new Date(2026, 11, 1).toISOString(),
    organizerId: "org1",
    organizer: { id: "org1", name: "Olena" },
    _count: { rsvps: 3, reviews: 0 },
    ...overrides,
  };
}

export function makePage(
  items: EventItem[],
  overrides: Partial<Paginated<EventItem>> = {}
): Paginated<EventItem> {
  return {
    items,
    total: items.length,
    page: 1,
    limit: 12,
    totalPages: items.length ? 1 : 0,
    ...overrides,
  };
}

export function makeReview(overrides: Partial<Review> = {}): Review {
  return {
    id: "r1",
    rating: 4,
    comment: "Great evening",
    createdAt: new Date(2027, 0, 11).toISOString(),
    userId: "u2",
    user: { id: "u2", name: "Bohdan" },
    ...overrides,
  };
}
