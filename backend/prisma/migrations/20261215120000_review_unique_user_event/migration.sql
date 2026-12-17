DELETE FROM "Review"
WHERE EXISTS (
    SELECT 1
    FROM "Review" AS "older"
    WHERE "older"."userId" = "Review"."userId"
      AND "older"."eventId" = "Review"."eventId"
      AND (
        "older"."createdAt" < "Review"."createdAt"
        OR ("older"."createdAt" = "Review"."createdAt" AND "older"."id" < "Review"."id")
      )
);

CREATE UNIQUE INDEX "Review_userId_eventId_key" ON "Review"("userId", "eventId");
