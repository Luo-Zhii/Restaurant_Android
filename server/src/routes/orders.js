import { Router } from "express";
import { all, tx, nextCode, pool } from "../db.js";
import { h, HttpError, requireAuth, optionalAuth, STAFF } from "../auth.js";
import { issueForOrderItem, reverseOrderItem, CAN_MAKE_SQL } from "../services/stock.js";
import { emitOrder, emitKitchen } from "../services/realtime.js";
import { invoicePdf, vndText } from "../services/invoice.js";
import { sendMail } from "../services/mail.js";
import { getSetting, COURSE_ORDER } from "../services/settings.js";
import { vietqr } from "../services/vietqr.js";

const r = Router();

export const POINT_EARN_PER = 10000; // 10.000đ = 1 điểm
export const POINT_VALUE = 1000;     // 1 điểm = 1.000đ
const ACTIVE = ["pending", "cooking", "ready", "served"];

async function loadOrder(client, id) {
  const o = (await client.query(
    `SELECT o.*, t.code AS table_code, t.area AS table_area, u.full_name AS customer_name, u.email AS customer_email,
            u.allergies AS customer_allergies, u.preferences AS customer_preferences, u.vip AS customer_vip,
            w.full_name AS waiter_name, rs.code AS reservation_code, rs.occasion, rs.special_requests,
            rs.deposit_amount, rs.deposit_paid
     FROM orders o LEFT JOIN dining_tables t ON t.id=o.table_id LEFT JOIN users u ON u.id=o.customer_id
     LEFT JOIN users w ON w.id=o.waiter_id LEFT JOIN reservations rs ON rs.id=o.reservation_id
     WHERE o.id=$1`, [id])).rows[0];
  if (!o) return null;
  o.items = (await client.query(
    `SELECT oi.*, d.image_url, d.allergens FROM order_items oi LEFT JOIN dishes d ON d.id=oi.dish_id
     WHERE order_id=$1 ORDER BY array_position($2::text[], oi.course), oi.id`, [id, [...COURSE_ORDER, "drink"]])).rows;
  o.payments = (await client.query("SELECT * FROM payments WHERE order_id=$1 ORDER BY id", [id])).rows;
  o.remaining = Math.max(0, o.total - o.paid_amount);
  // Cảnh báo dị ứng: món có chất mà khách khai dị ứng
  const allergy = (o.customer_allergies || "").toLowerCase();
  o.allergy_alerts = allergy
    ? o.items.filter((i) => i.status !== "cancelled" && (i.allergens || []).some((a) => allergy.includes(a.toLowerCase())))
        .map((i) => ({ item_id: i.id, name: i.name, allergens: i.allergens.filter((a) => allergy.includes(a.toLowerCase())) }))
    : [];
  return o;
}
export const getOrder = (id) => loadOrder(pool, id);

/** Tiền đơn: (tạm tính − giảm) + phí phục vụ + VAT (VAT tính trên cả phí phục vụ) */
export function computeBill(subtotal, discount, billing) {
  const base = Math.max(0, subtotal - discount);
  const service = Math.round((base * billing.service_charge_pct) / 100);
  const vat = Math.round(((base + service) * billing.vat_pct) / 100);
  return { base, service, vat, total: base + service + vat };
}

