import { Router } from "express";
import { prisma } from "../db";
import { requireAuth } from "../middleware/auth";
import { asyncHandler } from "../utils/asyncHandler";
import { stripOnlineUrl } from "../utils/onlineUrl";
import { omitSearchText } from "../utils/searchText";

const router = Router();

router.get("/me/events", requireAuth, asyncHandler(async (req, res) => {
  const events = await prisma.event.findMany({
    where: { organizerId: req.auth!.userId },
    orderBy: { startDate: "asc" },
    include: { _count: { select: { rsvps: true, reviews: true } } },
  });
  res.json(events.map((event) => omitSearchText(event)));
}));

router.get("/me/rsvps", requireAuth, asyncHandler(async (req, res) => {
  const rsvps = await prisma.rsvp.findMany({
    where: { userId: req.auth!.userId },
    orderBy: { createdAt: "desc" },
    include: {
      event: {
        include: { organizer: { select: { id: true, name: true } } },
      },
    },
  });
  const userId = req.auth!.userId;
  res.json(
    rsvps.map((rsvp) => {
      const event =
        rsvp.status === "GOING" || rsvp.event.organizerId === userId
          ? rsvp.event
          : stripOnlineUrl(rsvp.event);
      return { ...rsvp, event: omitSearchText(event) };
    })
  );
}));

export default router;
