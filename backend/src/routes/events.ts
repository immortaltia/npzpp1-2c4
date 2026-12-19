import { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { optionalAuth, requireAuth } from "../middleware/auth";
import { asyncHandler } from "../utils/asyncHandler";
import { isInPast, isSameMinute, resolveEventMode } from "../utils/eventRules";
import { stripOnlineUrl } from "../utils/onlineUrl";
import { buildSearchText, normalizeSearchTerm, omitSearchText } from "../utils/searchText";
import { httpUrl, validDate } from "../utils/validation";

const router = Router();

const eventInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  coverImage: httpUrl.optional(),
  startDate: validDate("Invalid start date"),
  location: z.string().optional(),
  isOnline: z.boolean().optional(),
  onlineUrl: httpUrl.optional(),
  category: z.string().min(1),
  tags: z.array(z.string()).optional(),
});

const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 50;

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

const listQuerySchema = z.object({
  search: z.string().optional(),
  category: z.string().optional(),
  mode: z.string().optional(),
  from: z.preprocess(emptyToUndefined, validDate("Invalid 'from' date").optional()),
  to: z.preprocess(emptyToUndefined, validDate("Invalid 'to' date").optional()),
  page: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: "Invalid 'page'" })
      .int("Invalid 'page'")
      .min(1, "Invalid 'page'")
      .default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: "Invalid 'limit'" })
      .int("Invalid 'limit'")
      .min(1, "Invalid 'limit'")
      .max(MAX_PAGE_SIZE, `'limit' must be at most ${MAX_PAGE_SIZE}`)
      .default(DEFAULT_PAGE_SIZE)
  ),
});

router.get("/", asyncHandler(async (req, res) => {
  const parsedQuery = listQuerySchema.safeParse(req.query);
  if (!parsedQuery.success) {
    return res.status(400).json({ error: parsedQuery.error.issues[0].message });
  }
  const { search, category, from, to, mode, page, limit } = parsedQuery.data;

  const where: Prisma.EventWhereInput = {};

  const searchTerm = search ? normalizeSearchTerm(search) : "";
  if (searchTerm) {
    where.searchText = { contains: searchTerm };
  }
  if (category) {
    where.category = category;
  }
  if (mode === "online") {
    where.isOnline = true;
  } else if (mode === "offline") {
    where.isOnline = false;
  }
  if (from || to) {
    where.startDate = {};
    if (from) where.startDate.gte = new Date(from);
    if (to) where.startDate.lte = new Date(to);
  }

  const [total, events] = await prisma.$transaction([
    prisma.event.count({ where }),
    prisma.event.findMany({
      where,
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        organizer: { select: { id: true, name: true } },
        _count: {
          select: { rsvps: { where: { status: "GOING" } }, reviews: true },
        },
      },
    }),
  ]);

  res.json({
    items: events.map((event) => omitSearchText(stripOnlineUrl(event))),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  });
}));

router.get("/:id", optionalAuth, asyncHandler(async (req, res) => {
  const event = await prisma.event.findUnique({
    where: { id: req.params.id },
    include: {
      organizer: { select: { id: true, name: true } },
      _count: { select: { rsvps: { where: { status: "GOING" } } } },
    },
  });
  if (!event) {
    return res.status(404).json({ error: "Event not found" });
  }

  let canSeeOnlineUrl = false;
  if (req.auth) {
    if (event.organizerId === req.auth.userId) {
      canSeeOnlineUrl = true;
    } else {
      const rsvp = await prisma.rsvp.findUnique({
        where: {
          userId_eventId: { userId: req.auth.userId, eventId: event.id },
        },
      });
      canSeeOnlineUrl = rsvp?.status === "GOING";
    }
  }

  res.json(omitSearchText(canSeeOnlineUrl ? event : stripOnlineUrl(event)));
}));

router.post("/", requireAuth, asyncHandler(async (req, res) => {
  const parsed = eventInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const data = parsed.data;

  const startDate = new Date(data.startDate);
  if (isInPast(startDate)) {
    return res.status(400).json({ error: "Start date must be in the future" });
  }

  const mode = resolveEventMode({
    isOnline: data.isOnline ?? false,
    location: data.location,
    onlineUrl: data.onlineUrl,
  });
  if (!mode.ok) {
    return res.status(400).json({ error: mode.error });
  }

  const tags = (data.tags ?? []).join(",");

  const event = await prisma.event.create({
    data: {
      title: data.title,
      description: data.description,
      coverImage: data.coverImage,
      startDate,
      location: mode.value.location,
      isOnline: mode.value.isOnline,
      onlineUrl: mode.value.onlineUrl,
      category: data.category,
      tags,
      searchText: buildSearchText({ title: data.title, description: data.description, tags }),
      organizerId: req.auth!.userId,
    },
  });

  res.status(201).json(omitSearchText(event));
}));

