// Trợ lý AI — POST /api/ai/chat (docs/CONTRACT-V3.md mục 3)
import { Router } from "express";
import { one } from "../db.js";
import { h, HttpError, optionalAuth, MANAGERS } from "../auth.js";
import { rateLimit } from "./face.js";
import { chat } from "../services/ai.js";

const r = Router();

r.post("/chat", rateLimit(20), optionalAuth, h(async (req, res) => {
  const mode = req.body.mode === "manager" ? "manager" : "guest";
  if (mode === "manager" && !MANAGERS.includes(req.user?.role)) throw new HttpError(403, "Chỉ quản lý dùng được trợ lý số liệu");
  const msgs = Array.isArray(req.body.messages) ? req.body.messages.slice(-20) : [];
  const messages = msgs
    .filter((m) => ["user", "assistant"].includes(m?.role) && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  // Claude yêu cầu bắt đầu bằng user và luân phiên; bỏ assistant đứng đầu
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") throw new HttpError(400, "Cần câu hỏi của bạn");
  // Chỉ dùng dị ứng / sở thích (không email, sđt) của khách đã đăng nhập
  const profile = req.user?.role === "customer"
    ? await one("SELECT allergies, preferences FROM users WHERE id=$1", [req.user.id]) : null;
  res.json(await chat(messages, mode, profile));
}));

export default r;
