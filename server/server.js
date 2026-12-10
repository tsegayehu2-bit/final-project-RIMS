import "dotenv/config";
import { createServer } from "node:http";
import app from "./app.js";
import connectDatabase from "./config/database.js";
import { closeDatabaseConnection } from "./db/index.js";

const PORT = Number(process.env.PORT || 5000);
let server;
let databaseReady = false;
let isShuttingDown = false;
let listenPromise;
let shutdownPromise;

function listen() {
  listenPromise = new Promise((resolve, reject) => {
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    const onError = (error) => {
      server.off("listening", onListening);
      reject(error);
    };
    server.once("listening", onListening);
    server.once("error", onError);
    server.listen(PORT);
  });
  return listenPromise;
}

async function closeServer() {
  if (listenPromise) {
    await listenPromise.catch((error) => {
      if (error.code !== "EADDRINUSE") throw error;
    });
  }
  if (!server?.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error && error.code !== "ERR_SERVER_NOT_RUNNING") reject(error);
      else resolve();
    });
  });
}

function shutdown() {
  if (!shutdownPromise) {
    isShuttingDown = true;
    shutdownPromise = (async () => {
      databaseReady = false;
      try {
        await closeServer();
      } finally {
        await closeDatabaseConnection();
      }
    })();
  }
  return shutdownPromise;
}

async function isMauRimsAlreadyRunning() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(`http://127.0.0.1:${PORT}/api/health`, {
      signal: controller.signal
    });
    const body = await response.json();
    return body.service === "mau-rims-api" && body.databaseProvider === "neon-postgresql";
  } catch (error) {
    console.warn(`Could not verify the existing service on port ${PORT}: ${error.message}`);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  process.once("SIGINT", () => {
    console.log("Shutting down MAU-RIMS API...");
    shutdown().catch((error) => {
      console.error("❌ API shutdown failed:", error.message);
      process.exitCode = 1;
    });
  });
  process.once("SIGTERM", () => {
    console.log("Shutting down MAU-RIMS API...");
    shutdown().catch((error) => {
      console.error("❌ API shutdown failed:", error.message);
      process.exitCode = 1;
    });
  });

  try {
    server = createServer((request, response) => {
      if (!databaseReady) {
        response.writeHead(503, { "Content-Type": "application/json" });
        response.end(JSON.stringify({
          status: "unavailable",
          service: "mau-rims-api",
          connectionStatus: "connecting",
          databaseProvider: "neon-postgresql",
          databaseAvailable: false,
          message: "Database connection is starting"
        }));
        return;
      }
      app(request, response);
    });
    await listen();
    if (isShuttingDown) return;
    await connectDatabase();
    if (isShuttingDown) return;
    databaseReady = true;
    console.log(`🚀 MAU-RIMS Server running on port ${PORT}`);
  } catch (error) {
    if (isShuttingDown) return;
    if (error.code === "EADDRINUSE") {
      if (await isMauRimsAlreadyRunning()) {
        console.log(`MAU-RIMS API is already running on port ${PORT}; leaving the existing instance untouched.`);
        await shutdown();
        return;
      }
      console.error(`❌ Port ${PORT} is already in use by an unverified service; it was not stopped.`);
    } else {
      console.error("❌ API startup failed:", error.message);
    }

    try {
      await shutdown();
    } catch (shutdownError) {
      console.error("❌ API cleanup failed:", shutdownError.message);
    }
    process.exitCode = 1;
  }
}

startServer();