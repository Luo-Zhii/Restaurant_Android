import { Router } from "express";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import QRCode from "qrcode";
import { one, all, q } from "../db.js";
import { h, HttpError, requireAuth, MANAGERS, STAFF } from "../auth.js";
import { sendMail } from "../services/mail.js";
import { vndText } from "../services/invoice.js";

const r = Router();
const mgr = requireAuth(...MANAGERS);
const newToken = (p) => `${p}-${crypto.randomBytes(9).toString("base64url")}`;

// ===== Nhân viên =====
r.get("/staff", mgr, h(async (_req, res) => {
  res.json(await all(
    `SELECT id, role, full_name, email, phone, qr_token, face_photo_url, active, created_at,
       face_embedding IS NOT NULL AS face_enrolled, face_model, face_samples, face_enrolled_at FROM users
     WHERE role <> 'customer' ORDER BY active DESC, role, full_name`));
}));
r.post("/staff", requireAuth("admin"), h(async (req, res) => {
  const b = req.body;
  if (!b.full_name?.trim() || !STAFF.includes(b.role)) throw new HttpError(400, "Cần họ tên và vai trò hợp lệ");
  if (b.email && (await one("SELECT 1 FROM users WHERE lower(email)=lower($1)", [b.email]))) throw new HttpError(409, "Email đã dùng");
  res.status(201).json(await one(
    `INSERT INTO users(role, full_name, email, phone, password_hash, qr_token) VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING id, role, full_name, email, phone, qr_token, active`,
    [b.role, b.full_name.trim(), b.email?.toLowerCase() || null, b.phone || null,
     b.password ? await bcrypt.hash(b.password, 10) : null, newToken("NV")]));
}));
r.put("/staff/:id", requireAuth("admin"), h(async (req, res) => {
  const b = req.body;
  const u = await one(
    `UPDATE users SET full_name=COALESCE($1,full_name), role=COALESCE($2,role), phone=COALESCE($3,phone),
       active=COALESCE($4,active), password_hash=COALESCE($5,password_hash)
     WHERE id=$6 AND role<>'customer' RETURNING id, role, full_name, email, phone, qr_token, active`,
    [b.full_name?.trim() || null, STAFF.includes(b.role) ? b.role : null, b.phone ?? null, b.active ?? null,
     b.password ? await bcrypt.hash(b.password, 10) : null, req.params.id]);
  if (!u) throw new HttpError(404, "Không thấy nhân viên");
  res.json(u);
}));
// Cấp lại thẻ (thẻ cũ mất hiệu lực ngay)
r.post("/staff/:id/reset-qr", requireAuth("admin"), h(async (req, res) => {
  res.json(await one("UPDATE users SET qr_token=$1 WHERE id=$2 AND role<>'customer' RETURNING id, qr_token", [newToken("NV"), req.params.id]));
}));
r.post("/staff/:id/reset-face", requireAuth("admin"), h(async (req, res) => {
  await q(`UPDATE users SET face_photo_url=NULL, face_embedding=NULL, face_model=NULL, face_samples=0,
    face_enrolled_at=NULL WHERE id=$1`, [req.params.id]);
  res.json({ ok: true });
}));
// Ảnh QR thẻ nhân viên (PNG) — in ra dán thẻ. Cho phép ?token= để mở trong thẻ <img>
r.get("/staff/:id/qr.png", mgr, h(async (req, res) => {
  const u = await one("SELECT qr_token FROM users WHERE id=$1", [req.params.id]);
  if (!u?.qr_token) throw new HttpError(404, "Nhân viên chưa có thẻ");
  res.type("png").send(await QRCode.toBuffer(u.qr_token, { width: 360, margin: 2 }));
}));

