import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { testEnv } from "./testEnv";

const backendDir = process.cwd();
const dbFiles = ["test.db", "test.db-journal"].map((name) =>
  path.join(backendDir, "prisma", name)
);

function removeDbFiles() {
  for (const file of dbFiles) {
    rmSync(file, { force: true });
  }
}

export default function setup() {
  if (!testEnv.DATABASE_URL.includes("test")) {
    throw new Error("Refusing to run tests against a non-test database");
  }
  removeDbFiles();
  execSync("npx prisma migrate deploy", {
    cwd: backendDir,
    env: { ...process.env, DATABASE_URL: testEnv.DATABASE_URL },
    stdio: "pipe",
  });
  return removeDbFiles;
}
