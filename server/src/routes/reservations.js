// Đặt bàn kiểu OpenTable/Resy: khung giờ trống, tự xếp bàn, cọc nhóm đông, danh sách chờ, nhận bàn, no-show
import { Router } from "express";
import { one, all, tx, nextCode, pool } from "../db.js";
import { h, HttpError, requireAuth, optionalAuth, STAFF } from "../auth.js";
import { getSetting } from "../services/settings.js";
import { sendMail } from "../services/mail.js";
import { emitKitchen } from "../services/realtime.js";
import { vndText } from "../services/invoice.js";
import { vietqr } from "../services/vietqr.js";

const r = Router();
const TZ = "+07:00"; // giờ Việt Nam
const ACTIVE = ["pending", "confirmed", "seated"];

/** "2026-11-08" + "19:30" → Date theo giờ VN */
export const vnTime = (date, hm) => new Date(`${date}T${hm}:00${TZ}`);
const hmOf = (d) => new Date(d).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Ho_Chi_Minh" });
const dateOf = (d) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });

/** Bàn bị chiếm trong [start, start+dur) bởi đặt bàn khác (trừ excludeId) */
async function busyTables(c, start, durMin, excludeId = 0) {
  const end = new Date(start.getTime() + durMin * 60000);
  const rows = (await c.query(
    `SELECT table_id FROM reservations
     WHERE table_id IS NOT NULL AND status = ANY($1) AND id <> $2
       AND reserved_at < $4 AND reserved_at + make_interval(mins => duration_minutes) > $3`,
    [ACTIVE, excludeId, start, end])).rows;
  return new Set(rows.map((x) => x.table_id));
}

/** Chọn bàn nhỏ nhất đủ chỗ (không quá thừa 4 ghế), ưu tiên khu khách chọn */
async function pickTable(c, start, dur, party, area, excludeId) {
  const busy = await busyTables(c, start, dur, excludeId);
  const tables = (await c.query(
    "SELECT * FROM dining_tables WHERE seats >= $1 AND seats <= $1 + 4 ORDER BY (area = $2) DESC, seats, code",
    [party, area || ""])).rows;
  return tables.find((t) => !busy.has(t.id) && (!area || t.area === area)) || null;
}

function validateSlot(cfg, date, hm) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !/^\d{2}:\d{2}$/.test(hm || "")) throw new HttpError(400, "Ngày/giờ không hợp lệ");
  if (hm < cfg.open || hm > cfg.last_seating) throw new HttpError(400, `Nhận đặt bàn từ ${cfg.open} đến ${cfg.last_seating}`);
  const start = vnTime(date, hm);
  if (start.getTime() < Date.now() - 5 * 60000) throw new HttpError(400, "Không đặt được giờ đã qua");
  if (start.getTime() > Date.now() + 60 * 864e5) throw new HttpError(400, "Chỉ nhận đặt trước tối đa 60 ngày");
  return start;
}

// Khung giờ trống: ?date=YYYY-MM-DD&party_size=4&area=
r.get("/availability", h(async (req, res) => {
  const cfg = await getSetting("reservation");
  const date = req.query.date || dateOf(new Date());
  const party = Math.max(1, Number(req.query.party_size) || 2);
  const area = req.query.area || null;
  const areas = (await all("SELECT DISTINCT area FROM dining_tables ORDER BY area")).map((x) => x.area);
  const [oh, om] = cfg.open.split(":").map(Number);
  const [lh, lm] = cfg.last_seating.split(":").map(Number);
  const slots = [];
  for (let m = oh * 60 + om; m <= lh * 60 + lm; m += cfg.slot_minutes) {
    const hm = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const start = vnTime(date, hm);
    if (start.getTime() < Date.now()) continue;
    const t = await pickTable(pool, start, cfg.duration_minutes, party, area, 0);
    slots.push({ time: hm, available: !!t, table_code: t?.code ?? null, area: t?.area ?? null });
  }
  const deposit = party >= cfg.deposit_min_party ? party * cfg.deposit_per_guest : 0;
  res.json({ date, party_size: party, areas, slots, deposit, duration_minutes: cfg.duration_minutes });
}));

const SELECT = `
SELECT r.*, t.code AS table_code, t.area AS table_area, u.vip, u.allergies, u.preferences, u.staff_note,
  (SELECT COUNT(*) FROM reservations x WHERE x.customer_id=r.customer_id AND x.status='completed')::int AS visits
FROM reservations r LEFT JOIN dining_tables t ON t.id=r.table_id LEFT JOIN users u ON u.id=r.customer_id`;
const getRsv = (id) => one(`${SELECT} WHERE r.id=$1`, [id]);