/** Tính lại tiền + trạng thái tổng của đơn theo trạng thái từng món */
async function recalc(c, orderId) {
  const o = (await c.query("SELECT * FROM orders WHERE id=$1", [orderId])).rows[0];
  const items = (await c.query("SELECT * FROM order_items WHERE order_id=$1", [orderId])).rows;
  const live = items.filter((i) => i.status !== "cancelled");
  const subtotal = live.reduce((s, i) => s + i.unit_price * i.qty, 0);
  const promo = o.promo_code ? (await c.query("SELECT percent FROM promotions WHERE code=$1", [o.promo_code])).rows[0] : null;
  const promoOff = promo ? Math.round((subtotal * promo.percent) / 100) : 0;
  const pointsOff = Math.min(o.points_used * POINT_VALUE, Math.max(0, subtotal - promoOff));
  const bill = computeBill(subtotal, promoOff + pointsOff, await getSetting("billing", c));
  let status = o.status;
  if (["pending", "cooking", "ready"].includes(o.status)) {
    if (!live.length) status = "cancelled";
    else if (live.every((i) => i.status === "done")) status = "ready";
    else if (live.some((i) => ["cooking", "done"].includes(i.status))) status = "cooking";
    else status = "pending";
  }
  await c.query(
    "UPDATE orders SET subtotal=$2, discount=$3, service_charge=$4, vat=$5, total=$6, status=$7, updated_at=now() WHERE id=$1",
    [orderId, subtotal, promoOff + pointsOff, bill.service, bill.vat, bill.total, status],
  );
  if (status === "cancelled" && o.status !== "cancelled" && o.points_used && o.customer_id)
    await c.query("UPDATE users SET points = points + $1 WHERE id=$2", [o.points_used, o.customer_id]);
}

const courseRank = (c) => (c === "drink" ? -1 : COURSE_ORDER.indexOf(c));

/**
 * Kiểm tra + thêm món vào đơn (dùng chung cho tạo đơn và gọi thêm).
 * items: [{dish_id, qty, note, options:[option_id]}]
 * Đơn "coursed": chỉ course đầu tiên (và đồ uống) vào bếp ngay, các course sau ở trạng thái 'held'
 * chờ phục vụ bấm "Lên món" (fire) — cách làm của Toast/TouchBistro.
 */
