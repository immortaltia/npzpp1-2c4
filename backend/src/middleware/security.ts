import cors from "cors";
import helmet from "helmet";

const DEFAULT_ORIGINS = ["http://localhost:5173"];

export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) {
    return DEFAULT_ORIGINS;
  }
  const origins = raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0);
  return origins.length > 0 ? origins : DEFAULT_ORIGINS;
}

export function securityHeaders() {
  return helmet();
}

export function corsPolicy() {
  return cors({
    origin: parseAllowedOrigins(process.env.CORS_ORIGINS),
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  });
}
