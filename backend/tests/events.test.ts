import { describe, expect, it } from "vitest";
import { prisma } from "../src/db";
import {
  api,
  bearer,
  createEvent,
  createRsvp,
  createUser,
  futureDate,
  validEventBody,
} from "./helpers";

const SECRET_URL = "https://meet.example.com/secret-room";

describe("POST /api/events", () => {
  it("requires authentication", async () => {
    const res = await api().post("/api/events").send(validEventBody());
    expect(res.status).toBe(401);
  });

  it("creates an event owned by the caller and joins tags", async () => {
    const { user, token } = await createUser();

    const res = await api().post("/api/events").set(...bearer(token)).send(validEventBody());

    expect(res.status).toBe(201);
    expect(res.body.organizerId).toBe(user.id);
    expect(res.body.tags).toBe("node,express");
    expect(await prisma.event.count()).toBe(1);
  });

  it("ignores an organizerId supplied by the client", async () => {
    const { user, token } = await createUser();
    const other = await createUser();

    const res = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(validEventBody({ organizerId: other.user.id }));

    expect(res.status).toBe(201);
    expect(res.body.organizerId).toBe(user.id);
  });

  it("rejects an invalid start date with 400 instead of failing the request", async () => {
    const { token } = await createUser();

    const res = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(validEventBody({ startDate: "not-a-date" }));

    expect(res.status).toBe(400);
    expect(await prisma.event.count()).toBe(0);
  });

  it("rejects non-http(s) URLs for onlineUrl and coverImage", async () => {
    const { token } = await createUser();

    const badOnline = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(validEventBody({ onlineUrl: "javascript:alert(1)" }));
    const badCover = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(validEventBody({ coverImage: "data:text/html,<script>alert(1)</script>" }));

    expect(badOnline.status).toBe(400);
    expect(badCover.status).toBe(400);
    expect(await prisma.event.count()).toBe(0);
  });

  it("rejects missing required fields", async () => {
    const { token } = await createUser();

    const res = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send({ title: "Only a title" });

    expect(res.status).toBe(400);
  });

  it("answers malformed JSON with a 400 JSON error", async () => {
    const { token } = await createUser();

    const res = await api()
      .post("/api/events")
      .set(...bearer(token))
      .set("Content-Type", "application/json")
      .send("{broken");

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Invalid request" });
  });
});

describe("online URL visibility", () => {
  async function setup() {
    const organizer = await createUser();
    const going = await createUser();
    const interested = await createUser();
    const notGoing = await createUser();
    const stranger = await createUser();
    const event = await createEvent(organizer.user.id, {
      isOnline: true,
      onlineUrl: SECRET_URL,
    });
    await createRsvp(going.user.id, event.id, "GOING");
    await createRsvp(interested.user.id, event.id, "INTERESTED");
    await createRsvp(notGoing.user.id, event.id, "NOT_GOING");
    return { organizer, going, interested, notGoing, stranger, event };
  }

  it("hides onlineUrl from anonymous visitors", async () => {
    const { event } = await setup();

    const res = await api().get(`/api/events/${event.id}`);

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty("onlineUrl");
    expect(JSON.stringify(res.body)).not.toContain(SECRET_URL);
  });

  it("hides onlineUrl from users without a GOING status", async () => {
    const { event, interested, notGoing, stranger } = await setup();

    for (const { token } of [interested, notGoing, stranger]) {
      const res = await api().get(`/api/events/${event.id}`).set(...bearer(token));
      expect(res.status).toBe(200);
      expect(res.body).not.toHaveProperty("onlineUrl");
    }
  });

  it("hides onlineUrl when the token is invalid", async () => {
    const { event } = await setup();

    const res = await api().get(`/api/events/${event.id}`).set("Authorization", "Bearer garbage");

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty("onlineUrl");
  });

  it("shows onlineUrl to the organizer and to GOING users", async () => {
    const { event, organizer, going } = await setup();

    const asOrganizer = await api().get(`/api/events/${event.id}`).set(...bearer(organizer.token));
    const asGoing = await api().get(`/api/events/${event.id}`).set(...bearer(going.token));

    expect(asOrganizer.body.onlineUrl).toBe(SECRET_URL);
    expect(asGoing.body.onlineUrl).toBe(SECRET_URL);
  });

  it("never exposes onlineUrl in the public list", async () => {
    const { organizer, going } = await setup();

    const anonymous = await api().get("/api/events");
    const asOrganizer = await api().get("/api/events").set(...bearer(organizer.token));
    const asGoing = await api().get("/api/events").set(...bearer(going.token));

    for (const res of [anonymous, asOrganizer, asGoing]) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain(SECRET_URL);
    }
  });

  it("returns 404 for an unknown event", async () => {
    const res = await api().get("/api/events/does-not-exist");
    expect(res.status).toBe(404);
  });
});