// ===== Khách hàng =====
r.get("/customers", mgr, h(async (req, res) => {
  res.json(await all(
    `SELECT u.id, u.full_name, u.email, u.phone, u.points, u.active, u.created_at, u.vip, u.birthday, u.allergies,
       (SELECT COUNT(*) FROM reservations r WHERE r.customer_id=u.id AND r.status='completed')::int AS visits,
       (SELECT COUNT(*) FROM reservations r WHERE r.customer_id=u.id AND r.status='no_show')::int AS no_shows,
       COUNT(o.id) FILTER (WHERE o.status='paid')::int AS orders,
       COALESCE(SUM(o.total) FILTER (WHERE o.status='paid'),0)::float AS spent,
       MAX(o.created_at) AS last_order,
       CASE WHEN COALESCE(SUM(o.total) FILTER (WHERE o.status='paid'),0) >= 5000000 THEN 'Vàng'
            WHEN COALESCE(SUM(o.total) FILTER (WHERE o.status='paid'),0) >= 2000000 THEN 'Bạc' ELSE 'Thường' END AS tier
     FROM users u LEFT JOIN orders o ON o.customer_id=u.id
     WHERE u.role='customer' AND ($1::text IS NULL OR unaccent_vi(u.full_name||' '||COALESCE(u.email,'')||' '||COALESCE(u.phone,'')) ILIKE '%'||unaccent_vi($1)||'%')
     GROUP BY u.id ORDER BY spent DESC, u.created_at DESC`,
    [req.query.q?.trim() || null]));
}));
// Phục vụ tra khách quen khi gọi món (POS): chỉ thông tin cần để phục vụ, không lộ chi tiêu/email
r.get("/customers/lookup", requireAuth(...STAFF), h(async (req, res) => {
  const kw = req.query.q?.trim();
  if (!kw || kw.length < 2) return res.json([]);
  res.json(await all(
    `SELECT id, full_name, phone, vip, birthday, allergies, preferences, staff_note, points,
       (SELECT COUNT(*) FROM reservations r WHERE r.customer_id=u.id AND r.status='completed')::int AS visits
     FROM users u WHERE role='customer' AND active
       AND unaccent_vi(full_name||' '||COALESCE(phone,'')) ILIKE '%'||unaccent_vi($1)||'%'
     ORDER BY vip DESC, full_name LIMIT 10`, [kw]));
}));
r.get("/customers/:id", mgr, h(async (req, res) => {
  const u = await one(
    `SELECT id, full_name, email, phone, points, active, created_at, vip, birthday, allergies, preferences, staff_note
     FROM users WHERE id=$1 AND role='customer'`, [req.params.id]);
  if (!u) throw new HttpError(404, "Không thấy khách");
  u.orders = await all("SELECT id, code, status, total, created_at FROM orders WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 50", [u.id]);
  u.reservations = await all("SELECT id, code, status, party_size, reserved_at, occasion FROM reservations WHERE customer_id=$1 ORDER BY reserved_at DESC LIMIT 30", [u.id]);
  u.feedback = await all("SELECT f.*, o.code FROM feedback f JOIN orders o ON o.id=f.order_id WHERE f.user_id=$1 ORDER BY f.created_at DESC LIMIT 10", [u.id]);
  u.favorites = await all(
    `SELECT oi.name, SUM(oi.qty)::int AS qty FROM order_items oi JOIN orders o ON o.id=oi.order_id
     WHERE o.customer_id=$1 AND oi.status<>'cancelled' GROUP BY oi.name ORDER BY qty DESC LIMIT 5`, [u.id]);
  res.json(u);
}));
r.put("/customers/:id", mgr, h(async (req, res) => {
  const b = req.body;
  const u = await one(
    `UPDATE users SET points=COALESCE($1,points), active=COALESCE($2,active), vip=COALESCE($4,vip),
       allergies=COALESCE($5,allergies), preferences=COALESCE($6,preferences), staff_note=COALESCE($7,staff_note),
       birthday=COALESCE($8::date,birthday)
     WHERE id=$3 AND role='customer' RETURNING id, points, active, vip, allergies, preferences, staff_note, birthday`,
    [b.points ?? null, b.active ?? null, req.params.id, b.vip ?? null, b.allergies ?? null, b.preferences ?? null,
     b.staff_note ?? null, b.birthday || null]);
  if (!u) throw new HttpError(404, "Không thấy khách");
  res.json(u);
}));

// ===== Bàn =====
r.get("/tables", requireAuth(...STAFF), h(async (_req, res) => {
  res.json(await all(
    `SELECT t.*, o.id AS open_order_id, o.code AS open_order_code, o.status AS open_order_status, o.total AS open_order_total
     FROM dining_tables t
     LEFT JOIN LATERAL (SELECT * FROM orders WHERE table_id=t.id AND status IN ('pending','cooking','ready','served')
                        ORDER BY created_at DESC LIMIT 1) o ON true
     ORDER BY t.code`));
}));
r.post("/tables", mgr, h(async (req, res) => {
  if (!req.body.code?.trim()) throw new HttpError(400, "Thiếu mã bàn");
  if (await one("SELECT 1 FROM dining_tables WHERE upper(code)=upper($1)", [req.body.code.trim()])) throw new HttpError(409, "Trùng mã bàn");
  res.status(201).json(await one("INSERT INTO dining_tables(code, seats, qr_token) VALUES ($1,$2,$3) RETURNING *",
    [req.body.code.trim(), Number(req.body.seats) || 4, newToken("BAN")]));
}));
r.put("/tables/:id", mgr, h(async (req, res) => {
  res.json(await one("UPDATE dining_tables SET code=COALESCE($1,code), seats=COALESCE($2,seats) WHERE id=$3 RETURNING *",
    [req.body.code?.trim() || null, req.body.seats ?? null, req.params.id]));
}));
r.delete("/tables/:id", mgr, h(async (req, res) => {
  await q("DELETE FROM dining_tables WHERE id=$1", [req.params.id]);
  res.status(204).end();
}));
// QR dán trên bàn: nội dung "bepam://table/<token>" để app Android nhận diện
r.get("/tables/:id/qr.png", mgr, h(async (req, res) => {
  const t = await one("SELECT qr_token FROM dining_tables WHERE id=$1", [req.params.id]);
  if (!t) throw new HttpError(404, "Không thấy bàn");
  res.type("png").send(await QRCode.toBuffer(`bepam://table/${t.qr_token}`, { width: 360, margin: 2 }));
}));

