import { describe, expect, it } from "vitest";
import { prisma } from "../src/db";
import { backfillSearchText, buildSearchText, normalizeSearchTerm } from "../src/utils/searchText";
import { api, bearer, createEvent, createUser, futureDate, validEventBody } from "./helpers";

const titles = (body: { items: { title: string }[] }) => body.items.map((e) => e.title);

async function seed(count: number) {
  const { user } = await createUser();
  for (let i = 1; i <= count; i += 1) {
    await createEvent(user.id, {
      title: `Event ${String(i).padStart(2, "0")}`,
      startDate: futureDate(i),
    });
  }
  return user;
}

describe("GET /api/events pagination", () => {
  it("returns the first page with the default size and paging metadata", async () => {
    await seed(15);

    const res = await api().get("/api/events");

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(12);
    expect(res.body).toMatchObject({ total: 15, page: 1, limit: 12, totalPages: 2 });
    expect(titles(res.body)[0]).toBe("Event 01");
    expect(titles(res.body)[11]).toBe("Event 12");
  });

  it("returns the remaining events on the last page without overlap", async () => {
    await seed(15);

    const res = await api().get("/api/events").query({ page: 2 });

    expect(res.status).toBe(200);
    expect(titles(res.body)).toEqual(["Event 13", "Event 14", "Event 15"]);
    expect(res.body.page).toBe(2);
  });

  it("honours a custom limit", async () => {
    await seed(5);

    const res = await api().get("/api/events").query({ limit: 2, page: 3 });

    expect(titles(res.body)).toEqual(["Event 05"]);
    expect(res.body).toMatchObject({ total: 5, limit: 2, totalPages: 3 });
  });

  it("returns an empty page beyond the last one with the real total", async () => {
    await seed(3);

    const res = await api().get("/api/events").query({ page: 9 });

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.total).toBe(3);
  });

  it("returns zero pages when nothing matches", async () => {
    const res = await api().get("/api/events");

    expect(res.body).toMatchObject({ items: [], total: 0, totalPages: 0 });
  });

  it("keeps a stable order for events with the same start date", async () => {
    const { user } = await createUser();
    const startDate = futureDate(3);
    for (let i = 0; i < 6; i += 1) {
      await createEvent(user.id, { title: `Same ${i}`, startDate });
    }

    const first = await api().get("/api/events").query({ limit: 3, page: 1 });
    const second = await api().get("/api/events").query({ limit: 3, page: 2 });
    const ids = [...first.body.items, ...second.body.items].map((e: { id: string }) => e.id);

    expect(new Set(ids).size).toBe(6);
  });

  it("counts only events that match the filters", async () => {
    const { user } = await createUser();
    await createEvent(user.id, { category: "Tech" });
    await createEvent(user.id, { category: "Tech" });
    await createEvent(user.id, { category: "Art" });

    const res = await api().get("/api/events").query({ category: "Tech", limit: 1 });

    expect(res.body.total).toBe(2);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.totalPages).toBe(2);
  });

  it("rejects invalid paging parameters", async () => {
    const queries = [{ page: 0 }, { page: -1 }, { page: "abc" }, { page: 1.5 }, { limit: 0 }, { limit: 51 }, { limit: "x" }];

    for (const query of queries) {
      const res = await api().get("/api/events").query(query);
      expect(res.status, JSON.stringify(query)).toBe(400);
    }
  });

  it("treats empty paging parameters as defaults", async () => {
    await seed(2);

    const res = await api().get("/api/events").query({ page: "", limit: "" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, limit: 12, total: 2 });
  });
});

