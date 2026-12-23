import "dotenv/config";
import { createApp } from "./app";
import { logger } from "./utils/logger";
import { backfillSearchText } from "./utils/searchText";

const PORT = process.env.PORT || 4000;

async function main() {
  const updated = await backfillSearchText();
  if (updated > 0) {
    logger.info(`Rebuilt search text for ${updated} events`);
  }
  createApp().listen(PORT, () => {
    logger.info(`API server running on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  logger.error("Server failed to start", { stack: err instanceof Error ? err.stack : String(err) });
  process.exit(1);
});