/** File lịch .ics để khách thêm vào Google/Apple Calendar */
function ics(rs, restaurant) {
  const fmt = (d) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = new Date(new Date(rs.reserved_at).getTime() + rs.duration_minutes * 60000);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//BepAm//Reservation//VI", "BEGIN:VEVENT",
    `UID:${rs.code}@bepam`, `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(rs.reserved_at)}`, `DTEND:${fmt(end)}`,
    `SUMMARY:Đặt bàn ${restaurant.name} (${rs.party_size} khách)`,
    `LOCATION:${restaurant.address || restaurant.name}`,
    `DESCRIPTION:Mã đặt bàn ${rs.code}${rs.table_code ? ` - bàn ${rs.table_code}` : ""}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

async function mailReservation(rs, kind = "confirm") {
  if (!rs.guest_email) return null;
  const restaurant = await getSetting("restaurant");
  const when = `${hmOf(rs.reserved_at)} ngày ${new Date(rs.reserved_at).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`;
  const title = { confirm: "Xác nhận đặt bàn", cancel: "Đã huỷ đặt bàn", waitlist: "Đã vào danh sách chờ", deposit: "Cần đặt cọc" }[kind];
  return sendMail({
    to: rs.guest_email, kind: "reservation",
    subject: `${title} ${rs.code} — ${restaurant.name}`,
    html: `<p>Kính gửi ${rs.guest_name},</p>
      <p>${title} <b>${rs.code}</b>: ${rs.party_size} khách lúc <b>${when}</b>${rs.table_code ? `, bàn ${rs.table_code} (${rs.table_area})` : ""}.</p>
      ${rs.deposit_amount && !rs.deposit_paid ? `<p>Vui lòng chuyển cọc <b>${vndText(rs.deposit_amount)}</b>, nội dung "${rs.code}". Bàn giữ tối đa 24 giờ.</p>` : ""}
      ${rs.occasion ? `<p>Dịp: ${rs.occasion} — nhà hàng sẽ chuẩn bị chu đáo.</p>` : ""}
      <p>${restaurant.name} · ${restaurant.address} · ${restaurant.phone}</p>`,
    attachments: kind === "cancel" ? [] : [{ filename: `${rs.code}.ics`, content: ics(rs, restaurant), contentType: "text/calendar" }],
  });
}

/**
 * Đặt bàn. body: { date, time, party_size, area, occasion, special_requests, guest_name, guest_phone, guest_email,
 *                 waitlist (true: hết bàn thì vào danh sách chờ), table_id (nhân viên chỉ định), source }
 */
r.post("/", optionalAuth, h(async (req, res) => {
  const b = req.body;
  const cfg = await getSetting("reservation");
  const isStaff = STAFF.includes(req.user?.role);
  const party = Number(b.party_size);
  if (!(party >= 1 && party <= 30)) throw new HttpError(400, "Số khách 1–30");
  const start = validateSlot(cfg, b.date, b.time);
  const me = req.user?.role === "customer" ? await one("SELECT * FROM users WHERE id=$1", [req.user.id]) : null;
  const name = (b.guest_name || me?.full_name || "").trim();
  const phone = (b.guest_phone || me?.phone || "").trim();
  if (!name || !/^[0-9+ ]{8,15}$/.test(phone)) throw new HttpError(400, "Cần tên và số điện thoại hợp lệ");
  const id = await tx(async (c) => {
    // Khoá theo ngày để 2 người không cùng lúc lấy 1 bàn
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`rsv:${b.date}`]);
    let table = null;
    if (isStaff && b.table_id) {
      table = (await c.query("SELECT * FROM dining_tables WHERE id=$1", [b.table_id])).rows[0];
      if (!table) throw new HttpError(400, "Không thấy bàn");
      if ((await busyTables(c, start, cfg.duration_minutes)).has(table.id)) throw new HttpError(409, `Bàn ${table.code} đã có khách đặt khung giờ này`);
    } else table = await pickTable(c, start, cfg.duration_minutes, party, b.area, 0);
    if (!table && !b.waitlist) throw new HttpError(409, "Khung giờ này đã kín bàn — chọn giờ khác hoặc vào danh sách chờ");
    const deposit = party >= cfg.deposit_min_party ? party * cfg.deposit_per_guest : 0;
    const status = !table ? "waitlist" : deposit ? "pending" : "confirmed";
    const code = await nextCode(c, "reservations", "DB");
    return (await c.query(
      `INSERT INTO reservations(code, customer_id, guest_name, guest_phone, guest_email, party_size, reserved_at, duration_minutes,
         table_id, area_pref, occasion, special_requests, status, deposit_amount, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [code, me?.id ?? (isStaff && b.customer_id ? Number(b.customer_id) : null), name, phone, (b.guest_email || me?.email || null),
       party, start, cfg.duration_minutes, table?.id ?? null, b.area || null, (b.occasion || "").slice(0, 60),
       (b.special_requests || "").slice(0, 500), status, deposit, isStaff ? b.source || "phone" : "app"])).rows[0].id;
  });
  const rs = await getRsv(id);
  emitKitchen("reservation:new", rs);
  const mail = await mailReservation(rs, rs.status === "waitlist" ? "waitlist" : rs.status === "pending" ? "deposit" : "confirm");
  res.status(201).json({ ...rs, mail });
}));