// ===== Khuyến mãi =====
r.get("/promotions", mgr, h(async (_req, res) => res.json(await all("SELECT * FROM promotions ORDER BY active DESC, code"))));
r.post("/promotions", mgr, h(async (req, res) => {
  const p = Number(req.body.percent);
  if (!req.body.code?.trim() || !(p >= 1 && p <= 100)) throw new HttpError(400, "Cần mã và % giảm 1–100");
  res.status(201).json(await one("INSERT INTO promotions(code, percent) VALUES (upper($1),$2) RETURNING *", [req.body.code.trim(), p]));
}));
r.put("/promotions/:id", mgr, h(async (req, res) => {
  res.json(await one("UPDATE promotions SET percent=COALESCE($1,percent), active=COALESCE($2,active) WHERE id=$3 RETURNING *",
    [req.body.percent ?? null, req.body.active ?? null, req.params.id]));
}));

// ===== Thống kê =====
// ?period=day|week|month&from=&to=
r.get("/stats", mgr, h(async (req, res) => {
  const period = ["day", "week", "month"].includes(req.query.period) ? req.query.period : "day";
  const from = req.query.from || new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
  const to = req.query.to || new Date().toISOString().slice(0, 10);
  const range = [from, to];
  // Giá vốn = giá trị NVL xuất theo định mức (trừ phần hoàn kho)
  const series = await all(
    `WITH rev AS (
       SELECT date_trunc('${period}', created_at)::date AS k, SUM(total) AS revenue, COUNT(*) AS orders
       FROM orders WHERE status='paid' AND created_at::date BETWEEN $1 AND $2 GROUP BY 1),
     cogs AS (
       SELECT date_trunc('${period}', created_at)::date AS k, -SUM(qty*unit_cost) AS cogs
       FROM stock_moves WHERE kind IN ('issue_order','reverse') AND created_at::date BETWEEN $1 AND $2 GROUP BY 1)
     SELECT COALESCE(rev.k, cogs.k) AS period, COALESCE(revenue,0)::float AS revenue, COALESCE(orders,0)::int AS orders,
            ROUND(COALESCE(cogs,0)::numeric,0)::float AS cogs
     FROM rev FULL JOIN cogs ON cogs.k=rev.k ORDER BY 1`, range);
  const totals = await one(
    `SELECT COALESCE(SUM(total),0)::float AS revenue, COUNT(*)::int AS orders,
       COALESCE(ROUND(AVG(total)),0)::float AS avg_order, COUNT(DISTINCT customer_id)::int AS customers
     FROM orders WHERE status='paid' AND created_at::date BETWEEN $1 AND $2`, range);
  totals.cogs = series.reduce((s, x) => s + x.cogs, 0);
  totals.gross_profit = totals.revenue - totals.cogs;
  const top = await all(
    `SELECT oi.dish_id, oi.name, SUM(oi.qty)::int AS qty, SUM(oi.qty*oi.unit_price)::float AS revenue
     FROM order_items oi JOIN orders o ON o.id=oi.order_id
     WHERE o.status='paid' AND oi.status<>'cancelled' AND o.created_at::date BETWEEN $1 AND $2
     GROUP BY oi.dish_id, oi.name ORDER BY qty DESC LIMIT 10`, range);
  const byHour = await all(
    `SELECT EXTRACT(HOUR FROM created_at)::int AS hour, COUNT(*)::int AS orders
     FROM orders WHERE status='paid' AND created_at::date BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 1`, range);
  const byCategory = await all(
    `SELECT COALESCE(c.name,'Khác') AS category, SUM(oi.qty*oi.unit_price)::float AS revenue
     FROM order_items oi JOIN orders o ON o.id=oi.order_id LEFT JOIN dishes d ON d.id=oi.dish_id LEFT JOIN categories c ON c.id=d.category_id
     WHERE o.status='paid' AND oi.status<>'cancelled' AND o.created_at::date BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 2 DESC`, range);
  const stock = await one(
    `SELECT COUNT(*) FILTER (WHERE stock <= min_stock)::int AS low_count,
       ROUND(SUM(GREATEST(stock,0)*avg_cost))::float AS stock_value FROM material_stock WHERE active`);
  const waste = await one(
    `SELECT ROUND(COALESCE(-SUM(qty*unit_cost),0))::float AS value FROM stock_moves WHERE kind='waste' AND created_at::date BETWEEN $1 AND $2`, range);
  // Chỉ số nhà hàng: lượt khách (covers), chi tiêu/khách, tip, đặt bàn, no-show, NPS
  const covers = await one(
    `SELECT COALESCE(SUM(guests),0)::int AS covers, COALESCE(SUM(tip),0)::float AS tips,
       COALESCE(SUM(service_charge),0)::float AS service_charge, COALESCE(SUM(vat),0)::float AS vat
     FROM orders WHERE status='paid' AND created_at::date BETWEEN $1 AND $2`, range);
  totals.covers = covers.covers;
  totals.per_cover = covers.covers ? Math.round(totals.revenue / covers.covers) : 0;
  totals.tips = covers.tips;
  totals.service_charge = covers.service_charge;
  totals.vat = covers.vat;
  const rsv = await one(
    `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status='completed')::int AS completed,
       COUNT(*) FILTER (WHERE status='no_show')::int AS no_show, COUNT(*) FILTER (WHERE status='cancelled')::int AS cancelled
     FROM reservations WHERE (reserved_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN $1 AND $2`, range);
  rsv.no_show_rate = rsv.total ? Math.round((100 * rsv.no_show) / rsv.total) : 0;
  const fb = await one(
    `SELECT COUNT(*)::int AS responses,
       COALESCE(ROUND(100.0*(COUNT(*) FILTER (WHERE nps>=9) - COUNT(*) FILTER (WHERE nps<=6)) / NULLIF(COUNT(*),0)),0)::int AS nps
     FROM feedback WHERE created_at::date BETWEEN $1 AND $2`, range);
  const byStation = await all(
    `SELECT oi.station, COUNT(*)::int AS items,
       ROUND(AVG(EXTRACT(EPOCH FROM (o.updated_at - COALESCE(oi.fired_at, o.created_at)))/60)::numeric,1)::float AS avg_minutes
     FROM order_items oi JOIN orders o ON o.id=oi.order_id
     WHERE oi.status='done' AND o.created_at::date BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 1`, range);
  res.json({ period, from, to, totals, series, top, byHour, byCategory, stock, waste: waste.value, reservations: rsv, feedback: fb, byStation });
}));

