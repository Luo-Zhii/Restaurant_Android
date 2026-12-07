// Phục vụ tại bàn: sơ đồ bàn, khách gọi phục vụ, đánh giá trải nghiệm, cài đặt nhà hàng
import { Router } from "express";
import { one, all } from "../db.js";
import { h, HttpError, requireAuth, optionalAuth, STAFF, MANAGERS } from "../auth.js";
import { getSetting, setSetting, SETTING_KEYS } from "../services/settings.js";
import { emitKitchen } from "../services/realtime.js";

const r = Router();

// ===== Cài đặt =====
r.get("/settings", h(async (_req, res) => {
  const out = {};
  for (const k of SETTING_KEYS) out[k] = await getSetting(k);
  res.json(out);
}));
r.put("/settings/:key", requireAuth("admin"), h(async (req, res) => {
  if (!SETTING_KEYS.includes(req.params.key)) throw new HttpError(404, "Không có mục cài đặt này");
  const v = req.body || {};
  if (req.params.key === "payment") {
    if (v.bank_bin !== undefined && !/^\d{6}$/.test(String(v.bank_bin))) throw new HttpError(400, "Mã BIN ngân hàng phải 6 chữ số");
    if (v.account_no !== undefined && !/^[0-9A-Za-z]{4,19}$/.test(String(v.account_no))) throw new HttpError(400, "Số tài khoản không hợp lệ");
  }
  if (req.params.key === "billing") {
    for (const f of ["service_charge_pct", "vat_pct"])
      if (v[f] !== undefined && !(Number(v[f]) >= 0 && Number(v[f]) <= 30)) throw new HttpError(400, "Phần trăm 0–30");
  }
  res.json(await setSetting(req.params.key, v));
}));

// ===== Sơ đồ bàn: trạng thái từng bàn =====
// free | reserved (có đặt trong 2 giờ tới) | seated (có đơn mở) | bill (khách xin thanh toán)
r.get("/floor", requireAuth(...STAFF), h(async (_req, res) => {
  const tables = await all(
    `SELECT t.*, o.id AS order_id, o.code AS order_code, o.status AS order_status, o.total AS order_total,
            o.guests, o.created_at AS seated_at, w.full_name AS waiter_name, cu.vip, cu.full_name AS customer_name,
            nx.id AS next_rsv_id, nx.code AS next_rsv_code, nx.reserved_at AS next_rsv_at, nx.guest_name AS next_rsv_name,
            nx.party_size AS next_rsv_party, nx.occasion AS next_rsv_occasion,
            (SELECT json_agg(json_build_object('id', s.id, 'kind', s.kind, 'note', s.note, 'created_at', s.created_at))
               FROM service_requests s WHERE s.table_id=t.id AND s.status='open') AS requests,
            (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id AND i.status='held')::int AS held_items
     FROM dining_tables t
     LEFT JOIN LATERAL (SELECT * FROM orders WHERE table_id=t.id AND status IN ('pending','cooking','ready','served')
                        ORDER BY created_at DESC LIMIT 1) o ON true
     LEFT JOIN users w ON w.id=o.waiter_id
     LEFT JOIN users cu ON cu.id=o.customer_id
     LEFT JOIN LATERAL (SELECT * FROM reservations WHERE table_id=t.id AND status IN ('pending','confirmed')
                        AND reserved_at BETWEEN now() - interval '30 minutes' AND now() + interval '2 hours'
                        ORDER BY reserved_at LIMIT 1) nx ON true
     ORDER BY t.area, t.code`);
  for (const t of tables) {
    t.requests = t.requests || [];
    t.state = t.requests.some((x) => x.kind === "bill") ? "bill" : t.order_id ? "seated" : t.next_rsv_id ? "reserved" : "free";
  }
  const areas = [...new Set(tables.map((t) => t.area))];
  res.json({ areas, tables });
}));

// Kéo-thả sơ đồ: lưu vị trí/khu/hình dạng
r.put("/floor/:tableId", requireAuth(...MANAGERS), h(async (req, res) => {
  const b = req.body;
  const t = await one(
    `UPDATE dining_tables SET pos_x=COALESCE($1,pos_x), pos_y=COALESCE($2,pos_y), area=COALESCE($3,area), shape=COALESCE($4,shape), seats=COALESCE($5,seats)
     WHERE id=$6 RETURNING *`,
    [b.pos_x ?? null, b.pos_y ?? null, b.area || null, ["square", "round", "long"].includes(b.shape) ? b.shape : null, b.seats ?? null, req.params.tableId]);
  if (!t) throw new HttpError(404, "Không thấy bàn");
  res.json(t);
}));