r.get("/mine", requireAuth(), h(async (req, res) => {
  res.json(await all(`${SELECT} WHERE r.customer_id=$1 ORDER BY r.reserved_at DESC LIMIT 50`, [req.user.id]));
}));

// Sổ đặt bàn: ?date=YYYY-MM-DD&status=&q=
r.get("/", requireAuth(...STAFF), h(async (req, res) => {
  const date = req.query.date || dateOf(new Date());
  res.json(await all(
    `${SELECT} WHERE (r.reserved_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = $1
       AND ($2::text IS NULL OR r.status=$2)
       AND ($3::text IS NULL OR unaccent_vi(r.guest_name||' '||r.guest_phone||' '||r.code) ILIKE '%'||unaccent_vi($3)||'%')
     ORDER BY r.reserved_at, r.id`,
    [date, req.query.status || null, req.query.q?.trim() || null]));
}));

async function loadForChange(req, c) {
  const rs = (await c.query("SELECT * FROM reservations WHERE id=$1 FOR UPDATE", [req.params.id])).rows[0];
  if (!rs) throw new HttpError(404, "Không thấy đặt bàn");
  const isStaff = STAFF.includes(req.user.role);
  if (!isStaff && rs.customer_id !== req.user.id) throw new HttpError(403, "Không phải đặt bàn của bạn");
  return { rs, isStaff };
}

r.get("/:id", requireAuth(), h(async (req, res) => {
  const rs = await getRsv(req.params.id);
  if (!rs) throw new HttpError(404, "Không thấy đặt bàn");
  if (!STAFF.includes(req.user.role) && rs.customer_id !== req.user.id) throw new HttpError(403, "Không phải đặt bàn của bạn");
  res.json(rs);
}));

// VietQR chuyển tiền cọc (chủ đặt bàn / nhân viên / khách vãng lai đặt online kèm ?phone= khớp số đã đặt)
r.get("/:id/vietqr", optionalAuth, h(async (req, res) => {
  const rs = await getRsv(req.params.id);
  if (!rs) throw new HttpError(404, "Không thấy đặt bàn");
  const digits = (s) => String(s || "").replace(/\D/g, "");
  const owner = req.user && (STAFF.includes(req.user.role) || rs.customer_id === req.user.id);
  const guestOk = !owner && digits(req.query.phone).length >= 8 && digits(req.query.phone) === digits(rs.guest_phone);
  if (!owner && !guestOk) throw new HttpError(req.user ? 403 : 401, "Không phải đặt bàn của bạn");
  if (!(rs.deposit_amount > 0) || rs.deposit_paid) throw new HttpError(409, "Đặt bàn này không còn tiền cọc phải trả");
  if (["cancelled", "no_show", "completed"].includes(rs.status)) throw new HttpError(409, "Đặt bàn đã đóng");
  res.json({ reservation_id: rs.id, ...(await vietqr(await getSetting("payment"), rs.deposit_amount, `COC ${rs.code}`)) });
}));

