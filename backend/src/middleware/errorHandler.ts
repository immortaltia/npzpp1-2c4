import { NextFunction, Request, Response } from "express";

export function errorHandler(
  err: unknown,
  _req: Request,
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

  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}
