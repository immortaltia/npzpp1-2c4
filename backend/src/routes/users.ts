import { Router } from "express";
import { prisma } from "../db";
import { requireAuth } from "../middleware/auth";
import { asyncHandler } from "../utils/asyncHandler";
import { stripOnlineUrl } from "../utils/onlineUrl";

const router = Router();

router.get("/me/events", requireAuth, asyncHandler(async (req, res) => {
  const events = await prisma.event.findMany({
    where: { organizerId: req.auth!.userId },
    orderBy: { startDate: "asc" },
    include: { _count: { select: { rsvps: true, reviews: true } } },
  });
  res.json(events);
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
    rsvps.map((rsvp) =>
      rsvp.status === "GOING" || rsvp.event.organizerId === userId
        ? rsvp
        : { ...rsvp, event: stripOnlineUrl(rsvp.event) }
    )
  );
}));

export default router;
