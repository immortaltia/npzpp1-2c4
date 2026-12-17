ALTER TABLE "Event" ADD COLUMN "searchText" TEXT NOT NULL DEFAULT '';

CREATE INDEX "Event_startDate_idx" ON "Event"("startDate");

CREATE INDEX "Event_category_idx" ON "Event"("category");

CREATE INDEX "Event_organizerId_idx" ON "Event"("organizerId");

CREATE INDEX "Rsvp_eventId_idx" ON "Rsvp"("eventId");

CREATE INDEX "Review_eventId_idx" ON "Review"("eventId");