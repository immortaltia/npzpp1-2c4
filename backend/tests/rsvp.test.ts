import { describe, expect, it } from "vitest";
import { prisma } from "../src/db";
import { api, bearer, createEvent, createRsvp, createUser } from "./helpers";

describe("POST /api/events/:id/rsvp", () => {
  it("requires authentication", async () => {
    const organizer = await createUser();
    const event = await createEvent(organizer.user.id);

    const res = await api().post(`/api/events/${event.id}/rsvp`).send({ status: "GOING" });

    expect(res.status).toBe(401);
  });

  it("rejects an unknown status", async () => {
    const organizer = await createUser();
    const guest = await createUser();
    const event = await createEvent(organizer.user.id);

    const res = await api()
      .post(`/api/events/${event.id}/rsvp`)
      .set(...bearer(guest.token))
      .send({ status: "MAYBE" });

    expect(res.status).toBe(400);
    expect(await prisma.rsvp.count()).toBe(0);
  });

  it("returns 404 for an unknown event", async () => {
    const guest = await createUser();

    const res = await api()
      .post("/api/events/does-not-exist/rsvp")
      .set(...bearer(guest.token))
      .send({ status: "GOING" });

    expect(res.status).toBe(404);
  });

  it("keeps a single rsvp per user and event and updates its status", async () => {
    const organizer = await createUser();
    const guest = await createUser();
    const event = await createEvent(organizer.user.id);

    const first = await api()
      .post(`/api/events/${event.id}/rsvp`)
      .set(...bearer(guest.token))
      .send({ status: "INTERESTED" });
    const second = await api()
      .post(`/api/events/${event.id}/rsvp`)
      .set(...bearer(guest.token))
      .send({ status: "GOING" });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.status).toBe("GOING");
    expect(await prisma.rsvp.count()).toBe(1);
  });
});

describe("GET /api/events/:id/rsvp/me", () => {
  it("requires authentication", async () => {
    const res = await api().get("/api/events/any/rsvp/me");
    expect(res.status).toBe(401);
  });

  it("returns null without an rsvp and the status with one", async () => {
    const organizer = await createUser();
    const guest = await createUser();
    const event = await createEvent(organizer.user.id);

    const none = await api().get(`/api/events/${event.id}/rsvp/me`).set(...bearer(guest.token));
    expect(none.status).toBe(200);
    expect(none.body).toBeNull();

    await createRsvp(guest.user.id, event.id, "INTERESTED");

    const some = await api().get(`/api/events/${event.id}/rsvp/me`).set(...bearer(guest.token));
    expect(some.body.status).toBe("INTERESTED");
  });
});

describe("GET /api/events/:id/attendees", () => {
  it("lists only GOING users and exposes no private user fields", async () => {
    const organizer = await createUser();
    const going = await createUser({ name: "Going Guest" });
    const interested = await createUser();
    const notGoing = await createUser();
    const event = await createEvent(organizer.user.id);
    await createRsvp(going.user.id, event.id, "GOING");
    await createRsvp(interested.user.id, event.id, "INTERESTED");
    await createRsvp(notGoing.user.id, event.id, "NOT_GOING");

    const res = await api().get(`/api/events/${event.id}/attendees`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].user).toEqual({ id: going.user.id, name: "Going Guest" });
  });
});

describe("GET /api/users/me/rsvps", () => {
  it("requires authentication", async () => {
    const res = await api().get("/api/users/me/rsvps");
    expect(res.status).toBe(401);
  });

  it("hides onlineUrl unless the status is GOING", async () => {
    const organizer = await createUser();
    const guest = await createUser();
    const goingEvent = await createEvent(organizer.user.id, {
      title: "Going event",
      isOnline: true,
      onlineUrl: "https://meet.example.com/going",
    });
    const interestedEvent = await createEvent(organizer.user.id, {
      title: "Interested event",
      isOnline: true,
      onlineUrl: "https://meet.example.com/interested",
    });
    await createRsvp(guest.user.id, goingEvent.id, "GOING");
    await createRsvp(guest.user.id, interestedEvent.id, "INTERESTED");

    const res = await api().get("/api/users/me/rsvps").set(...bearer(guest.token));

    expect(res.status).toBe(200);
    const byTitle = Object.fromEntries(
      res.body.map((r: { event: { title: string } }) => [r.event.title, r.event])
    );
    expect(byTitle["Going event"].onlineUrl).toBe("https://meet.example.com/going");
    expect(byTitle["Interested event"]).not.toHaveProperty("onlineUrl");
  });

  it("returns only the caller's rsvps", async () => {
    const organizer = await createUser();
    const alice = await createUser();
    const bob = await createUser();
    const event = await createEvent(organizer.user.id);
    await createRsvp(alice.user.id, event.id, "GOING");
    await createRsvp(bob.user.id, event.id, "GOING");

    const res = await api().get("/api/users/me/rsvps").set(...bearer(alice.token));

    expect(res.body).toHaveLength(1);
    expect(res.body[0].userId).toBe(alice.user.id);
  });
});