async function addItems(c, orderId, items) {
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, "Giỏ hàng trống");
  const ids = items.map((i) => Number(i.dish_id));
  const dishes = (await c.query(
    `SELECT d.*, cm.can_make FROM dishes d LEFT JOIN (${CAN_MAKE_SQL}) cm ON cm.dish_id=d.id WHERE d.id = ANY($1)`, [ids])).rows;
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const opts = (await c.query("SELECT * FROM dish_options WHERE dish_id = ANY($1)", [ids])).rows;
  const wanted = new Map();
  for (const it of items) wanted.set(Number(it.dish_id), (wanted.get(Number(it.dish_id)) || 0) + Number(it.qty));
  for (const [id, qty] of wanted) {
    const d = byId.get(id);
    if (!d || !d.available) throw new HttpError(400, `Món #${id} không còn phục vụ`);
    if (!(qty > 0 && qty <= 50)) throw new HttpError(400, `Số lượng ${d.name} không hợp lệ`);
    if (d.can_make !== null && d.can_make < qty)
      throw new HttpError(409, `${d.name} chỉ còn đủ nguyên liệu cho ${Math.max(0, d.can_make)} suất`);
  }
  const o = (await c.query("SELECT coursed FROM orders WHERE id=$1", [orderId])).rows[0];
  const existing = (await c.query("SELECT course, status FROM order_items WHERE order_id=$1 AND status<>'cancelled'", [orderId])).rows;
  // course đang "mở" = course nhỏ nhất đã/đang vào bếp, nếu chưa có thì course nhỏ nhất trong lần gọi này
  const fired = existing.filter((i) => i.status !== "held" && i.course !== "drink").map((i) => courseRank(i.course));
  const batch = items.map((it) => courseRank(byId.get(Number(it.dish_id)).course)).filter((x) => x >= 0);
  const openRank = fired.length ? Math.max(...fired) : Math.min(...(batch.length ? batch : [0]));

  for (const it of items) {
    const d = byId.get(Number(it.dish_id));
    const chosen = (it.options || []).map(Number);
    const mine = opts.filter((x) => x.dish_id === d.id);
    const picked = mine.filter((x) => chosen.includes(x.id));
    if (picked.length !== chosen.length) throw new HttpError(400, `Tuỳ chọn không thuộc món ${d.name}`);
    for (const g of [...new Set(mine.filter((x) => x.required).map((x) => x.group_name))]) {
      const n = picked.filter((x) => x.group_name === g).length;
      if (n !== 1) throw new HttpError(400, `${d.name}: chọn đúng 1 "${g}"`);
    }
    const unit = d.price + picked.reduce((s, x) => s + x.price_delta, 0);
    const held = o.coursed && d.course !== "drink" && courseRank(d.course) > openRank;
    await c.query(
      `INSERT INTO order_items(order_id, dish_id, name, unit_price, qty, note, course, station, options, status, fired_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [orderId, d.id, d.name, unit, Number(it.qty), (it.note || "").slice(0, 200), d.course, d.station,
       JSON.stringify(picked.map((x) => ({ id: x.id, group: x.group_name, name: x.name, price_delta: x.price_delta }))),
       held ? "held" : "pending", held ? null : new Date()],
    );
  }
}

/**
 * Tạo đơn. Khách có thể chưa đăng nhập (gọi tại bàn qua QR).
 * body: { table_token | table_id, items:[{dish_id, qty, note, options}], note, promo_code, points_use,
 *         guests, coursed, customer_id (nhân viên gọi hộ khách quen) }
 */
r.post("/", optionalAuth, h(async (req, res) => {
  const b = req.body;
  const id = await tx(async (c) => {
    let tableId = b.table_id ? Number(b.table_id) : null;
    if (b.table_token) {
      const t = (await c.query("SELECT id FROM dining_tables WHERE qr_token=$1", [b.table_token])).rows[0];
      if (!t) throw new HttpError(400, "Mã bàn không hợp lệ");
      tableId = t.id;
    }
    let promo = null;
    if (b.promo_code) {
      promo = (await c.query("SELECT code FROM promotions WHERE upper(code)=upper($1) AND active", [b.promo_code])).rows[0];
      if (!promo) throw new HttpError(400, "Mã giảm giá không hợp lệ");
    }
    const isStaff = STAFF.includes(req.user?.role);
    const customerId = req.user?.role === "customer" ? req.user.id : isStaff && b.customer_id ? Number(b.customer_id) : null;
    // Bàn đang có khách đặt trước đã nhận bàn hôm nay → gắn đơn với đặt bàn (để trừ cọc, hiện dịp đặc biệt)
    const rsv = tableId ? (await c.query(
      `SELECT id, customer_id, party_size FROM reservations WHERE table_id=$1 AND status='seated'
       AND reserved_at::date = CURRENT_DATE ORDER BY reserved_at DESC LIMIT 1`, [tableId])).rows[0] : null;
    let pointsUse = 0;
    if (customerId && Number(b.points_use) > 0) {
      const u = (await c.query("SELECT points FROM users WHERE id=$1 FOR UPDATE", [customerId])).rows[0];
      pointsUse = Math.min(Math.floor(Number(b.points_use)), u.points);
      await c.query("UPDATE users SET points = points - $1 WHERE id=$2", [pointsUse, customerId]);
    }
    const code = await nextCode(c, "orders", "DH");
    const o = (await c.query(
      `INSERT INTO orders(code, table_id, customer_id, note, promo_code, points_used, guests, coursed, waiter_id, reservation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [code, tableId, customerId ?? rsv?.customer_id ?? null, (b.note || "").slice(0, 300), promo?.code ?? null, pointsUse,
       Math.max(1, Number(b.guests) || rsv?.party_size || 1), !!b.coursed && !!tableId, isStaff ? req.user.id : null, rsv?.id ?? null],
    )).rows[0];
    await addItems(c, o.id, b.items);
    await recalc(c, o.id);
    return o.id;
  });
  const order = await getOrder(id);
  emitOrder("order:new", order);
  res.status(201).json(order);
}));

