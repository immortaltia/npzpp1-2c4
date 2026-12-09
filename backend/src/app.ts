import express from "express";
import { errorHandler } from "./middleware/errorHandler";
import { corsPolicy, securityHeaders } from "./middleware/security";
import authRouter from "./routes/auth";
import eventsRouter from "./routes/events";
import usersRouter from "./routes/users";

export function createApp() {
  const app = express();

  app.use(securityHeaders());
  app.use(corsPolicy());
  app.use(express.json());

  app.use("/api/auth", authRouter);
  app.use("/api/events", eventsRouter);
  app.use("/api/users", usersRouter);

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use(errorHandler);

  return app;
}
