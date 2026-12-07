import { Router } from "express";
import bcrypt from "bcryptjs";
import { one, q } from "../db.js";
import { sign, h, HttpError, requireAuth, STAFF } from "../auth.js";
import { upload, saveImage } from "../services/storage.js";
import { checkIn, resolveStaffByFace, requireLiveFace } from "./attendance.js";
import { parseEmbedding, DEFAULT_MODEL } from "../services/face.js";

const r = Router();

const publicUser = (u) => ({
  id: u.id, role: u.role, full_name: u.full_name, email: u.email, phone: u.phone,
  points: u.points, face_photo_url: u.face_photo_url, birthday: u.birthday, allergies: u.allergies,
  preferences: u.preferences, vip: u.vip,
});

// Khách tự đăng ký
r.post("/register", h(async (req, res) => {
  const { full_name, email, phone, password } = req.body;
  if (!full_name?.trim() || !email?.trim() || !password || password.length < 6)
    throw new HttpError(400, "Cần họ tên, email và mật khẩu từ 6 ký tự");
  if (await one("SELECT 1 FROM users WHERE lower(email)=lower($1)", [email.trim()]))
    throw new HttpError(409, "Email đã được dùng");
  const u = await one(
    `INSERT INTO users(role, full_name, email, phone, password_hash) VALUES ('customer',$1,$2,$3,$4) RETURNING *`,
    [full_name.trim(), email.trim().toLowerCase(), phone || null, await bcrypt.hash(password, 10)],
  );
  res.status(201).json({ token: sign(u), user: publicUser(u) });
}));

r.post("/login", h(async (req, res) => {
  const { email, password } = req.body;
  const u = await one("SELECT * FROM users WHERE lower(email)=lower($1) AND active", [email?.trim() || ""]);
  if (!u?.password_hash || !(await bcrypt.compare(password || "", u.password_hash)))
    throw new HttpError(401, "Sai email hoặc mật khẩu");
  res.json({ token: sign(u), user: publicUser(u) });
}));

/**
 * Đề 11: nhân viên đăng nhập bằng khuôn mặt + QR thẻ (không cần mật khẩu).
 * App kiểm tra người thật (chớp mắt, ML Kit) rồi gửi ảnh + mã QR + embedding MobileFaceNet (tuỳ chọn).
 * multipart: qr_token?, embedding?, face_model?, face_score, photo, checkin=1 (tự vào ca)
 * Xem docs/CONTRACT-V3.md mục 1 cho 4 trường hợp QR/embedding.
 */
r.post("/qr-login", upload.single("photo"), h(async (req, res) => {
  requireLiveFace(req);
  parseEmbedding(req.body.embedding, req.body.face_model || DEFAULT_MODEL);
  const photo = await saveImage(req.file, "face");
  const { user: u, face_match, enrolled_now } = await resolveStaffByFace(req.body, photo.url, "*");
  if (!u.face_photo_url) await q("UPDATE users SET face_photo_url=$1 WHERE id=$2", [photo.url, u.id]);
  let attendance = null;
  if (req.body.checkin === "1" || req.body.checkin === "true")
    attendance = await checkIn(u.id, photo.url, Number(req.body.face_score), req.headers["user-agent"], face_match);
  res.json({ token: sign(u), user: publicUser({ ...u, face_photo_url: u.face_photo_url || photo.url }), attendance, face_match, enrolled_now });
}));

r.get("/me", requireAuth(), h(async (req, res) => {
  res.json(publicUser(await one("SELECT * FROM users WHERE id=$1", [req.user.id])));
}));

r.put("/me", requireAuth(), h(async (req, res) => {
  const { full_name, phone, password, birthday, allergies, preferences } = req.body;
  if (password && password.length < 6) throw new HttpError(400, "Mật khẩu từ 6 ký tự");
  const u = await one(
    `UPDATE users SET full_name=COALESCE(NULLIF($1,''), full_name), phone=COALESCE($2, phone),
       password_hash=COALESCE($3, password_hash), birthday=COALESCE($5::date, birthday),
       allergies=COALESCE($6, allergies), preferences=COALESCE($7, preferences) WHERE id=$4 RETURNING *`,
    [full_name?.trim() || "", phone ?? null, password ? await bcrypt.hash(password, 10) : null, req.user.id,
     birthday || null, allergies ?? null, preferences ?? null],
  );
  res.json(publicUser(u));
}));

export default r;
