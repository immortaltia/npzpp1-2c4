import { NextFunction, Request, Response } from "express";
import { logger } from "../utils/logger";

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (res.headersSent) {
    return next(err);
  }

  const status =
    typeof err === "object" && err !== null
      ? (err as { status?: unknown }).status
      : undefined;

  if (typeof status === "number" && status >= 400 && status < 500) {
    return res
      .status(status)
      .json({ error: status === 413 ? "Request body is too large" : "Invalid request" });
  }

  const error = err instanceof Error ? err : new Error(String(err));
  logger.error(error.message, {
    stack: error.stack,
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
  });
  res.status(500).json({ error: "Internal server error" });
}
