import app from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { releaseExpiredPaymentReservations } from "./routes/payments.routes.js";

let server;

async function startServer() {
  await connectDatabase();
  const reservationCleanup = setInterval(() => releaseExpiredPaymentReservations().catch(() => console.error("Payment reservation cleanup failed.")), 60_000);
  reservationCleanup.unref();

  server = app.listen(env.port, () => {
    console.info("Bookstore server listening on port " + env.port + ".");
  });
}

async function shutdown(signal) {
  console.info(signal + " received; shutting down.");

  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  await disconnectDatabase();
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer().catch((error) => {
  console.error("Server startup failed: " + error.message);
  process.exitCode = 1;
});