// Gọi thêm món vào đơn đang mở
r.post("/:id/items", optionalAuth, h(async (req, res) => {
  await tx(async (c) => {
    const o = (await c.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [req.params.id])).rows[0];
    if (!o) throw new HttpError(404, "Không thấy đơn");
    if (!["pending", "cooking", "ready", "served"].includes(o.status)) throw new HttpError(409, "Đơn đã đóng");
    if (o.customer_id && o.customer_id !== req.user?.id && !STAFF.includes(req.user?.role))
      throw new HttpError(403, "Không phải đơn của bạn");
    await addItems(c, o.id, req.body.items);
    if (o.status === "ready" || o.status === "served") await c.query("UPDATE orders SET status='cooking' WHERE id=$1", [o.id]);
    await recalc(c, o.id);
  });
  const order = await getOrder(req.params.id);
  emitOrder("order:new", order);
  res.json(order);
}));

r.get("/mine", requireAuth(), h(async (req, res) => {
  const ids = await all("SELECT id FROM orders WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 50", [req.user.id]);
  res.json(await Promise.all(ids.map((x) => getOrder(x.id))));
}));

// Màn bếp/thu ngân: ?scope=active|today|all&status=&q=
r.get("/", requireAuth(...STAFF), h(async (req, res) => {
  const { scope = "active", status, q: kw, station } = req.query;
  const ids = await all(
    `SELECT o.id FROM orders o LEFT JOIN dining_tables t ON t.id=o.table_id
     WHERE ($1 <> 'active' OR o.status = ANY($2))
       AND ($1 <> 'today' OR o.created_at::date = CURRENT_DATE)
       AND ($3::text IS NULL OR o.status = $3)
       AND ($4::text IS NULL OR o.code ILIKE '%'||$4||'%' OR t.code ILIKE '%'||$4||'%')
     ORDER BY o.created_at ${scope === "active" ? "ASC" : "DESC"} LIMIT 200`,
    [scope, ACTIVE, status || null, kw?.trim() || null],
  );
  let orders = await Promise.all(ids.map((x) => getOrder(x.id)));
  // Màn bếp theo trạm (nóng/lạnh/bar/bánh): chỉ giữ món của trạm đó
  if (station) orders = orders.map((o) => ({ ...o, items: o.items.filter((i) => i.station === station) })).filter((o) => o.items.length);
  res.json(orders);
}));

// VietQR chuyển khoản số còn phải trả (chủ đơn / nhân viên; đơn khách vãng lai: ai có mã đơn)
r.get("/:id/vietqr", optionalAuth, h(async (req, res) => {
  const o = await getOrder(req.params.id);
  if (!o) throw new HttpError(404, "Không thấy đơn");
  if (o.customer_id && o.customer_id !== req.user?.id && !STAFF.includes(req.user?.role))
    throw new HttpError(403, "Không phải đơn của bạn");
  if (["paid", "cancelled"].includes(o.status) || o.remaining <= 0) throw new HttpError(409, "Đơn không còn số tiền phải trả");
  res.json({ order_id: o.id, ...(await vietqr(await getSetting("payment"), o.remaining, o.code)) });
}));

r.get("/:id", optionalAuth, h(async (req, res) => {
  const o = await getOrder(req.params.id);
  if (!o) throw new HttpError(404, "Không thấy đơn");
  // Đơn có chủ: chỉ chủ hoặc nhân viên xem; đơn khách vãng lai: ai có mã đơn đều xem được
  if (o.customer_id && o.customer_id !== req.user?.id && !STAFF.includes(req.user?.role))
    throw new HttpError(403, "Không phải đơn của bạn");
  res.json(o);
}));

