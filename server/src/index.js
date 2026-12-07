import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import { Server } from "socket.io";
import { migrate } from "./migrate.js";
import { initRealtime } from "./services/realtime.js";
import { UPLOAD_DIR } from "./services/storage.js";
import authRoutes from "./routes/auth.js";
import menuRoutes from "./routes/menu.js";
import orderRoutes from "./routes/orders.js";
import inventoryRoutes from "./routes/inventory.js";
import adminRoutes from "./routes/admin.js";
import attendanceRoutes from "./routes/attendance.js";
import photoRoutes from "./routes/photos.js";
import reservationRoutes from "./routes/reservations.js";
import serviceRoutes from "./routes/service.js";
import faceRoutes from "./routes/face.js";
import aiRoutes from "./routes/ai.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));
if (process.env.NODE_ENV !== "test") app.use(morgan("dev"));

app.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use("/api/auth", authRoutes);
app.use("/api", menuRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/inventory", inventoryRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/photos", photoRoutes);
app.use("/api/reservations", reservationRoutes);
app.use("/api/face", faceRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api", serviceRoutes);
app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "7d" }));

// Web bếp + admin (React build)
const WEB_DIR = path.resolve(process.env.WEB_DIR || "../web/dist");
if (fs.existsSync(WEB_DIR)) {
  app.use(express.static(WEB_DIR));
  app.get(/^\/(?!api|uploads|socket\.io).*/, (_req, res) => res.sendFile(path.join(WEB_DIR, "index.html")));
}

app.use("/api", (_req, res) => res.status(404).json({ error: "Không có API này" }));
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const status = err.status || (err.code === "LIMIT_FILE_SIZE" ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? "Lỗi máy chủ" : err.message });
});

export { app };

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  await migrate();
  const server = http.createServer(app);
  initRealtime(new Server(server, { cors: { origin: "*" } }));
  const port = Number(process.env.PORT || 4000);
  server.listen(port, () => console.log(`Bếp Ấm API chạy ở http://localhost:${port}`));
}
