export const testEnv = {
  NODE_ENV: "test",
  DATABASE_URL: "file:./test.db",
  JWT_SECRET: "test-only-secret-not-used-anywhere-else",
  RATE_LIMIT_DISABLED: "true",
  CORS_ORIGINS: "http://allowed.test,https://app.allowed.test/",
};
