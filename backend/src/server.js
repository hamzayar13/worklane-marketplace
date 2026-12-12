import http from "node:http";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { initSocket } from "./sockets/index.js";
import app from "./app.js";

async function start() {
  await connectDB();
  const server = http.createServer(app);
  initSocket(server);
  server.listen(env.port, () =>
    console.log(`API running on http://localhost:${env.port}/api/v1`),
  );
}

start().catch((err) => {
  console.error("Failed to start:", err.message);
  process.exit(1);
});
