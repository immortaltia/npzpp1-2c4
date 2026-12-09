import { describe, expect, it } from "vitest";
import { prisma } from "../src/db";
import { api, bearer, createEvent, createUser } from "./helpers";

describe("POST /api/events/:id/reviews", () => {
  it("requires authentication", async () => {
    const organizer = await createUser();
    const event = await createEvent(organizer.user.id);

    const res = await api()
      .post(`/api/events/${event.id}/reviews`)
      .send({ rating: 5, comment: "Great" });

    expect(res.status).toBe(401);
  });

  it("creates a review attributed to the caller", async () => {
    const organizer = await createUser();
    const guest = await createUser({ name: "Guest" });
    const event = await createEvent(organizer.user.id);

    const res = await api()
      .post(`/api/events/${event.id}/reviews`)
      .set(...bearer(guest.token))
      .send({ rating: 4, comment: "Nice" });

    expect(res.status).toBe(201);
    expect(res.body.rating).toBe(4);
    expect(res.body.userId).toBe(guest.user.id);
    expect(res.body.user).toEqual({ id: guest.user.id, name: "Guest" });
    expect(await prisma.review.count()).toBe(1);
  });

  it("rejects ratings outside 1-5 and non-integer ratings", async () => {
    const organizer = await createUser();
    const guest = await createUser();
    const event = await createEvent(organizer.user.id);

    for (const rating of [0, 6, 3.5, "5"]) {
      const res = await api()
        .post(`/api/events/${event.id}/reviews`)
        .set(...bearer(guest.token))
        .send({ rating, comment: "Text" });
      expect(res.status).toBe(400);
    }
    expect(await prisma.review.count()).toBe(0);
  });

  it("rejects an empty comment", async () => {
    const organizer = await createUser();
    const guest = await createUser();
    const event = await createEvent(organizer.user.id);

    const res = await api()
      .post(`/api/events/${event.id}/reviews`)
      .set(...bearer(guest.token))
      .send({ rating: 5, comment: "" });

    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown event", async () => {
    const guest = await createUser();

    const res = await api()
      .post("/api/events/does-not-exist/reviews")
      .set(...bearer(guest.token))
      .send({ rating: 5, comment: "Great" });

    expect(res.status).toBe(404);
  });
});

describe("GET /api/events/:id/reviews", () => {
  it("is public, newest first, and exposes only id and name of authors", async () => {
    const organizer = await createUser();
    const guest = await createUser({ name: "Guest" });
    const event = await createEvent(organizer.user.id);
    await prisma.review.create({
      data: {
        rating: 3,
        comment: "Older",
        userId: guest.user.id,
        eventId: event.id,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      },
    });
    await prisma.review.create({
      data: {
        rating: 5,
        comment: "Newer",
        userId: guest.user.id,
        eventId: event.id,
        createdAt: new Date("2026-02-01T00:00:00Z"),
      },
    });

    const res = await api().get(`/api/events/${event.id}/reviews`);

    expect(res.status).toBe(200);
    expect(res.body.map((r: { comment: string }) => r.comment)).toEqual(["Newer", "Older"]);
    expect(res.body[0].user).toEqual({ id: guest.user.id, name: "Guest" });
  });

  it("returns only reviews of the requested event", async () => {
    const organizer = await createUser();
    const guest = await createUser();
    const first = await createEvent(organizer.user.id);
    const second = await createEvent(organizer.user.id);
    await prisma.review.create({
      data: { rating: 5, comment: "For first", userId: guest.user.id, eventId: first.id },
    });

    const res = await api().get(`/api/events/${second.id}/reviews`);

    expect(res.body).toEqual([]);
  });
});