describe("GET /api/events search", () => {
  it("matches Cyrillic text regardless of letter case", async () => {
    const { user } = await createUser();
    await createEvent(user.id, { title: "Київський Фестиваль Кави" });
    await createEvent(user.id, { title: "Other event" });

    for (const search of ["київський", "КИЇВСЬКИЙ", "фестиваль кави", "ФеСтИвАлЬ"]) {
      const res = await api().get("/api/events").query({ search });
      expect(titles(res.body), search).toEqual(["Київський Фестиваль Кави"]);
    }
  });

  it("matches Latin text regardless of letter case", async () => {
    const { user } = await createUser();
    await createEvent(user.id, { title: "Node.js Meetup" });

    const res = await api().get("/api/events").query({ search: "NODE.JS" });

    expect(titles(res.body)).toEqual(["Node.js Meetup"]);
  });

  it("searches descriptions and tags", async () => {
    const { user } = await createUser();
    await createEvent(user.id, { title: "A", description: "Зустріч ЛЬВІВ" });
    await createEvent(user.id, { title: "B", tags: "Музика,Джаз" });
    await createEvent(user.id, { title: "C" });

    const byDescription = await api().get("/api/events").query({ search: "львів" });
    const byTag = await api().get("/api/events").query({ search: "джаз" });

    expect(titles(byDescription.body)).toEqual(["A"]);
    expect(titles(byTag.body)).toEqual(["B"]);
  });

  it("ignores surrounding whitespace and blank search", async () => {
    const { user } = await createUser();
    await createEvent(user.id, { title: "Концерт" });

    const padded = await api().get("/api/events").query({ search: "  концерт  " });
    const blank = await api().get("/api/events").query({ search: "   " });

    expect(titles(padded.body)).toEqual(["Концерт"]);
    expect(blank.body.total).toBe(1);
  });

  it("returns nothing for a term that does not occur", async () => {
    const { user } = await createUser();
    await createEvent(user.id, { title: "Концерт" });

    const res = await api().get("/api/events").query({ search: "театр" });

    expect(res.body.items).toEqual([]);
    expect(res.body.total).toBe(0);
  });

  it("combines search with pagination", async () => {
    const { user } = await createUser();
    for (let i = 1; i <= 5; i += 1) {
      await createEvent(user.id, { title: `Фестиваль ${i}`, startDate: futureDate(i) });
    }
    await createEvent(user.id, { title: "Інше" });

    const res = await api().get("/api/events").query({ search: "ФЕСТИВАЛЬ", limit: 2, page: 3 });

    expect(titles(res.body)).toEqual(["Фестиваль 5"]);
    expect(res.body.total).toBe(5);
  });

  it("indexes events created through the API", async () => {
    const { token } = await createUser();
    await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(validEventBody({ title: "Лекція про ДАНІ", tags: ["Аналітика"] }));

    const byTitle = await api().get("/api/events").query({ search: "лекція про дані" });
    const byTag = await api().get("/api/events").query({ search: "аналітика" });

    expect(byTitle.body.total).toBe(1);
    expect(byTag.body.total).toBe(1);
  });

  it("re-indexes an event after it is edited", async () => {
    const { user, token } = await createUser();
    const event = await createEvent(user.id, { title: "Старий заголовок", description: "Опис", tags: "один" });

    await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ title: "Новий ЗАГОЛОВОК" });
    await api()
      .put(`/api/events/${event.id}`)
      .set(...bearer(token))
      .send({ tags: ["Два"] });

    const oldTitle = await api().get("/api/events").query({ search: "старий" });
    const newTitle = await api().get("/api/events").query({ search: "новий заголовок" });
    const oldTag = await api().get("/api/events").query({ search: "один" });
    const newTag = await api().get("/api/events").query({ search: "два" });
    const description = await api().get("/api/events").query({ search: "опис" });

    expect(oldTitle.body.total).toBe(0);
    expect(newTitle.body.total).toBe(1);
    expect(oldTag.body.total).toBe(0);
    expect(newTag.body.total).toBe(1);
    expect(description.body.total).toBe(1);
  });
});

describe("search text helpers", () => {
  it("lowercases Cyrillic and Latin text and joins fields with newlines", () => {
    expect(buildSearchText({ title: "Київ", description: "ФЕСТ", tags: "Джаз,JAZZ" })).toBe("київ\nфест\nджаз,jazz");
  });

  it("never produces an empty string, even for empty fields", () => {
    expect(buildSearchText({ title: "", description: "", tags: "" })).not.toBe("");
  });

  it("trims and lowercases search terms", () => {
    expect(normalizeSearchTerm("  ЇЖАК ")).toBe("їжак");
  });
});

describe("search text backfill", () => {
  it("fills search text only for events that do not have it", async () => {
    const { user } = await createUser();
    const stale = await createEvent(user.id, { title: "Давній ЗАХІД", searchText: "" });
    const fresh = await createEvent(user.id, { title: "Свіжий", searchText: "custom" });

    const before = await api().get("/api/events").query({ search: "давній" });
    const updated = await backfillSearchText(1);
    const after = await api().get("/api/events").query({ search: "давній" });

    expect(before.body.total).toBe(0);
    expect(updated).toBe(1);
    expect(after.body.total).toBe(1);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: stale.id } })).searchText).toContain("давній захід");
    expect((await prisma.event.findUniqueOrThrow({ where: { id: fresh.id } })).searchText).toBe("custom");
  });

  it("does nothing when every event is already indexed", async () => {
    const { user } = await createUser();
    await createEvent(user.id);

    expect(await backfillSearchText()).toBe(0);
  });
});

describe("internal search column", () => {
  it("is not exposed by any endpoint", async () => {
    const { user, token } = await createUser();
    const created = await api()
      .post("/api/events")
      .set(...bearer(token))
      .send(validEventBody());
    const event = await createEvent(user.id);

    const responses = [
      created,
      await api().get("/api/events"),
      await api().get(`/api/events/${event.id}`),
      await api().put(`/api/events/${event.id}`).set(...bearer(token)).send({ title: "Renamed" }),
      await api().get("/api/users/me/events").set(...bearer(token)),
      await api().get("/api/users/me/rsvps").set(...bearer(token)),
    ];

    for (const res of responses) {
      expect(res.status).toBeLessThan(300);
      expect(JSON.stringify(res.body)).not.toContain("searchText");
    }
  });
});

describe("database indexes", () => {
  it("has indexes for the columns used by listing and lookups", async () => {
    const names = async (table: string) =>
      (await prisma.$queryRawUnsafe<{ name: string }[]>(`PRAGMA index_list('${table}')`)).map((row) => row.name);

    expect(await names("Event")).toEqual(
      expect.arrayContaining(["Event_startDate_idx", "Event_category_idx", "Event_organizerId_idx"])
    );
    expect(await names("Rsvp")).toContain("Rsvp_eventId_idx");
    expect(await names("Review")).toContain("Review_eventId_idx");
  });
});