// Bếp đổi trạng thái từng món: pending → cooking → done; cancelled (hoàn kho nếu đã xuất)
r.patch("/items/:itemId", requireAuth(...STAFF), h(async (req, res) => {
  const next = req.body.status;
  if (!["pending", "cooking", "done", "cancelled"].includes(next)) throw new HttpError(400, "Trạng thái món không hợp lệ");
  let warn = [];
  const orderId = await tx(async (c) => {
    const it = (await c.query("SELECT * FROM order_items WHERE id=$1 FOR UPDATE", [req.params.itemId])).rows[0];
    if (!it) throw new HttpError(404, "Không thấy món trong đơn");
    const o = (await c.query("SELECT status FROM orders WHERE id=$1 FOR UPDATE", [it.order_id])).rows[0];
    if (["paid", "cancelled"].includes(o.status)) throw new HttpError(409, "Đơn đã đóng");
    if (it.status === next) return it.order_id;
    if (it.status === "held" && next !== "cancelled") throw new HttpError(409, "Món đang giữ — phục vụ cần bấm Lên món trước");
    if (next === "done" && it.status !== "done") warn = await issueForOrderItem(c, it, req.user.id);
    if (it.status === "done" && next !== "done") await reverseOrderItem(c, it.id, req.user.id);
    await c.query("UPDATE order_items SET status=$2 WHERE id=$1", [it.id, next]);
    await recalc(c, it.order_id);
    return it.order_id;
  });
  const order = await getOrder(orderId);
  emitOrder("order:updated", order);
  if (warn.length) emitKitchen("stock:negative", { materials: warn, order: order.code });
  res.json({ order, negative_stock: warn });
}));

// Đổi trạng thái cả đơn. Bếp: cooking (bắt đầu tất cả) / ready (xong tất cả) / served; khách: cancelled khi còn pending
r.patch("/:id/status", requireAuth(), h(async (req, res) => {
  const next = req.body.status;
  const isStaff = STAFF.includes(req.user.role);
  await tx(async (c) => {
    const o = (await c.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [req.params.id])).rows[0];
    if (!o) throw new HttpError(404, "Không thấy đơn");
    if (["paid", "cancelled"].includes(o.status)) throw new HttpError(409, "Đơn đã đóng");
    if (!isStaff) {
      if (o.customer_id !== req.user.id || next !== "cancelled" || o.status !== "pending")
        throw new HttpError(403, "Chỉ huỷ được đơn của bạn khi bếp chưa nhận");
    }
    const items = (await c.query("SELECT * FROM order_items WHERE order_id=$1 AND status<>'cancelled' FOR UPDATE", [o.id])).rows;
    if (next === "cooking") {
      await c.query("UPDATE order_items SET status='cooking' WHERE order_id=$1 AND status='pending'", [o.id]);
    } else if (next === "ready") {
      for (const it of items.filter((i) => !["done", "held"].includes(i.status))) {
        await issueForOrderItem(c, it, req.user.id);
        await c.query("UPDATE order_items SET status='done' WHERE id=$1", [it.id]);
      }
    } else if (next === "served") {
      if (items.some((i) => i.status !== "done")) throw new HttpError(409, "Còn món chưa xong");
      await c.query("UPDATE orders SET status='served', updated_at=now() WHERE id=$1", [o.id]);
      return;
    } else if (next === "cancelled") {
      for (const it of items.filter((i) => i.status === "done")) await reverseOrderItem(c, it.id, req.user.id);
      await c.query("UPDATE order_items SET status='cancelled' WHERE order_id=$1", [o.id]);
    } else throw new HttpError(400, "Trạng thái không hợp lệ");
    await recalc(c, o.id);
  });
  const order = await getOrder(req.params.id);
  emitOrder("order:updated", order);
  res.json(order);
}));

