import { Router } from "express";
import { one, all } from "../db.js";
import { h, HttpError, requireAuth, STAFF, MANAGERS } from "../auth.js";
import { upload, saveImage } from "../services/storage.js";
import { emitKitchen } from "../services/realtime.js";
import { parseEmbedding, verifyForUser, identify, DEFAULT_MODEL } from "../services/face.js";

const r = Router();

/** Vào ca: mỗi ngày 1 dòng mở; đang mở thì trả dòng đó */
export async function checkIn(userId, photoUrl, faceScore, device, faceMatch = null) {
  const open = await one(
    "SELECT * FROM attendance WHERE user_id=$1 AND work_date=CURRENT_DATE AND check_out IS NULL",
    [userId],
  );
  if (open) return { ...open, already: true };
  const row = await one(
    `INSERT INTO attendance(user_id, check_in_photo, face_score, device, match_score, method)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [userId, photoUrl, faceScore || null, (device || "").slice(0, 200), faceMatch?.score ?? null, faceMatch?.method ?? null],
  );
  emitKitchen("attendance", { type: "in", user_id: userId, at: row.check_in });
  return row;
}

/**
 * Xác định nhân viên từ QR thẻ và/hoặc embedding khuôn mặt (docs/CONTRACT-V3.md mục 1):
 *  - qr + embedding: so với mặt đã đăng ký (không khớp → 403; chưa đăng ký → tự đăng ký)
 *  - chỉ embedding: nhận diện 1:N (không ai → 404)
 *  - chỉ qr: kiểm tra người thật ở máy (liveness) như cũ
 * Trả { user, face_match, enrolled_now }.
 */
export async function resolveStaffByFace(body, photoUrl, userCols = "id, full_name, role") {
  const model = body.face_model || DEFAULT_MODEL;
  const emb = parseEmbedding(body.embedding, model);
  if (body.qr_token) {
    const u = await one(`SELECT ${userCols} FROM users WHERE qr_token=$1 AND active`, [body.qr_token]);
    if (!u || !STAFF.includes(u.role)) throw new HttpError(404, "Mã QR không thuộc nhân viên nào trong hệ thống");
    const v = await verifyForUser(u, emb, model, photoUrl);
    return { user: u, ...v };
  }
  if (!emb) throw new HttpError(400, "Cần quét mã QR thẻ hoặc khuôn mặt");
  const r = await identify(emb, model);
  if (!r.match) throw new HttpError(404, "Không nhận ra nhân viên — thử lại hoặc quét thẻ QR");
  const u = await one(`SELECT ${userCols} FROM users WHERE id=$1`, [r.match.user_id]);
  return { user: u, face_match: { score: r.match.score, threshold: r.threshold, method: "face-only" }, enrolled_now: false };
}

/** Kiểm tra chung trước khi xử lý ảnh mặt: có ảnh + điểm người thật đủ */
export function requireLiveFace(req) {
  if (!req.file) throw new HttpError(400, "Thiếu ảnh khuôn mặt");
  if (!(Number(req.body.face_score) >= 0.5)) throw new HttpError(400, "Không nhận được khuôn mặt rõ, thử lại");
}

/** Máy chấm công chung tại quán: QR thẻ và/hoặc khuôn mặt → vào/ra ca (tự đảo chiều) */
r.post("/scan", upload.single("photo"), h(async (req, res) => {
  requireLiveFace(req);
  // Kiểm tra embedding trước khi lưu ảnh để request sai không để lại file rác
  parseEmbedding(req.body.embedding, req.body.face_model || DEFAULT_MODEL);
  const photo = await saveImage(req.file, "attendance");
  const { user: u, face_match, enrolled_now } = await resolveStaffByFace(req.body, photo.url);
  const open = await one(
    "SELECT * FROM attendance WHERE user_id=$1 AND work_date=CURRENT_DATE AND check_out IS NULL",
    [u.id],
  );
  if (open) {
    const row = await one(
      "UPDATE attendance SET check_out=now(), check_out_photo=$2 WHERE id=$1 RETURNING *",
      [open.id, photo.url],
    );
    emitKitchen("attendance", { type: "out", user_id: u.id, at: row.check_out });
    return res.json({ action: "out", user: u, attendance: row, face_match, enrolled_now });
  }
  const row = await checkIn(u.id, photo.url, Number(req.body.face_score), req.headers["user-agent"], face_match);
  res.json({ action: "in", user: u, attendance: row, face_match, enrolled_now });
}));

r.get("/me", requireAuth(...STAFF), h(async (req, res) => {
  res.json(await all(
    `SELECT *, ROUND(EXTRACT(EPOCH FROM (COALESCE(check_out, now()) - check_in))/3600, 2)::float AS hours
     FROM attendance WHERE user_id=$1 ORDER BY check_in DESC LIMIT 60`,
    [req.user.id],
  ));
}));

// Bảng chấm công cho quản lý: ?from=YYYY-MM-DD&to=YYYY-MM-DD&user_id=
r.get("/", requireAuth(...MANAGERS), h(async (req, res) => {
  const from = req.query.from || new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const to = req.query.to || new Date().toISOString().slice(0, 10);
  const rows = await all(
    `SELECT a.*, u.full_name, u.role,
       ROUND(EXTRACT(EPOCH FROM (COALESCE(a.check_out, now()) - a.check_in))/3600, 2)::float AS hours
     FROM attendance a JOIN users u ON u.id=a.user_id
     WHERE a.work_date BETWEEN $1 AND $2 AND ($3::int IS NULL OR a.user_id=$3)
     ORDER BY a.check_in DESC`,
    [from, to, req.query.user_id ? Number(req.query.user_id) : null],
  );
  const summary = await all(
    `SELECT u.id AS user_id, u.full_name, COUNT(a.id)::int AS days,
       ROUND(SUM(EXTRACT(EPOCH FROM (COALESCE(a.check_out, now()) - a.check_in))/3600)::numeric, 2)::float AS hours
     FROM users u LEFT JOIN attendance a ON a.user_id=u.id AND a.work_date BETWEEN $1 AND $2
     WHERE u.role <> 'customer' AND u.active GROUP BY u.id ORDER BY u.full_name`,
    [from, to],
  );
  res.json({ from, to, rows, summary });
}));

export default r;