describe("GET /api/events filters", () => {
  it("filters by category and mode and sorts by start date", async () => {
    const { user } = await createUser();
    await createEvent(user.id, { title: "Late tech", category: "Tech", startDate: futureDate(10) });
    await createEvent(user.id, { title: "Early tech", category: "Tech", startDate: futureDate(2) });
    await createEvent(user.id, {
      title: "Online art",
      category: "Art",
      isOnline: true,
      startDate: futureDate(5),
    });

    const tech = await api().get("/api/events").query({ category: "Tech" });
    expect(tech.body.items.map((e: { title: string }) => e.title)).toEqual(["Early tech", "Late tech"]);

    const online = await api().get("/api/events").query({ mode: "online" });
    expect(online.body.items.map((e: { title: string }) => e.title)).toEqual(["Online art"]);
  });

  it("rejects an invalid date filter", async () => {
    const res = await api().get("/api/events").query({ from: "garbage" });
    expect(res.status).toBe(400);
  });
});

describe("PUT /api/events/:id", () => {
  it("lets only the organizer edit", async () => {
    const organizer = await createUser();
    const stranger = await createUser();
    const event = await createEvent(organizer.user.id, { title: "Original" });

    const denied = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(stranger.token))
      .send({ title: "Hacked" });
    expect(denied.status).toBe(403);
    expect((await prisma.event.findUnique({ where: { id: event.id } }))!.title).toBe("Original");

    const allowed = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(organizer.token))
      .send({ title: "Updated" });
    expect(allowed.status).toBe(200);
    expect(allowed.body.title).toBe("Updated");
  });

  it("requires authentication and returns 404 for unknown events", async () => {
    const { token } = await createUser();

    const anonymous = await api().put("/api/events/any").send({ title: "x" });
    const unknown = await api()
      .put("/api/events/does-not-exist")
      .set(...bearer(token))
      .send({ title: "x" });

    expect(anonymous.status).toBe(401);
    expect(unknown.status).toBe(404);
  });

  it("rejects a dangerous URL on update", async () => {
    const organizer = await createUser();
    const event = await createEvent(organizer.user.id);

    const res = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(organizer.token))
      .send({ onlineUrl: "javascript:alert(1)" });

    expect(res.status).toBe(400);
  });
});

describe("DELETE /api/events/:id", () => {
  it("requires authentication", async () => {
    const organizer = await createUser();
    const event = await createEvent(organizer.user.id);

    const res = await api().delete(`/api/events/${event.id}`);

    expect(res.status).toBe(401);
    expect(await prisma.event.count()).toBe(1);
  });

  it("forbids deletion by a non-organizer", async () => {
    const organizer = await createUser();
    const stranger = await createUser();
    const event = await createEvent(organizer.user.id);

    const res = await api().delete(`/api/events/${event.id}`).set(...bearer(stranger.token));

    expect(res.status).toBe(403);
    expect(await prisma.event.count()).toBe(1);
  });

  it("deletes the event together with its rsvps and reviews", async () => {
    const organizer = await createUser();
    const guest = await createUser();
    const event = await createEvent(organizer.user.id);
    await createRsvp(guest.user.id, event.id, "GOING");
    await prisma.review.create({
      data: { rating: 5, comment: "Great", userId: guest.user.id, eventId: event.id },
    });

    const res = await api().delete(`/api/events/${event.id}`).set(...bearer(organizer.token));

    expect(res.status).toBe(204);
    expect(await prisma.event.count()).toBe(0);
    expect(await prisma.rsvp.count()).toBe(0);
    expect(await prisma.review.count()).toBe(0);
  });

  it("returns 404 for an unknown event", async () => {
    const { token } = await createUser();
    const res = await api().delete("/api/events/does-not-exist").set(...bearer(token));
    expect(res.status).toBe(404);
  });
});

describe("going counter (_count.rsvps)", () => {
  it("counts only GOING rsvps in the list and in the event details", async () => {
    const organizer = await createUser();
    const going = await createUser();
    const interested = await createUser();
    const notGoing = await createUser();
    const event = await createEvent(organizer.user.id);
    await createRsvp(going.user.id, event.id, "GOING");
    await createRsvp(interested.user.id, event.id, "INTERESTED");
    await createRsvp(notGoing.user.id, event.id, "NOT_GOING");

    const list = await api().get("/api/events");
    expect(list.status).toBe(200);
    expect(list.body.items[0]._count.rsvps).toBe(1);

    const details = await api().get(`/api/events/${event.id}`);
    expect(details.status).toBe(200);
    expect(details.body._count.rsvps).toBe(1);
  });

  it("shows 0 when nobody is going", async () => {
    const organizer = await createUser();
    const guest = await createUser();
    const event = await createEvent(organizer.user.id);
    await createRsvp(guest.user.id, event.id, "INTERESTED");

    const list = await api().get("/api/events");
    expect(list.body.items[0]._count.rsvps).toBe(0);
  });
});