router.put("/:id", requireAuth, asyncHandler(async (req, res) => {
  const event = await prisma.event.findUnique({ where: { id: req.params.id } });
  if (!event) {
    return res.status(404).json({ error: "Event not found" });
  }
  if (event.organizerId !== req.auth!.userId) {
    return res.status(403).json({ error: "Only the organizer can edit this event" });
  }

  const parsed = eventInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const data = parsed.data;

  let nextStartDate: Date | undefined;
  if (data.startDate !== undefined) {
    const requested = new Date(data.startDate);
    if (!isSameMinute(requested, event.startDate)) {
      if (isInPast(requested)) {
        return res.status(400).json({ error: "Start date must be in the future" });
      }
      nextStartDate = requested;
    }
  }

  let modeUpdate: { isOnline: boolean; location: string; onlineUrl: string | null } | undefined;
  if (data.isOnline !== undefined || data.location !== undefined || data.onlineUrl !== undefined) {
    const mode = resolveEventMode({
      isOnline: data.isOnline ?? event.isOnline,
      location: data.location ?? event.location,
      onlineUrl: data.onlineUrl ?? event.onlineUrl,
    });
    if (!mode.ok) {
      return res.status(400).json({ error: mode.error });
    }
    modeUpdate = mode.value;
  }

  const nextTags = data.tags !== undefined ? data.tags.join(",") : event.tags;

  const updated = await prisma.event.update({
    where: { id: event.id },
    data: {
      searchText: buildSearchText({
        title: data.title ?? event.title,
        description: data.description ?? event.description,
        tags: nextTags,
      }),
      ...(data.title !== undefined && { title: data.title }),
      ...(data.description !== undefined && { description: data.description }),
      ...(data.coverImage !== undefined && { coverImage: data.coverImage }),
      ...(nextStartDate !== undefined && { startDate: nextStartDate }),
      ...modeUpdate,
      ...(data.category !== undefined && { category: data.category }),
      ...(data.tags !== undefined && { tags: nextTags }),
    },
  });

  res.json(omitSearchText(updated));
}));

router.delete("/:id", requireAuth, asyncHandler(async (req, res) => {
  const event = await prisma.event.findUnique({ where: { id: req.params.id } });
  if (!event) {
    return res.status(404).json({ error: "Event not found" });
  }
  if (event.organizerId !== req.auth!.userId) {
    return res.status(403).json({ error: "Only the organizer can delete this event" });
  }

  await prisma.$transaction([
    prisma.review.deleteMany({ where: { eventId: event.id } }),
    prisma.rsvp.deleteMany({ where: { eventId: event.id } }),
    prisma.event.delete({ where: { id: event.id } }),
  ]);

  res.status(204).send();
}));

const rsvpSchema = z.object({
  status: z.enum(["GOING", "INTERESTED", "NOT_GOING"]),
});

router.post("/:id/rsvp", requireAuth, asyncHandler(async (req, res) => {
  const parsed = rsvpSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const event = await prisma.event.findUnique({ where: { id: req.params.id } });
  if (!event) {
    return res.status(404).json({ error: "Event not found" });
  }

  const rsvp = await prisma.rsvp.upsert({
    where: {
      userId_eventId: { userId: req.auth!.userId, eventId: event.id },
    },
    update: { status: parsed.data.status },
    create: {
      userId: req.auth!.userId,
      eventId: event.id,
      status: parsed.data.status,
    },
  });

  res.json(rsvp);
}));

router.get("/:id/rsvp/me", requireAuth, asyncHandler(async (req, res) => {
  const rsvp = await prisma.rsvp.findUnique({
    where: {
      userId_eventId: { userId: req.auth!.userId, eventId: req.params.id },
    },
  });
  res.json(rsvp);
}));

router.get("/:id/attendees", asyncHandler(async (req, res) => {
  const attendees = await prisma.rsvp.findMany({
    where: { eventId: req.params.id, status: "GOING" },
    include: { user: { select: { id: true, name: true } } },
  });
  res.json(attendees);
}));

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().min(1),
});

router.get("/:id/reviews", asyncHandler(async (req, res) => {
  const reviews = await prisma.review.findMany({
    where: { eventId: req.params.id },
    orderBy: { createdAt: "desc" },
    include: { user: { select: { id: true, name: true } } },
  });
  res.json(reviews);
}));

router.post("/:id/reviews", requireAuth, asyncHandler(async (req, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const event = await prisma.event.findUnique({ where: { id: req.params.id } });
  if (!event) {
    return res.status(404).json({ error: "Event not found" });
  }

  const userId = req.auth!.userId;

  if (event.organizerId === userId) {
    return res.status(403).json({ error: "Organizers cannot review their own event" });
  }
  if (event.startDate.getTime() > Date.now()) {
    return res.status(400).json({ error: "Reviews can be left only after the event has started" });
  }

  const existing = await prisma.review.findUnique({
    where: { userId_eventId: { userId, eventId: event.id } },
  });
  if (existing) {
    return res.status(409).json({ error: "You have already reviewed this event" });
  }

  try {
    const review = await prisma.review.create({
      data: {
        rating: parsed.data.rating,
        comment: parsed.data.comment,
        userId,
        eventId: event.id,
      },
      include: { user: { select: { id: true, name: true } } },
    });
    res.status(201).json(review);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return res.status(409).json({ error: "You have already reviewed this event" });
    }
    throw err;
  }
}));

export default router;