// Gửi báo cáo ngày qua email (CSV đính kèm: doanh thu + NVL sắp hết)
r.post("/stats/email", mgr, h(async (req, res) => {
  const to = req.body.email || req.user.email;
  if (!to) throw new HttpError(400, "Thiếu email nhận");
  const d = req.body.date || new Date().toISOString().slice(0, 10);
  const t = await one(`SELECT COALESCE(SUM(total),0)::float AS revenue, COUNT(*)::int AS orders FROM orders WHERE status='paid' AND created_at::date=$1`, [d]);
  const low = await all(`SELECT code, name, unit, stock, min_stock FROM material_stock WHERE active AND stock <= min_stock ORDER BY code`);
  const csv = "﻿Mã,Tên,ĐVT,Tồn,Tối thiểu\n" + low.map((m) => [m.code, `"${m.name}"`, m.unit, m.stock, m.min_stock].join(",")).join("\n");
  res.json(await sendMail({
    to, kind: "report", subject: `Báo cáo ngày ${d} — Bếp Ấm`,
    html: `<h3>Báo cáo ngày ${d}</h3><p>Doanh thu: <b>${vndText(t.revenue)}</b> — ${t.orders} đơn.</p>
           <p>NVL dưới mức tối thiểu: <b>${low.length}</b> (xem file đính kèm).</p>`,
    attachments: [{ filename: `nvl-sap-het-${d}.csv`, content: csv, contentType: "text/csv" }],
  }));
}));

r.get("/mail-log", mgr, h(async (_req, res) => res.json(await all("SELECT * FROM mail_log ORDER BY created_at DESC LIMIT 100"))));

export default r;
