import "dotenv/config";
import { createApp } from "./app";
import { backfillSearchText } from "./utils/searchText";

const PORT = process.env.PORT || 4000;

async function main() {
  const updated = await backfillSearchText();
  if (updated > 0) {
    console.log(`Rebuilt search text for ${updated} events`);
  }
  createApp().listen(PORT, () => {
    console.log(`API server running on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
