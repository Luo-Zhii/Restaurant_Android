// Đề 10: upload / xem / lưu trữ ảnh trên cloud + gửi email kèm ảnh
import { Router } from "express";
import { one, all, q } from "../db.js";
import { h, HttpError, requireAuth, MANAGERS } from "../auth.js";
import { upload, saveImage, localPathOf } from "../services/storage.js";
import { sendMail } from "../services/mail.js";

const r = Router();

// Upload ảnh lên server/Cloudinary. Nếu app đã tự đưa lên Firebase Storage thì gửi body {url, storage:'firebase'}
r.post("/", requireAuth(), upload.single("image"), h(async (req, res) => {
  let url = req.body.url, storage = req.body.storage || "firebase";
  if (req.file) ({ url, storage } = await saveImage(req.file, "gallery"));
  if (!url) throw new HttpError(400, "Thiếu ảnh");
  res.status(201).json(await one(
    "INSERT INTO photos(user_id, url, caption, storage) VALUES ($1,$2,$3,$4) RETURNING *",
    [req.user.id, url, (req.body.caption || "").slice(0, 300), storage]));
}));

// Chỉ upload, trả url (dùng cho ảnh món, ảnh đánh giá từ app)
r.post("/upload", requireAuth(), upload.single("image"), h(async (req, res) => {
  if (!req.file) throw new HttpError(400, "Thiếu ảnh");
  res.status(201).json(await saveImage(req.file, req.body.folder || "misc"));
}));

r.get("/", requireAuth(), h(async (req, res) => {
  const mine = req.query.all !== "1" || !MANAGERS.includes(req.user.role);
  res.json(await all(
    `SELECT p.*, u.full_name FROM photos p LEFT JOIN users u ON u.id=p.user_id
     WHERE ($1::boolean IS NOT TRUE OR p.user_id=$2) ORDER BY p.created_at DESC LIMIT 200`,
    [mine, req.user.id]));
}));

r.delete("/:id", requireAuth(), h(async (req, res) => {
  const p = await one("SELECT * FROM photos WHERE id=$1", [req.params.id]);
  if (!p) throw new HttpError(404, "Không thấy ảnh");
  if (p.user_id !== req.user.id && !MANAGERS.includes(req.user.role)) throw new HttpError(403, "Không phải ảnh của bạn");
  await q("DELETE FROM photos WHERE id=$1", [p.id]);
  res.status(204).end();
}));

// Gửi email có đính kèm ảnh: body { to, message, photo_ids:[...] }
r.post("/email", requireAuth(), h(async (req, res) => {
  const { to, message = "", photo_ids = [] } = req.body;
  if (!to || !/^\S+@\S+\.\S+$/.test(to)) throw new HttpError(400, "Email nhận không hợp lệ");
  const photos = await all("SELECT * FROM photos WHERE id = ANY($1) AND (user_id=$2 OR $3)",
    [photo_ids.map(Number), req.user.id, MANAGERS.includes(req.user.role)]);
  if (!photos.length) throw new HttpError(400, "Chọn ít nhất 1 ảnh");
  const attachments = photos.map((p, i) => {
    const local = localPathOf(p.url);
    return local ? { filename: `anh-${i + 1}.jpg`, path: local } : { filename: `anh-${i + 1}.jpg`, path: p.url };
  });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  res.json(await sendMail({
    to, kind: "photo", subject: `${req.user.full_name} gửi bạn ảnh từ Bếp Ấm`,
    html: `<p>${esc(message) || "Gửi bạn vài tấm ảnh ở Bếp Ấm."}</p><p>— ${esc(req.user.full_name)}</p>`,
    attachments,
  }));
}));

export default r;