// Lên món (fire) course tiếp theo hoặc course chỉ định: held → pending
r.post("/:id/fire", requireAuth(...STAFF), h(async (req, res) => {
  let fired = null;
  await tx(async (c) => {
    const o = (await c.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [req.params.id])).rows[0];
    if (!o) throw new HttpError(404, "Không thấy đơn");
    if (["paid", "cancelled"].includes(o.status)) throw new HttpError(409, "Đơn đã đóng");
    const held = (await c.query("SELECT DISTINCT course FROM order_items WHERE order_id=$1 AND status='held'", [o.id])).rows.map((x) => x.course);
    if (!held.length) throw new HttpError(409, "Không còn course nào đang giữ");
    fired = req.body.course || held.sort((a, b) => courseRank(a) - courseRank(b))[0];
    if (!held.includes(fired)) throw new HttpError(400, "Course này không có món đang giữ");
    await c.query("UPDATE order_items SET status='pending', fired_at=now() WHERE order_id=$1 AND status='held' AND course=$2", [o.id, fired]);
    if (o.status === "ready" || o.status === "served") await c.query("UPDATE orders SET status='cooking' WHERE id=$1", [o.id]);
    await recalc(c, o.id);
  });
  const order = await getOrder(req.params.id);
  emitOrder("order:new", order);
  res.json({ order, fired });
}));

/**
 * Xem trước chia hoá đơn: { ways: n } chia đều, hoặc { item_ids:[...] } theo món
 * (phần giảm giá, phí phục vụ, VAT phân bổ theo tỉ lệ tạm tính).
 */
r.post("/:id/split-preview", requireAuth(...STAFF), h(async (req, res) => {
  const o = await getOrder(req.params.id);
  if (!o) throw new HttpError(404, "Không thấy đơn");
  const remaining = o.remaining;
  if (req.body.item_ids?.length) {
    const ids = req.body.item_ids.map(Number);
    const part = o.items.filter((i) => ids.includes(i.id) && i.status !== "cancelled").reduce((s, i) => s + i.unit_price * i.qty, 0);
    const amount = o.subtotal ? Math.min(remaining, Math.round((o.total * part) / o.subtotal)) : 0;
    return res.json({ mode: "items", amount, remaining });
  }
  const ways = Math.max(1, Math.min(30, Number(req.body.ways) || 2));
  const each = Math.floor(remaining / ways);
  const parts = Array.from({ length: ways }, (_, i) => (i === ways - 1 ? remaining - each * (ways - 1) : each));
  res.json({ mode: "equal", ways, parts, remaining });
}));

/**
 * Thanh toán (có thể nhiều lần — chia hoá đơn):
 *   { payments:[{amount, method, tip}], email }  hoặc kiểu cũ { payment_method, tip } = trả hết phần còn lại.
 * Đặt bàn đã cọc → tự trừ cọc ở lần thanh toán đầu. Đủ tiền → đóng đơn, cộng điểm, gửi hoá đơn PDF.
 */
