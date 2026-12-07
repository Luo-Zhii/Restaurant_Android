// Đăng ký / nhận diện khuôn mặt (đề 11 nâng cao) — xem docs/CONTRACT-V3.md mục 1
import { Router } from "express";
import { one, q } from "../db.js";
import { h, HttpError, requireAuth, STAFF } from "../auth.js";
import { upload, saveImage } from "../services/storage.js";
import { parseEmbedding, enrollFace, identify, DEFAULT_MODEL } from "../services/face.js";

const r = Router();

/** Giới hạn đơn giản trong bộ nhớ: n lần / phút / IP */
export function rateLimit(n = 30) {
  const hits = new Map();
  return (req, _res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || "?";
    const arr = (hits.get(key) || []).filter((t) => now - t < 60_000);
    if (arr.length >= n) return next(new HttpError(429, "Thử lại sau ít phút"));
    arr.push(now);
    hits.set(key, arr);
    if (hits.size > 5000) hits.clear();
    next();
  };
}

// Nhân viên tự đăng ký khuôn mặt; admin đăng ký hộ bằng user_id
r.post("/enroll", requireAuth(...STAFF), upload.single("photo"), h(async (req, res) => {
  const targetId = req.body.user_id && req.user.role === "admin" ? Number(req.body.user_id) : req.user.id;
  if (req.body.user_id && req.user.role !== "admin" && Number(req.body.user_id) !== req.user.id)
    throw new HttpError(403, "Chỉ admin đăng ký khuôn mặt cho người khác");
  const target = await one("SELECT id, role FROM users WHERE id=$1 AND active", [targetId]);
  if (!target || !STAFF.includes(target.role)) throw new HttpError(404, "Không thấy nhân viên");
  const model = req.body.face_model || DEFAULT_MODEL;
  const emb = parseEmbedding(req.body.embedding, model);
  if (!emb) throw new HttpError(400, "Thiếu embedding khuôn mặt");
  const samples = Math.max(1, Math.min(20, Number(req.body.samples) || 1));
  const photo = await saveImage(req.file, "face");
  const total = await enrollFace(targetId, emb, model, samples, photo?.url ?? null);
  res.status(201).json({ enrolled: true, user_id: targetId, samples: total, face_model: model });
}));

r.delete("/enroll/:userId", requireAuth("admin"), h(async (req, res) => {
  await q("UPDATE users SET face_embedding=NULL, face_model=NULL, face_samples=0, face_enrolled_at=NULL WHERE id=$1", [req.params.userId]);
  res.json({ ok: true });
}));

r.get("/status", requireAuth(...STAFF), h(async (req, res) => {
  const u = await one("SELECT face_embedding IS NOT NULL AS enrolled, face_model, face_samples, face_enrolled_at FROM users WHERE id=$1", [req.user.id]);
  res.json({ enrolled: u.enrolled, face_model: u.face_model, samples: u.face_samples, enrolled_at: u.face_enrolled_at });
}));

// Máy chấm công: nhận diện 1:N (không trả token)
r.post("/identify", rateLimit(30), upload.none(), h(async (req, res) => {
  const model = req.body.face_model || DEFAULT_MODEL;
  const emb = parseEmbedding(req.body.embedding, model);
  if (!emb) throw new HttpError(400, "Thiếu embedding khuôn mặt");
  res.json(await identify(emb, model));
}));

export default r;