// ===== Khách gọi phục vụ (không cần đăng nhập: quét QR bàn) =====
r.post("/service-requests", optionalAuth, h(async (req, res) => {
  const { table_token, table_id, kind = "call_waiter", note = "" } = req.body;
  if (!["call_waiter", "bill", "water", "other"].includes(kind)) throw new HttpError(400, "Loại yêu cầu không hợp lệ");
  const t = table_token
    ? await one("SELECT * FROM dining_tables WHERE qr_token=$1", [table_token])
    : await one("SELECT * FROM dining_tables WHERE id=$1", [table_id || 0]);
  if (!t) throw new HttpError(400, "Không xác định được bàn");
  // Chống bấm liên tục: cùng loại còn mở thì trả lại yêu cầu cũ
  const dup = await one("SELECT * FROM service_requests WHERE table_id=$1 AND kind=$2 AND status='open'", [t.id, kind]);
  if (dup) return res.json({ ...dup, table_code: t.code, duplicate: true });
  const order = await one("SELECT id FROM orders WHERE table_id=$1 AND status IN ('pending','cooking','ready','served') ORDER BY id DESC LIMIT 1", [t.id]);
  const row = await one(
    "INSERT INTO service_requests(table_id, order_id, kind, note) VALUES ($1,$2,$3,$4) RETURNING *",
    [t.id, order?.id ?? null, kind, String(note).slice(0, 200)]);
  const payload = { ...row, table_code: t.code, area: t.area };
  emitKitchen("service:request", payload);
  res.status(201).json(payload);
}));

r.get("/service-requests", requireAuth(...STAFF), h(async (req, res) => {
  res.json(await all(
    `SELECT s.*, t.code AS table_code, t.area, u.full_name AS handled_by_name
     FROM service_requests s JOIN dining_tables t ON t.id=s.table_id LEFT JOIN users u ON u.id=s.handled_by
     WHERE ($1::text IS NULL OR s.status=$1) ORDER BY s.status, s.created_at DESC LIMIT 100`,
    [req.query.status || "open"]));
}));

r.patch("/service-requests/:id", requireAuth(...STAFF), h(async (req, res) => {
  const row = await one(
    "UPDATE service_requests SET status='done', handled_by=$2, handled_at=now() WHERE id=$1 AND status='open' RETURNING *",
    [req.params.id, req.user.id]);
  if (!row) throw new HttpError(409, "Yêu cầu đã được xử lý");
  emitKitchen("service:done", row);
  res.json(row);
}));

// ===== Đánh giá trải nghiệm sau bữa (NPS) =====
r.post("/feedback", optionalAuth, h(async (req, res) => {
  const b = req.body;
  const o = await one("SELECT id, customer_id, status FROM orders WHERE id=$1", [b.order_id || 0]);
  if (!o) throw new HttpError(404, "Không thấy đơn");
  if (o.status !== "paid") throw new HttpError(409, "Đánh giá sau khi thanh toán");
  if (o.customer_id && o.customer_id !== req.user?.id) throw new HttpError(403, "Không phải đơn của bạn");
  const n = (x, lo, hi) => { const v = Number(x); if (!(Number.isInteger(v) && v >= lo && v <= hi)) throw new HttpError(400, "Điểm đánh giá không hợp lệ"); return v; };
  const row = await one(
    `INSERT INTO feedback(order_id, user_id, food, service, ambience, nps, comment) VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (order_id) DO UPDATE SET food=$3, service=$4, ambience=$5, nps=$6, comment=$7 RETURNING *`,
    [o.id, req.user?.id ?? null, n(b.food, 1, 5), n(b.service, 1, 5), n(b.ambience, 1, 5), n(b.nps, 0, 10), String(b.comment || "").slice(0, 1000)]);
  if (row.nps <= 6) emitKitchen("feedback:detractor", { order_id: o.id, nps: row.nps, comment: row.comment });
  res.status(201).json(row);
}));

// NPS = %promoter (9–10) − %detractor (0–6)
r.get("/feedback", requireAuth(...MANAGERS), h(async (req, res) => {
  const from = req.query.from || new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10);
  const to = req.query.to || new Date().toISOString().slice(0, 10);
  const summary = await one(
    `SELECT COUNT(*)::int AS responses, ROUND(AVG(food)::numeric,2)::float AS food, ROUND(AVG(service)::numeric,2)::float AS service,
       ROUND(AVG(ambience)::numeric,2)::float AS ambience,
       COALESCE(ROUND(100.0*(COUNT(*) FILTER (WHERE nps>=9) - COUNT(*) FILTER (WHERE nps<=6)) / NULLIF(COUNT(*),0)),0)::int AS nps
     FROM feedback WHERE created_at::date BETWEEN $1 AND $2`, [from, to]);
  const rows = await all(
    `SELECT f.*, o.code, u.full_name FROM feedback f JOIN orders o ON o.id=f.order_id LEFT JOIN users u ON u.id=f.user_id
     WHERE f.created_at::date BETWEEN $1 AND $2 ORDER BY f.created_at DESC LIMIT 200`, [from, to]);
  res.json({ from, to, summary, rows });
}));

export default r;


