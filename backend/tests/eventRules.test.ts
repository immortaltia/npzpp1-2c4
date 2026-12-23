import { describe, expect, it } from "vitest";
import { prisma } from "../src/db";
import { isInPast, isSameMinute, resolveEventMode } from "../src/utils/eventRules";
import { api, bearer, createEvent, createUser, futureDate, pastDate, validEventBody } from "./helpers";

const ONLINE_URL = "https://meet.example.com/room";

describe("event rule helpers", () => {
  it("requires a link for online events and clears the location", () => {
    expect(resolveEventMode({ isOnline: true, location: "Lviv" })).toEqual({
      ok: false,
      error: "Online events require an online link",
    });
    expect(resolveEventMode({ isOnline: true, location: "Lviv", onlineUrl: ONLINE_URL })).toEqual({
      ok: true,
      value: { isOnline: true, location: "", onlineUrl: ONLINE_URL },
    });
  });

  it("requires a non-blank location for offline events and clears the link", () => {
    expect(resolveEventMode({ isOnline: false, location: "   " })).toEqual({
      ok: false,
      error: "Offline events require a location",
    });
    expect(resolveEventMode({ isOnline: false, location: " Lviv ", onlineUrl: ONLINE_URL })).toEqual({
      ok: true,
      value: { isOnline: false, location: "Lviv", onlineUrl: null },
    });
  });

  it("detects dates in the past and dates in the same minute", () => {
    expect(isInPast(new Date(1000), 2000)).toBe(true);
    expect(isInPast(new Date(2000), 2000)).toBe(true);
    expect(isInPast(new Date(3000), 2000)).toBe(false);
    expect(isSameMinute(new Date("2026-01-01T10:00:05Z"), new Date("2026-01-01T10:00:59Z"))).toBe(true);
    expect(isSameMinute(new Date("2026-01-01T10:00:59Z"), new Date("2026-01-01T10:01:00Z"))).toBe(false);
  });
});

describe("resolveEventMode and isInPast (AAA)", () => {
  it("accepts an offline event and trims the location", () => {
    const input = { isOnline: false, location: " Lviv ", onlineUrl: ONLINE_URL };

    const result = resolveEventMode(input);

    expect(result).toEqual({
      ok: true,
      value: { isOnline: false, location: "Lviv", onlineUrl: null },
    });
  });

  it("rejects an online event without a link", () => {
    const input = { isOnline: true, location: "Lviv" };

    const result = resolveEventMode(input);

    expect(result).toEqual({
      ok: false,
      error: "Online events require an online link",
    });
  });

  it("treats a date equal to now as the past (boundary)", () => {
    const now = 2000;
    const date = new Date(2000);

    const result = isInPast(date, now);

    expect(result).toBe(true);
  });
});

describe("POST /api/events rules", () => {
  it("rejects a start date in the past", async () => {
    const { token } = await createUser();

    const res = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(validEventBody({ startDate: pastDate(1).toISOString() }));

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/future/i);
    expect(await prisma.event.count()).toBe(0);
  });

  it("rejects an online event without a link", async () => {
    const { token } = await createUser();

    const res = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(validEventBody({ isOnline: true, location: "" }));

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/online link/i);
  });

  it("stores an online event with its link and an empty location", async () => {
    const { token } = await createUser();

    const res = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(validEventBody({ isOnline: true, location: "Leftover venue", onlineUrl: ONLINE_URL }));

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ isOnline: true, location: "", onlineUrl: ONLINE_URL });
  });

  it("rejects an offline event without a location", async () => {
    const { token } = await createUser();

    for (const location of [undefined, "", "   "]) {
      const res = await api()
        .post("/api/events")
        .set(...bearer(token))
        .send(validEventBody({ isOnline: false, location }));
      expect(res.status, String(location)).toBe(400);
      expect(res.body.error).toMatch(/location/i);
    }
    expect(await prisma.event.count()).toBe(0);
  });

  it("treats a missing isOnline as offline, trims the location and drops a stray link", async () => {
    const { token } = await createUser();
    const body = validEventBody({ location: "  Lviv, Rynok 1  ", onlineUrl: ONLINE_URL });
    delete (body as Record<string, unknown>).isOnline;

    const res = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(body);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ isOnline: false, location: "Lviv, Rynok 1", onlineUrl: null });
  });
});

describe("PUT /api/events/:id rules", () => {
  it("rejects moving the start date into the past and accepts a future date", async () => {
    const { user, token } = await createUser();
    const event = await createEvent(user.id, { startDate: futureDate(3) });

    const past = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ startDate: pastDate(1).toISOString() });
    const future = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ startDate: futureDate(10).toISOString() });

    expect(past.status).toBe(400);
    expect(past.body.error).toMatch(/future/i);
    expect(future.status).toBe(200);
    expect(Math.abs(new Date(future.body.startDate).getTime() - futureDate(10).getTime())).toBeLessThan(60000);
  });

  it("lets the organizer edit a past event when the start date is unchanged", async () => {
    const { user, token } = await createUser();
    const event = await createEvent(user.id, { startDate: pastDate(2) });
    const sameMinute = new Date(Math.floor(event.startDate.getTime() / 60000) * 60000);

    const res = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ title: "Fixed typo", startDate: sameMinute.toISOString() });

    expect(res.status).toBe(200);
    const stored = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(stored.title).toBe("Fixed typo");
    expect(stored.startDate.getTime()).toBe(event.startDate.getTime());
  });

  it("does not validate the mode when the request does not touch it", async () => {
    const { user, token } = await createUser();
    const event = await createEvent(user.id, { location: "" });

    const res = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ title: "Legacy event renamed" });

    expect(res.status).toBe(200);
  });

  it("requires a link when switching to online and clears the location", async () => {
    const { user, token } = await createUser();
    const event = await createEvent(user.id, { location: "Kyiv" });

    const missing = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ isOnline: true });
    const ok = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ isOnline: true, onlineUrl: ONLINE_URL });

    expect(missing.status).toBe(400);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ isOnline: true, location: "", onlineUrl: ONLINE_URL });
  });

  it("requires a location when switching to offline and clears the link", async () => {
    const { user, token } = await createUser();
    const event = await createEvent(user.id, { isOnline: true, location: "", onlineUrl: ONLINE_URL });

    const missing = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ isOnline: false });
    const ok = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ isOnline: false, location: "Kyiv" });

    expect(missing.status).toBe(400);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ isOnline: false, location: "Kyiv", onlineUrl: null });
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).onlineUrl).toBeNull();
  });

  it("rejects blanking the location of an offline event", async () => {
    const { user, token } = await createUser();
    const event = await createEvent(user.id, { location: "Kyiv" });

    const res = await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ location: "   " });

    expect(res.status).toBe(400);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).location).toBe("Kyiv");
  });
});