// Đổi giờ/số khách/bàn/ghi chú. Khách chỉ đổi được trước giờ hẹn 2 tiếng.
r.patch("/:id", requireAuth(), h(async (req, res) => {
  const b = req.body;
  const cfg = await getSetting("reservation");
  await tx(async (c) => {
    const { rs, isStaff } = await loadForChange(req, c);
    if (!["pending", "confirmed", "waitlist"].includes(rs.status)) throw new HttpError(409, "Đặt bàn đã đóng");
    if (!isStaff && new Date(rs.reserved_at).getTime() - Date.now() < 2 * 3600e3) throw new HttpError(409, "Chỉ đổi được trước giờ hẹn 2 tiếng — vui lòng gọi nhà hàng");
    const date = b.date || dateOf(rs.reserved_at), time = b.time || hmOf(rs.reserved_at);
    const start = validateSlot(cfg, date, time);
    const party = Number(b.party_size || rs.party_size);
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`rsv:${date}`]);
    let tableId = rs.table_id;
    const busy = await busyTables(c, start, rs.duration_minutes, rs.id);
    if (isStaff && b.table_id) {
      if (busy.has(Number(b.table_id))) throw new HttpError(409, "Bàn đó đã có khách đặt khung giờ này");
      tableId = Number(b.table_id);
    } else {
      const cur = tableId ? (await c.query("SELECT seats FROM dining_tables WHERE id=$1", [tableId])).rows[0] : null;
      if (!cur || busy.has(tableId) || cur.seats < party) {
        const t = await pickTable(c, start, rs.duration_minutes, party, b.area ?? rs.area_pref, rs.id);
        if (!t) throw new HttpError(409, "Khung giờ mới đã kín bàn");
        tableId = t.id;
      }
    }
    const deposit = party >= cfg.deposit_min_party ? party * cfg.deposit_per_guest : 0;
    const status = rs.status === "waitlist" ? (deposit && !rs.deposit_paid ? "pending" : "confirmed")
      : deposit > rs.deposit_amount && !isStaff && !rs.deposit_paid ? "pending" : rs.status;
    await c.query(
      `UPDATE reservations SET reserved_at=$2, party_size=$3, table_id=$4, occasion=COALESCE($5,occasion),
         special_requests=COALESCE($6,special_requests), deposit_amount=GREATEST(deposit_amount,$7), status=$8, updated_at=now() WHERE id=$1`,
      [rs.id, start, party, tableId, b.occasion ?? null, b.special_requests ?? null, deposit, status]);
  });
  const rs = await getRsv(req.params.id);
  emitKitchen("reservation:updated", rs);
  res.json(rs);
}));

// Ghi nhận đã nhận cọc (chuyển khoản/thẻ) → xác nhận
r.post("/:id/deposit", requireAuth(...STAFF), h(async (req, res) => {
  const rs = await one(
    "UPDATE reservations SET deposit_paid=true, status=CASE WHEN status='pending' THEN 'confirmed' ELSE status END, updated_at=now() WHERE id=$1 AND deposit_amount>0 RETURNING id",
    [req.params.id]);
  if (!rs) throw new HttpError(409, "Đặt bàn này không cần cọc");
  const full = await getRsv(rs.id);
  await mailReservation(full, "confirm");
  emitKitchen("reservation:updated", full);
  res.json(full);
}));

r.post("/:id/cancel", requireAuth(), h(async (req, res) => {
  await tx(async (c) => {
    const { rs } = await loadForChange(req, c);
    if (!["pending", "confirmed", "waitlist"].includes(rs.status)) throw new HttpError(409, "Không huỷ được ở trạng thái này");
    await c.query("UPDATE reservations SET status='cancelled', special_requests=special_requests || $2, updated_at=now() WHERE id=$1",
      [rs.id, req.body.reason ? `\n[Huỷ] ${String(req.body.reason).slice(0, 200)}` : ""]);
  });
  const rs = await getRsv(req.params.id);
  await mailReservation(rs, "cancel");
  emitKitchen("reservation:updated", rs);
  res.json(rs);
}));

// Nhận bàn: khách đến — bàn phải đang trống (không có đơn mở)
r.post("/:id/seat", requireAuth(...STAFF), h(async (req, res) => {
  await tx(async (c) => {
    const rs = (await c.query("SELECT * FROM reservations WHERE id=$1 FOR UPDATE", [req.params.id])).rows[0];
    if (!rs) throw new HttpError(404, "Không thấy đặt bàn");
    if (!["pending", "confirmed", "waitlist"].includes(rs.status)) throw new HttpError(409, "Đặt bàn đã đóng");
    const tableId = Number(req.body.table_id) || rs.table_id;
    if (!tableId) throw new HttpError(400, "Chọn bàn để xếp khách");
    const busy = (await c.query(
      "SELECT code FROM orders WHERE table_id=$1 AND status IN ('pending','cooking','ready','served') LIMIT 1", [tableId])).rows[0];
    if (busy) throw new HttpError(409, `Bàn đang có đơn ${busy.code} chưa thanh toán`);
    await c.query("UPDATE reservations SET status='seated', table_id=$2, updated_at=now() WHERE id=$1", [rs.id, tableId]);
  });
  const rs = await getRsv(req.params.id);
  emitKitchen("reservation:updated", rs);
  res.json(rs);
}));

r.post("/:id/no-show", requireAuth(...STAFF), h(async (req, res) => {
  const rs = await one("UPDATE reservations SET status='no_show', updated_at=now() WHERE id=$1 AND status IN ('pending','confirmed') RETURNING id", [req.params.id]);
  if (!rs) throw new HttpError(409, "Chỉ đánh dấu được đặt bàn đang chờ");
  const full = await getRsv(rs.id);
  emitKitchen("reservation:updated", full);
  res.json(full);
}));

export default r;
