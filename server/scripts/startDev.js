import "dotenv/config";
import { spawn } from "node:child_process";
import { resolve } from "node:path";

const port = Number(process.env.PORT || 5000);
const watchPaths = [
  "server.js",
  "app.js",
  "config/database.js",
  "db/index.js",
  "db/schema.js",
  "middleware",
  "models",
  "routes"
];

async function isMauRimsAlreadyRunning() {
  const retryUntil = Date.now() + 1_500;
  while (true) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
        signal: controller.signal
      });
      const body = await response.json();
      return body.service === "mau-rims-api" && body.databaseProvider === "neon-postgresql";
    } catch (error) {
      const code = error.cause?.code;
      const retryable = ["ECONNREFUSED", "ECONNRESET"].includes(code);
      if (retryable && Date.now() < retryUntil) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      } else {
        if (error.name !== "AbortError" && !retryable) {
          console.warn(`Could not verify the existing service on port ${port}: ${error.message}`);
        }
        return false;
      }
    } finally {
      clearTimeout(timeout);
    }
  }
}

if (await isMauRimsAlreadyRunning()) {
  console.log(`MAU-RIMS API is already running on port ${port}; not starting another backend watcher.`);
} else {
  const args = [
    "--watch",
    ...watchPaths.map((watchPath) => `--watch-path=${resolve(watchPath)}`),
    "server.js"
  ];
  const watcher = spawn(process.execPath, args, { stdio: "inherit" });
  let signalForwarded = false;

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      signalForwarded = true;
      watcher.kill(signal);
    });
  }

  watcher.once("error", (error) => {
    console.error("❌ Could not start the backend watcher:", error.message);
    process.exitCode = 1;
  });
  watcher.once("exit", (code, signal) => {
    if (!signalForwarded) {
      process.exitCode = code ?? 1;
    }
  });
}
