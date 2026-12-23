import express from "express";
import { prisma } from "./db";
import { errorHandler } from "./middleware/errorHandler";
import { requestLogger } from "./middleware/requestLogger";
import { corsPolicy, securityHeaders } from "./middleware/security";
import authRouter from "./routes/auth";
import eventsRouter from "./routes/events";
import usersRouter from "./routes/users";
import { logger } from "./utils/logger";

export function createApp() {
  const app = express();

  app.use(requestLogger);
  app.use(securityHeaders());
  app.use(corsPolicy());
  app.use(express.json());

  app.use("/api/auth", authRouter);
  app.use("/api/events", eventsRouter);
  app.use("/api/users", usersRouter);

  app.get("/api/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok" });
    } catch (err) {
      logger.error("Database is unavailable", {
        stack: err instanceof Error ? err.stack : String(err),
      });
      res.status(503).json({ status: "unavailable" });
    }
  });

  app.use(errorHandler);

  return app;
}