r.post("/:id/pay", requireAuth(...STAFF), h(async (req, res) => {
  let closed = false;
  await tx(async (c) => {
    const o = (await c.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [req.params.id])).rows[0];
    if (!o) throw new HttpError(404, "Không thấy đơn");
    if (["paid", "cancelled"].includes(o.status)) throw new HttpError(409, "Đơn đã đóng");
    const pending = (await c.query("SELECT 1 FROM order_items WHERE order_id=$1 AND status NOT IN ('done','cancelled') LIMIT 1", [o.id])).rows[0];
    if (pending) throw new HttpError(409, "Còn món chưa lên hoặc bếp chưa làm xong");
    let paid = o.paid_amount;
    const add = async (amount, method, tip = 0, note = "") => {
      await c.query("INSERT INTO payments(order_id, amount, tip, method, note, created_by) VALUES ($1,$2,$3,$4,$5,$6)",
        [o.id, amount, tip, method, note, req.user.id]);
      paid += amount;
    };
    if (o.reservation_id && !(await c.query("SELECT 1 FROM payments WHERE order_id=$1 AND method='deposit'", [o.id])).rows[0]) {
      const rs = (await c.query("SELECT code, deposit_amount, deposit_paid FROM reservations WHERE id=$1", [o.reservation_id])).rows[0];
      if (rs?.deposit_paid && rs.deposit_amount > 0) await add(Math.min(rs.deposit_amount, o.total - paid), "deposit", 0, `Cọc ${rs.code}`);
    }
    const METHODS = ["cash", "card", "transfer", "voucher"];
    const list = Array.isArray(req.body.payments) && req.body.payments.length
      ? req.body.payments
      : [{ amount: o.total - paid, method: req.body.payment_method, tip: req.body.tip }];
    let tips = 0;
    for (const p of list) {
      const amount = Math.round(Number(p.amount));
      const tip = Math.max(0, Math.round(Number(p.tip) || 0));
      if (!(amount > 0)) { if (o.total - paid <= 0) continue; throw new HttpError(400, "Số tiền thanh toán phải > 0"); }
      if (paid + amount > o.total) throw new HttpError(400, `Vượt số còn phải trả (${o.total - paid}đ)`);
      await add(amount, METHODS.includes(p.method) ? p.method : "cash", tip, (p.note || "").slice(0, 100));
      tips += tip;
    }
    closed = paid >= o.total;
    const earned = closed && o.customer_id ? Math.floor(o.total / POINT_EARN_PER) : 0;
    const method = (await c.query("SELECT method FROM payments WHERE order_id=$1 AND method<>'deposit' ORDER BY id DESC LIMIT 1", [o.id])).rows[0]?.method;
    await c.query(
      `UPDATE orders SET paid_amount=$2, tip=tip+$3, payment_method=COALESCE($4, payment_method),
         status=CASE WHEN $5 THEN 'paid' ELSE status END, points_earned=$6, updated_at=now() WHERE id=$1`,
      [o.id, paid, tips, method ?? null, closed, earned]);
    if (earned) await c.query("UPDATE users SET points = points + $1 WHERE id=$2", [earned, o.customer_id]);
    if (closed && o.reservation_id) await c.query("UPDATE reservations SET status='completed', updated_at=now() WHERE id=$1", [o.reservation_id]);
    if (closed && o.table_id) await c.query("UPDATE service_requests SET status='done', handled_at=now() WHERE table_id=$1 AND status='open'", [o.table_id]);
  });
  const order = await getOrder(req.params.id);
  emitOrder("order:updated", order);
  const to = req.body.email || order.customer_email;
  const mail = closed && to ? await mailInvoice(order, to) : null;
  res.json({ order, mail, closed });
}));

async function mailInvoice(order, to) {
  const pdf = await invoicePdf(order, order.items);
  return sendMail({
    to,
    subject: `Hoá đơn ${order.code} — Bếp Ấm`,
    kind: "invoice",
    html: `<p>Cảm ơn quý khách đã dùng bữa tại <b>Bếp Ấm</b>.</p>
           <p>Đơn <b>${order.code}</b> — tổng <b>${vndText(order.total)}</b>${order.points_earned ? `, cộng ${order.points_earned} điểm` : ""}.</p>
           <p>Hoá đơn chi tiết ở file đính kèm.</p>`,
    attachments: [{ filename: `${order.code}.pdf`, content: pdf, contentType: "application/pdf" }],
  });
}

r.post("/:id/email-invoice", requireAuth(), h(async (req, res) => {
  const o = await getOrder(req.params.id);
  if (!o) throw new HttpError(404, "Không thấy đơn");
  if (o.customer_id !== req.user.id && !STAFF.includes(req.user.role)) throw new HttpError(403, "Không phải đơn của bạn");
  const to = req.body.email || o.customer_email;
  if (!to) throw new HttpError(400, "Thiếu email nhận");
  res.json(await mailInvoice(o, to));
}));

r.get("/:id/invoice.pdf", requireAuth(), h(async (req, res) => {
  const o = await getOrder(req.params.id);
  if (!o) throw new HttpError(404, "Không thấy đơn");
  if (o.customer_id !== req.user.id && !STAFF.includes(req.user.role)) throw new HttpError(403, "Không phải đơn của bạn");
  res.type("application/pdf").send(await invoicePdf(o, o.items));
}));

export default r;
