// Kiểm thử tích hợp API trên DB thật. `npm test` tự seed lại trước khi chạy.
// Mã TC-xxx khớp với docs/TEST-CASES.md.
import "dotenv/config";
import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { app } from "../src/index.js";
import { migrate } from "../src/migrate.js";
import { pool } from "../src/db.js";

// Test luôn dùng luật dự phòng của trợ lý AI (không gọi Claude API thật, không tốn tiền)
delete process.env.ANTHROPIC_API_KEY;

let base, server;
const T = {};

async function api(method, path, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";
  const r = await fetch(base + path, { method, headers, body: form ?? (body ? JSON.stringify(body) : undefined) });
  const text = await r.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}
const dish = async (q) => (await api("GET", `/api/dishes?q=${encodeURIComponent(q)}`)).data[0];
const stockOf = async (code) =>
  (await api("GET", `/api/inventory/materials?q=${code}`, { token: T.mgr })).data.find((m) => m.code === code).stock;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64");
const faceForm = (qr, score = "0.93") => {
  const f = new FormData();
  f.append("qr_token", qr);
  f.append("face_score", score);
  f.append("photo", new Blob([JPEG], { type: "image/jpeg" }), "face.jpg");
  return f;
};
const vnDate = (offsetDays = 0) => new Date(Date.now() + offsetDays * 864e5).toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });

/** Tạo đơn tại bàn (nhân viên gọi hộ) */
async function staffOrder(tableCode, items, extra = {}) {
  const t = (await api("GET", "/api/admin/tables", { token: T.mgr })).data.find((x) => x.code === tableCode);
  const r = await api("POST", "/api/orders", { token: T.waiter, body: { table_id: t.id, items, ...extra } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data;
}
async function closeTableOrders(tableCode) {
  const t = (await api("GET", "/api/admin/tables", { token: T.mgr })).data.find((x) => x.code === tableCode);
  await pool.query("UPDATE orders SET status='cancelled' WHERE table_id=$1 AND status IN ('pending','cooking','ready','served')", [t.id]);
}

before(async () => {
  await migrate();
  server = http.createServer(app).listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [k, email] of [["admin", "admin@bepam.vn"], ["mgr", "quanly@bepam.vn"], ["cus", "khach@bepam.vn"],
    ["kit", "bep@bepam.vn"], ["waiter", "phucvu@bepam.vn"], ["lan", "lan@example.com"]]) {
    const r = await api("POST", "/api/auth/login", { body: { email, password: "123456" } });
    assert.equal(r.status, 200, `đăng nhập ${email}`);
    T[k] = r.data.token;
  }
});
after(async () => { server.close(); await pool.end(); });

describe("Xác thực & hồ sơ", () => {
  test("TC-AUTH-01 đăng ký khách mới", async () => {
    const email = `moi${Date.now()}@example.com`;
    const r = await api("POST", "/api/auth/register", { body: { full_name: "Khách Mới", email, password: "abcdef" } });
    assert.equal(r.status, 201);
    assert.equal(r.data.user.role, "customer");
  });
  test("TC-AUTH-02 đăng ký trùng email bị từ chối", async () => {
    const r = await api("POST", "/api/auth/register", { body: { full_name: "X", email: "khach@bepam.vn", password: "abcdef" } });
    assert.equal(r.status, 409);
  });
  test("TC-AUTH-03 sai mật khẩu", async () => {
    assert.equal((await api("POST", "/api/auth/login", { body: { email: "khach@bepam.vn", password: "sai" } })).status, 401);
  });
  test("TC-AUTH-04 nhân viên đăng nhập bằng mặt + QR", async () => {
    const r = await api("POST", "/api/auth/qr-login", { form: faceForm("NV-BEP-DEMO") });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.role, "kitchen");
  });
  test("TC-AUTH-05 QR không thuộc nhân viên", async () => {
    assert.equal((await api("POST", "/api/auth/qr-login", { form: faceForm("KHONG-CO") })).status, 404);
  });
  test("TC-AUTH-06 khuôn mặt không rõ (điểm < 0.5)", async () => {
    assert.equal((await api("POST", "/api/auth/qr-login", { form: faceForm("NV-BEP-DEMO", "0.2") })).status, 400);
  });
  test("TC-AUTH-07 khách cập nhật dị ứng, ngày sinh", async () => {
    const r = await api("PUT", "/api/auth/me", { token: T.lan, body: { allergies: "sữa", birthday: "1995-03-08" } });
    assert.equal(r.data.allergies, "sữa");
    assert.equal(r.data.birthday, "1995-03-08");
    await api("PUT", "/api/auth/me", { token: T.lan, body: { allergies: "" } });
  });
  test("TC-AUTH-08 chưa đăng nhập không vào được API quản lý", async () => {
    assert.equal((await api("GET", "/api/admin/stats")).status, 401);
    assert.equal((await api("GET", "/api/admin/stats", { token: T.cus })).status, 403);
  });
});

describe("Thực đơn", () => {
  test("TC-MENU-01 tìm kiếm không dấu", async () => {
    assert.equal((await dish("bo wagyu nuong")).name, "Bò Wagyu A5 nướng lá lốt");
  });
  test("TC-MENU-02 lọc bỏ món chứa chất gây dị ứng", async () => {
    const r = (await api("GET", "/api/dishes?exclude_allergens=hải sản")).data;
    assert.ok(r.length > 0 && r.every((d) => !d.allergens.includes("hải sản")));
  });
  test("TC-MENU-03 lọc món signature + theo course", async () => {
    const sig = (await api("GET", "/api/dishes?signature=1")).data;
    assert.ok(sig.length >= 3 && sig.every((d) => d.is_signature));
    const des = (await api("GET", "/api/dishes?course=dessert")).data;
    assert.ok(des.every((d) => d.course === "dessert"));
  });
  test("TC-MENU-04 chi tiết món có tuỳ chọn + rượu gợi ý", async () => {
    const d = await dish("wagyu nuong");
    const r = (await api("GET", `/api/dishes/${d.id}`)).data;
    assert.ok(r.options.some((o) => o.group_name === "Độ chín" && o.required));
    assert.equal(r.pairing.name, "Vang đỏ Bordeaux (ly)");
  });
  test("TC-MENU-05 gợi ý gọi kèm từ lịch sử đơn", async () => {
    const d = await dish("wagyu nuong");
    const r = (await api("GET", `/api/dishes/${d.id}/recommend`)).data;
    assert.ok(r.length > 0 && r[0].confidence > 0);
  });
  test("TC-MENU-06 quản lý thêm món + định mức + tuỳ chọn, rồi ẩn", async () => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ name: "Món thử nghiệm", price: "500000", course: "main", station: "hot", allergens: "trứng,sữa", category_id: "3" })) f.append(k, v);
    const c = await api("POST", "/api/dishes", { token: T.mgr, form: f });
    assert.equal(c.status, 201);
    assert.deepEqual(c.data.allergens, ["trứng", "sữa"]);
    const mats = (await api("GET", "/api/inventory/materials?q=TRUNG", { token: T.mgr })).data;
    await api("PUT", `/api/dishes/${c.data.id}/recipe`, { token: T.mgr, body: { lines: [{ material_id: mats[0].id, qty: 2 }] } });
    const o = await api("PUT", `/api/dishes/${c.data.id}/options`, { token: T.mgr, body: { options: [{ group_name: "Size", name: "Lớn", price_delta: 100000, required: true }] } });
    assert.equal(o.data.length, 1);
    const detail = (await api("GET", `/api/dishes/${c.data.id}`)).data;
    assert.ok(detail.can_make > 0);
    assert.equal((await api("DELETE", `/api/dishes/${c.data.id}`, { token: T.mgr })).status, 200);
  });
  test("TC-MENU-07 khách không được thêm món", async () => {
    assert.equal((await api("POST", "/api/dishes", { token: T.cus, body: { name: "x", price: 1 } })).status, 403);
  });
});

describe("Gọi món, course, bếp", () => {
  test("TC-ORD-01 thiếu tuỳ chọn bắt buộc (độ chín) bị từ chối", async () => {
    const d = await dish("wagyu nuong");
    const r = await api("POST", "/api/orders", { body: { table_token: "BAN-DEMO-4", items: [{ dish_id: d.id, qty: 1 }] } });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /Độ chín/);
  });
  test("TC-ORD-02 giá theo tuỳ chọn + phí phục vụ 5% + VAT 8%", async () => {
    await closeTableOrders("S04");
    const d = await dish("wagyu nuong");
    const opts = (await api("GET", `/api/dishes/${d.id}`)).data.options;
    const mr = opts.find((o) => o.name === "Medium rare"), truffle = opts.find((o) => o.name === "Truffle đen bào");
    const o = (await api("POST", "/api/orders", { body: { table_token: "BAN-DEMO-4", items: [{ dish_id: d.id, qty: 1, options: [mr.id, truffle.id] }] } })).data;
    assert.equal(o.items[0].unit_price, 1650000 + 150000);
    assert.equal(o.subtotal, 1800000);
    assert.equal(o.service_charge, 90000);
    assert.equal(o.vat, Math.round((1800000 + 90000) * 0.08));
    assert.equal(o.total, 1800000 + 90000 + 151200);
    await closeTableOrders("S04");
  });
  test("TC-ORD-03 mã giảm giá + dùng điểm (trừ trước phí/VAT)", async () => {
    const d = await dish("flan ca phe");
    const me = (await api("GET", "/api/auth/me", { token: T.cus })).data;
    const o = (await api("POST", "/api/orders", { token: T.cus, body: { items: [{ dish_id: d.id, qty: 2 }], promo_code: "chaoban", points_use: 10 } })).data;
    assert.equal(o.subtotal, 320000);
    assert.equal(o.discount, 32000 + 10000);
    const base = 320000 - 42000, svc = Math.round(base * 0.05);
    assert.equal(o.total, base + svc + Math.round((base + svc) * 0.08));
    assert.equal((await api("GET", "/api/auth/me", { token: T.cus })).data.points, me.points - 10);
    await api("PATCH", `/api/orders/${o.id}/status`, { token: T.cus, body: { status: "cancelled" } });
    assert.equal((await api("GET", "/api/auth/me", { token: T.cus })).data.points, me.points, "huỷ đơn hoàn điểm");
  });
  test("TC-ORD-04 đơn theo course: món chính bị giữ, khai vị vào bếp", async () => {
    await closeTableOrders("S05");
    const [st, mn, wine] = [await dish("goi cuon tom hum"), await dish("ca tuyet hap"), await dish("vang trang")];
    const o = await staffOrder("S05", [{ dish_id: st.id, qty: 2 }, { dish_id: mn.id, qty: 2 }, { dish_id: wine.id, qty: 2 }], { coursed: true, guests: 2 });
    const by = (n) => o.items.find((i) => i.name === n);
    assert.equal(by(st.name).status, "pending");
    assert.equal(by(mn.name).status, "held");
    assert.equal(by(wine.name).status, "pending", "đồ uống không bị giữ");
    assert.equal(o.waiter_name, "Lê Minh Phục Vụ");
    T.coursedOrder = o;
  });
  test("TC-ORD-05 bếp không nấu được món đang giữ", async () => {
    const held = T.coursedOrder.items.find((i) => i.status === "held");
    assert.equal((await api("PATCH", `/api/orders/items/${held.id}`, { token: T.kit, body: { status: "cooking" } })).status, 409);
  });
  test("TC-ORD-06 màn bếp lọc theo trạm (bar chỉ thấy đồ uống)", async () => {
    const r = (await api("GET", "/api/orders?station=bar", { token: T.kit })).data;
    const mine = r.find((x) => x.id === T.coursedOrder.id);
    assert.ok(mine && mine.items.every((i) => i.station === "bar"));
  });
  test("TC-ORD-07 lên món (fire) course tiếp theo", async () => {
    const r = await api("POST", `/api/orders/${T.coursedOrder.id}/fire`, { token: T.waiter, body: {} });
    assert.equal(r.data.fired, "main");
    assert.ok(r.data.order.items.every((i) => i.status !== "held"));
    assert.equal((await api("POST", `/api/orders/${T.coursedOrder.id}/fire`, { token: T.waiter, body: {} })).status, 409);
  });
  test("TC-ORD-08 món xong → trừ kho theo định mức × số lượng", async () => {
    const before = await stockOf("CA-TUYET");
    const it = (await api("GET", `/api/orders/${T.coursedOrder.id}`, { token: T.kit })).data.items.find((i) => i.name.startsWith("Cá tuyết"));
    await api("PATCH", `/api/orders/items/${it.id}`, { token: T.kit, body: { status: "done" } });
    assert.ok(near(before - (await stockOf("CA-TUYET")), 0.36));
    T.doneItem = it;
  });
  test("TC-ORD-09 huỷ món đã xuất kho → hoàn kho", async () => {
    const before = await stockOf("CA-TUYET");
    await api("PATCH", `/api/orders/items/${T.doneItem.id}`, { token: T.kit, body: { status: "cancelled" } });
    assert.ok(near((await stockOf("CA-TUYET")) - before, 0.36));
  });
  test("TC-ORD-10 không cho đặt quá số suất còn đủ NVL", async () => {
    const d = await dish("wagyu nuong");
    const opt = (await api("GET", `/api/dishes/${d.id}`)).data.options.find((o) => o.name === "Rare");
    const r = await api("POST", "/api/orders", { body: { items: [{ dish_id: d.id, qty: d.can_make + 1, options: [opt.id] }] } });
    assert.equal(r.status, 409);
  });
  test("TC-ORD-11 cảnh báo dị ứng: khách dị ứng hải sản gọi món tôm hùm", async () => {
    const d = await dish("goi cuon tom hum");
    const o = (await api("POST", "/api/orders", { token: T.cus, body: { items: [{ dish_id: d.id, qty: 1 }] } })).data;
    assert.equal(o.allergy_alerts.length, 1);
    assert.deepEqual(o.allergy_alerts[0].allergens, ["hải sản"]);
    await api("PATCH", `/api/orders/${o.id}/status`, { token: T.cus, body: { status: "cancelled" } });
  });
  test("TC-ORD-12 khách không tự chuyển đơn sang 'xong'", async () => {
    const d = await dish("che hat sen");
    const o = (await api("POST", "/api/orders", { token: T.cus, body: { items: [{ dish_id: d.id, qty: 1 }] } })).data;
    assert.equal((await api("PATCH", `/api/orders/${o.id}/status`, { token: T.cus, body: { status: "ready" } })).status, 403);
    await api("PATCH", `/api/orders/${o.id}/status`, { token: T.cus, body: { status: "cancelled" } });
  });
});

describe("Thanh toán & chia hoá đơn", () => {
  let order;
  test("TC-PAY-01 chưa xong món thì chưa thanh toán được", async () => {
    await closeTableOrders("S03");
    const [a, b] = [await dish("salad hoa bi"), await dish("nuoc ep chanh day")];
    order = await staffOrder("S03", [{ dish_id: a.id, qty: 3 }, { dish_id: b.id, qty: 3 }], { guests: 3 });
    assert.equal((await api("POST", `/api/orders/${order.id}/pay`, { token: T.waiter, body: {} })).status, 409);
    await api("PATCH", `/api/orders/${order.id}/status`, { token: T.kit, body: { status: "ready" } });
  });
  test("TC-PAY-02 xem trước chia đều 3 người (tổng khớp)", async () => {
    const r = (await api("POST", `/api/orders/${order.id}/split-preview`, { token: T.waiter, body: { ways: 3 } })).data;
    assert.equal(r.parts.length, 3);
    assert.equal(r.parts.reduce((s, x) => s + x, 0), r.remaining);
  });
  test("TC-PAY-03 trả vượt số còn lại bị từ chối", async () => {
    const r = await api("POST", `/api/orders/${order.id}/pay`, { token: T.waiter, body: { payments: [{ amount: 999999999, method: "card" }] } });
    assert.equal(r.status, 400);
  });
  test("TC-PAY-04 thanh toán 3 lần + tip → đóng đơn, gửi hoá đơn", async () => {
    const parts = (await api("POST", `/api/orders/${order.id}/split-preview`, { token: T.waiter, body: { ways: 3 } })).data.parts;
    let r = await api("POST", `/api/orders/${order.id}/pay`, { token: T.waiter, body: { payments: [{ amount: parts[0], method: "card", tip: 50000 }] } });
    assert.equal(r.data.closed, false);
    assert.equal(r.data.order.remaining, parts[1] + parts[2]);
    r = await api("POST", `/api/orders/${order.id}/pay`, { token: T.waiter, body: {
      email: "khachle@example.com", payments: [{ amount: parts[1], method: "cash" }, { amount: parts[2], method: "transfer", tip: 20000 }] } });
    assert.equal(r.data.closed, true);
    assert.equal(r.data.order.status, "paid");
    assert.equal(r.data.order.tip, 70000);
    assert.equal(r.data.order.payments.length, 3);
    assert.equal(r.data.mail.ok, true);
  });
  test("TC-PAY-05 hoá đơn PDF", async () => {
    const r = await fetch(`${base}/api/orders/${order.id}/invoice.pdf`, { headers: { Authorization: `Bearer ${T.mgr}` } });
    assert.equal(r.headers.get("content-type"), "application/pdf");
    assert.equal((await r.arrayBuffer()).byteLength > 1000, true);
  });
  test("TC-PAY-06 khách thành viên được cộng điểm khi thanh toán", async () => {
    const me0 = (await api("GET", "/api/auth/me", { token: T.lan })).data;
    const d = await dish("tra shan tuyet");
    const o = (await api("POST", "/api/orders", { token: T.lan, body: { items: [{ dish_id: d.id, qty: 2 }] } })).data;
    await api("PATCH", `/api/orders/${o.id}/status`, { token: T.kit, body: { status: "ready" } });
    const r = await api("POST", `/api/orders/${o.id}/pay`, { token: T.waiter, body: { payment_method: "card" } });
    assert.equal(r.data.order.points_earned, Math.floor(r.data.order.total / 10000));
    assert.equal((await api("GET", "/api/auth/me", { token: T.lan })).data.points, me0.points + r.data.order.points_earned);
    T.lanPaidOrder = o.id;
  });
});

describe("Đặt bàn", () => {
  const date = vnDate(3);
  test("TC-RSV-01 xem khung giờ trống", async () => {
    const r = (await api("GET", `/api/reservations/availability?date=${date}&party_size=2`)).data;
    assert.ok(r.slots.length > 10 && r.slots.some((s) => s.available));
    assert.ok(r.areas.includes("Phòng VIP"));
    assert.equal(r.deposit, 0);
  });
  test("TC-RSV-02 đặt bàn tự xếp bàn vừa số khách + email .ics", async () => {
    const r = await api("POST", "/api/reservations", { token: T.lan, body: { date, time: "19:00", party_size: 2, occasion: "Kỷ niệm", area: "Sân thượng" } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.status, "confirmed");
    assert.equal(r.data.table_area, "Sân thượng");
    assert.ok(r.data.mail.ok);
    const eml = fs.readdirSync("data/outbox").filter((f) => f.includes("reservation")).sort().pop();
    assert.match(fs.readFileSync(`data/outbox/${eml}`, "utf8"), /text\/calendar/);
    T.rsvLan = r.data;
  });
  test("TC-RSV-03 hết bàn thì báo kín, cho vào danh sách chờ", async () => {
    // Đặt tiếp cho tới khi khu sân thượng kín (bàn 2 và 4 chỗ đều nhận nhóm 2 người)
    let full;
    for (let i = 0; i < 6; i++) {
      full = await api("POST", "/api/reservations", { body: { date, time: "19:00", party_size: 2, area: "Sân thượng", guest_name: `A${i}`, guest_phone: "0900000001" } });
      if (full.status !== 201) break;
    }
    assert.equal(full.status, 409);
    const wl = await api("POST", "/api/reservations", { body: { date, time: "19:00", party_size: 2, area: "Sân thượng", guest_name: "B", guest_phone: "0900000002", waitlist: true } });
    assert.equal(wl.data.status, "waitlist");
    assert.equal(wl.data.table_id, null);
  });
  test("TC-RSV-04 nhóm ≥6 khách phải cọc → xác nhận khi nhận cọc", async () => {
    const r = await api("POST", "/api/reservations", { body: { date, time: "12:00", party_size: 6, guest_name: "Công ty X", guest_phone: "0900000003", guest_email: "x@example.com" } });
    assert.equal(r.data.status, "pending");
    assert.equal(r.data.deposit_amount, 1200000);
    const d = await api("POST", `/api/reservations/${r.data.id}/deposit`, { token: T.waiter });
    assert.equal(d.data.status, "confirmed");
    assert.equal(d.data.deposit_paid, true);
  });
  test("TC-RSV-05 không nhận giờ đã qua / ngoài giờ mở cửa / thiếu SĐT", async () => {
    assert.equal((await api("POST", "/api/reservations", { body: { date: vnDate(-1), time: "19:00", party_size: 2, guest_name: "A", guest_phone: "0900000004" } })).status, 400);
    assert.equal((await api("POST", "/api/reservations", { body: { date, time: "23:30", party_size: 2, guest_name: "A", guest_phone: "0900000004" } })).status, 400);
    assert.equal((await api("POST", "/api/reservations", { body: { date, time: "19:00", party_size: 2, guest_name: "A" } })).status, 400);
  });
  test("TC-RSV-06 khách đổi giờ → tự đổi bàn nếu cần", async () => {
    const r = await api("PATCH", `/api/reservations/${T.rsvLan.id}`, { token: T.lan, body: { time: "20:00" } });
    assert.equal(r.status, 200);
    assert.match(new Date(r.data.reserved_at).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false }), /^20:00/);
  });
  test("TC-RSV-07 khách không sửa được đặt bàn của người khác", async () => {
    assert.equal((await api("PATCH", `/api/reservations/${T.rsvLan.id}`, { token: T.cus, body: { time: "21:00" } })).status, 403);
  });
  test("TC-RSV-08 nhận bàn → đơn gọi tại bàn tự gắn đặt bàn + trừ cọc khi thanh toán", async () => {
    const today = vnDate(0);
    const avail = (await api("GET", `/api/reservations/availability?date=${today}&party_size=6`)).data.slots.filter((s) => s.available);
    if (!avail.length) return; // cuối ngày không còn khung giờ — bỏ qua
    const v = await api("POST", "/api/reservations", { token: T.waiter, body: { date: today, time: avail[avail.length - 1].time, party_size: 6, guest_name: "Đoàn Y", guest_phone: "0900000005" } });
    await api("POST", `/api/reservations/${v.data.id}/deposit`, { token: T.waiter });
    await closeTableOrders(v.data.table_code);
    const seat = await api("POST", `/api/reservations/${v.data.id}/seat`, { token: T.waiter, body: {} });
    assert.equal(seat.data.status, "seated");
    const d = await dish("vit co quay");
    const o = await staffOrder(v.data.table_code, [{ dish_id: d.id, qty: 3 }]);
    assert.equal(o.reservation_code, v.data.code);
    assert.equal(o.guests, 6);
    await api("PATCH", `/api/orders/${o.id}/status`, { token: T.kit, body: { status: "ready" } });
    const pay = await api("POST", `/api/orders/${o.id}/pay`, { token: T.waiter, body: { payment_method: "card" } });
    assert.equal(pay.data.order.payments[0].method, "deposit");
    assert.equal(pay.data.order.payments[0].amount, 1200000);
    assert.equal((await api("GET", `/api/reservations/${v.data.id}`, { token: T.waiter })).data.status, "completed");
  });
  test("TC-RSV-09 huỷ đặt bàn và đánh dấu không đến", async () => {
    const a = await api("POST", "/api/reservations", { body: { date, time: "13:00", party_size: 2, guest_name: "C", guest_phone: "0900000006" } });
    assert.equal((await api("POST", `/api/reservations/${a.data.id}/no-show`, { token: T.waiter })).data.status, "no_show");
    const c = await api("POST", `/api/reservations/${T.rsvLan.id}/cancel`, { token: T.lan, body: { reason: "Bận việc" } });
    assert.equal(c.data.status, "cancelled");
  });
  test("TC-RSV-10 sổ đặt bàn theo ngày (nhân viên)", async () => {
    const r = (await api("GET", `/api/reservations?date=${date}`, { token: T.waiter })).data;
    assert.ok(r.length >= 4);
    assert.equal((await api("GET", `/api/reservations?date=${date}`, { token: T.cus })).status, 403);
  });
});

describe("Phục vụ tại bàn & trải nghiệm", () => {
  test("TC-SVC-01 khách quét QR gọi tính tiền, bấm lại không tạo trùng", async () => {
    const a = await api("POST", "/api/service-requests", { body: { table_token: "BAN-DEMO-1", kind: "bill" } });
    assert.equal(a.status, 201);
    const b = await api("POST", "/api/service-requests", { body: { table_token: "BAN-DEMO-1", kind: "bill" } });
    assert.equal(b.data.duplicate, true);
    T.req = a.data;
  });
  test("TC-SVC-02 sơ đồ bàn hiện trạng thái 'bill'", async () => {
    const f = (await api("GET", "/api/floor", { token: T.waiter })).data;
    assert.equal(f.tables.find((t) => t.code === "S01").state, "bill");
    assert.deepEqual(f.areas.sort(), ["Phòng VIP", "Sân thượng", "Sảnh chính"].sort());
  });
  test("TC-SVC-03 nhân viên xử lý yêu cầu", async () => {
    assert.equal((await api("PATCH", `/api/service-requests/${T.req.id}`, { token: T.waiter })).data.status, "done");
    assert.equal((await api("PATCH", `/api/service-requests/${T.req.id}`, { token: T.waiter })).status, 409);
  });
  test("TC-SVC-04 đánh giá chỉ sau khi thanh toán; NPS tổng hợp", async () => {
    const d = await dish("tra shan tuyet");
    const o = (await api("POST", "/api/orders", { token: T.lan, body: { items: [{ dish_id: d.id, qty: 1 }] } })).data;
    assert.equal((await api("POST", "/api/feedback", { token: T.lan, body: { order_id: o.id, food: 5, service: 5, ambience: 5, nps: 10 } })).status, 409);
    await api("PATCH", `/api/orders/${o.id}/status`, { token: T.lan, body: { status: "cancelled" } });
    const ok = await api("POST", "/api/feedback", { token: T.lan, body: { order_id: T.lanPaidOrder, food: 5, service: 4, ambience: 5, nps: 9, comment: "Tuyệt" } });
    assert.equal(ok.status, 201);
    assert.equal((await api("POST", "/api/feedback", { token: T.lan, body: { order_id: T.lanPaidOrder, food: 9, service: 4, ambience: 5, nps: 9 } })).status, 400);
    const s = (await api("GET", "/api/feedback", { token: T.mgr })).data.summary;
    assert.ok(s.responses > 0 && s.nps >= -100 && s.nps <= 100);
  });
  test("TC-SVC-05 cài đặt: chỉ admin đổi % phí, giới hạn 0–30%", async () => {
    assert.equal((await api("PUT", "/api/settings/billing", { token: T.mgr, body: { vat_pct: 10 } })).status, 403);
    assert.equal((await api("PUT", "/api/settings/billing", { token: T.admin, body: { vat_pct: 50 } })).status, 400);
    const r = await api("PUT", "/api/settings/billing", { token: T.admin, body: { vat_pct: 10 } });
    assert.equal(r.data.vat_pct, 10);
    await api("PUT", "/api/settings/billing", { token: T.admin, body: { vat_pct: 8 } });
    assert.equal((await api("GET", "/api/settings")).data.billing.vat_pct, 8);
  });
  test("TC-SVC-06 phục vụ tra khách quen ở POS: có dị ứng/VIP, không lộ chi tiêu", async () => {
    const r = await api("GET", "/api/admin/customers/lookup?q=lan", { token: T.waiter });
    assert.equal(r.status, 200);
    const c = r.data.find((x) => x.full_name === "Đỗ Thị Lan");
    assert.ok(c && "allergies" in c && "vip" in c);
    assert.ok(!("spent" in c) && !("email" in c));
    assert.equal((await api("GET", "/api/admin/customers/lookup?q=lan", { token: T.cus })).status, 403);
  });
});

describe("Kho NVL", () => {
  test("TC-INV-01 phiếu nhập ghi sổ: cộng tồn + giá vốn bình quân", async () => {
    const mat = (await api("GET", "/api/inventory/materials?q=WAGYU", { token: T.mgr })).data[0];
    const r = await api("POST", "/api/inventory/receipts", { token: T.mgr, body: { supplier_id: 2, lines: [{ material_id: mat.id, qty: 2, unit_cost: 3400000 }], post: true } });
    assert.equal(r.data.status, "posted");
    const after = (await api("GET", "/api/inventory/materials?q=WAGYU", { token: T.mgr })).data[0];
    assert.ok(near(after.stock - mat.stock, 2));
    const cur = Math.max(0, mat.stock);
    assert.ok(Math.abs(after.avg_cost - (cur * mat.avg_cost + 2 * 3400000) / (cur + 2)) < 1);
    assert.equal((await api("POST", `/api/inventory/receipts/${r.data.id}/post`, { token: T.mgr })).status, 409, "không ghi sổ 2 lần");
  });
  test("TC-INV-02 kiểm kê: chênh lệch thành dòng điều chỉnh", async () => {
    await pool.query("DELETE FROM stocktakes WHERE status='draft'");
    const c = await api("POST", "/api/inventory/stocktakes", { token: T.mgr, body: { note: "test" } });
    assert.equal(c.status, 201);
    const st = (await api("GET", `/api/inventory/stocktakes/${c.data.id}`, { token: T.mgr })).data;
    const lines = st.lines.map((l) => ({ material_id: l.material_id, counted_qty: Math.max(0, l.code === "TRUNG" ? l.system_qty - 3 : l.system_qty) }));
    const expected = lines.filter((l, i) => !near(l.counted_qty, st.lines[i].system_qty)).length;
    await api("PUT", `/api/inventory/stocktakes/${c.data.id}/counts`, { token: T.kit, body: { lines } });
    assert.equal((await api("POST", `/api/inventory/stocktakes/${c.data.id}/post`, { token: T.mgr })).data.adjusted, expected);
  });
  test("TC-INV-03 phiếu kiểm kê thiếu số đếm thì không ghi sổ được", async () => {
    const c = await api("POST", "/api/inventory/stocktakes", { token: T.mgr, body: {} });
    assert.equal((await api("POST", `/api/inventory/stocktakes/${c.data.id}/post`, { token: T.mgr })).status, 400);
    await api("DELETE", `/api/inventory/stocktakes/${c.data.id}`, { token: T.mgr });
  });
  test("TC-INV-04 gợi ý đặt hàng → tạo phiếu nháp theo NCC", async () => {
    const ro = (await api("GET", "/api/inventory/reorder", { token: T.mgr })).data;
    assert.ok(ro.some((m) => m.suggest_qty > 0));
    const d = await api("POST", "/api/inventory/reorder/draft", { token: T.mgr });
    assert.equal(d.status, 201);
    assert.ok(d.data.receipt_ids.length >= 1);
  });
  test("TC-INV-05 ghi huỷ NVL", async () => {
    const m = (await api("GET", "/api/inventory/materials?q=RAU-HC", { token: T.kit })).data[0];
    await api("POST", `/api/inventory/materials/${m.id}/waste`, { token: T.kit, body: { qty: 0.2, reason: "héo" } });
    assert.ok(near(m.stock - (await stockOf("RAU-HC")), 0.2));
  });
  test("TC-INV-06 không xoá NCC đã có phiếu nhập", async () => {
    assert.equal((await api("DELETE", "/api/inventory/suppliers/1", { token: T.mgr })).status, 409);
  });
});

describe("Chấm công, ảnh, thống kê", () => {
  test("TC-ATT-01 quét lần 1 vào ca, lần 2 ra ca", async () => {
    await pool.query("DELETE FROM attendance WHERE user_id=4 AND work_date=CURRENT_DATE");
    assert.equal((await api("POST", "/api/attendance/scan", { form: faceForm("NV-PHUCVU-DEMO") })).data.action, "in");
    assert.equal((await api("POST", "/api/attendance/scan", { form: faceForm("NV-PHUCVU-DEMO") })).data.action, "out");
  });
  test("TC-ATT-02 bảng chấm công quản lý có tổng giờ", async () => {
    const r = (await api("GET", "/api/attendance", { token: T.mgr })).data;
    assert.ok(r.summary.some((s) => s.hours > 0));
  });
  test("TC-PHO-01 upload ảnh + gửi email đính kèm", async () => {
    const f = new FormData();
    f.append("image", new Blob([JPEG], { type: "image/jpeg" }), "a.jpg");
    const p = await api("POST", "/api/photos", { token: T.cus, form: f });
    assert.equal(p.status, 201);
    assert.equal((await api("POST", "/api/photos/email", { token: T.cus, body: { to: "ban@example.com", photo_ids: [p.data.id] } })).data.ok, true);
    assert.equal((await api("POST", "/api/photos/email", { token: T.cus, body: { to: "khong-hop-le", photo_ids: [p.data.id] } })).status, 400);
  });
  test("TC-STA-01 thống kê: doanh thu, giá vốn, covers, chi tiêu/khách, NPS, no-show", async () => {
    const s = (await api("GET", "/api/admin/stats", { token: T.mgr })).data;
    assert.ok(s.totals.revenue > 0 && s.totals.cogs > 0 && s.totals.gross_profit < s.totals.revenue);
    assert.ok(s.totals.covers > 0 && s.totals.per_cover > 0);
    assert.ok(s.reservations.total > 0 && s.reservations.no_show > 0);
    assert.ok(s.feedback.responses > 0);
    assert.ok(s.byStation.length >= 3);
  });
  test("TC-STA-02 gửi báo cáo ngày qua email", async () => {
    assert.equal((await api("POST", "/api/admin/stats/email", { token: T.mgr, body: { email: "chu@bepam.vn" } })).data.ok, true);
  });
});

// ===================== v3: khuôn mặt, VietQR, trợ lý AI =====================

// Vector giả lập embedding MobileFaceNet (192 chiều) — PRNG cố định để test lặp lại được
function rng(seed) {
  let x = seed >>> 0;
  return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32; };
}
function gauss(r) { return Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); }
function unit(v) { const n = Math.hypot(...v); return v.map((x) => x / n); }
function face(seed) { const r = rng(seed); return unit(Array.from({ length: 192 }, () => gauss(r))); }
function noisy(v, seed, std = 0.03) { const r = rng(seed); return unit(v.map((x) => x + std * gauss(r))); }
function faceForm2({ qr, emb, score = "0.95" }) {
  const f = new FormData();
  if (qr) f.append("qr_token", qr);
  if (emb) { f.append("embedding", JSON.stringify(emb)); f.append("face_model", "mobilefacenet-192"); }
  f.append("face_score", score);
  f.append("photo", new Blob([JPEG], { type: "image/jpeg" }), "face.jpg");
  return f;
}

describe("Nhận diện khuôn mặt (embedding)", () => {
  const WAITER = face(101);
  test("TC-FACE-01 nhân viên đăng ký khuôn mặt (gộp 3 mẫu)", async () => {
    const f = new FormData();
    f.append("embedding", JSON.stringify(WAITER));
    f.append("face_model", "mobilefacenet-192");
    f.append("samples", "3");
    f.append("photo", new Blob([JPEG], { type: "image/jpeg" }), "face.jpg");
    const r = await api("POST", "/api/face/enroll", { token: T.waiter, form: f });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    assert.equal(r.data.samples, 3);
    const st = (await api("GET", "/api/face/status", { token: T.waiter })).data;
    assert.equal(st.enrolled, true);
    const staff = (await api("GET", "/api/admin/staff", { token: T.mgr })).data.find((u) => u.email === "phucvu@bepam.vn");
    assert.equal(staff.face_enrolled, true);
    assert.ok(!("face_embedding" in staff), "không lộ vector khuôn mặt");
    // khách không đăng ký khuôn mặt được
    assert.equal((await api("POST", "/api/face/enroll", { token: T.cus, form: f })).status, 403);
  });
  test("TC-FACE-02 chấm công QR + khuôn mặt khớp", async () => {
    await pool.query("DELETE FROM attendance WHERE user_id=4 AND work_date=CURRENT_DATE");
    const r = await api("POST", "/api/attendance/scan", { form: faceForm2({ qr: "NV-PHUCVU-DEMO", emb: noisy(WAITER, 7) }) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.action, "in");
    assert.equal(r.data.face_match.method, "qr+face");
    assert.ok(r.data.face_match.score >= r.data.face_match.threshold);
    assert.equal(r.data.attendance.method, "qr+face");
  });
  test("TC-FACE-03 cầm thẻ người khác: khuôn mặt không khớp → 403", async () => {
    const r = await api("POST", "/api/attendance/scan", { form: faceForm2({ qr: "NV-PHUCVU-DEMO", emb: face(999) }) });
    assert.equal(r.status, 403);
    assert.match(r.data.error, /không khớp/);
  });
  test("TC-FACE-04 chấm công chỉ bằng khuôn mặt (nhận diện 1:N)", async () => {
    const id = await api("POST", "/api/face/identify", { body: { embedding: noisy(WAITER, 8), face_model: "mobilefacenet-192" } });
    assert.equal(id.data.match.full_name, "Lê Minh Phục Vụ");
    const r = await api("POST", "/api/attendance/scan", { form: faceForm2({ emb: noisy(WAITER, 9) }) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.id, 4);
    assert.equal(r.data.action, "out");
    assert.equal(r.data.face_match.method, "face-only");
  });
  test("TC-FACE-05 người lạ chỉ có khuôn mặt → 404, identify không khớp", async () => {
    const id = await api("POST", "/api/face/identify", { body: { embedding: face(555) } });
    assert.equal(id.data.match, null);
    assert.ok(id.data.best_score < id.data.threshold);
    assert.equal((await api("POST", "/api/attendance/scan", { form: faceForm2({ emb: face(555) }) })).status, 404);
    // embedding sai số chiều
    const bad = await api("POST", "/api/face/identify", { body: { embedding: [1, 2, 3] } });
    assert.equal(bad.status, 400);
  });
  test("TC-FACE-06 nhân viên chưa đăng ký: lần đầu tự đăng ký, lần sau phải khớp", async () => {
    const SOMM = face(202);
    // Seed có sẵn khuôn mặt mẫu cho sommelier → xoá trước để kiểm luồng "chưa đăng ký"
    const sommRow = (await api("GET", "/api/admin/staff", { token: T.mgr })).data.find((u) => u.email === "sommelier@bepam.vn");
    await api("DELETE", `/api/face/enroll/${sommRow.id}`, { token: T.admin });
    const a = await api("POST", "/api/auth/qr-login", { form: faceForm2({ qr: "NV-SOMM-DEMO", emb: SOMM }) });
    assert.equal(a.status, 200, JSON.stringify(a.data));
    assert.equal(a.data.enrolled_now, true);
    const b = await api("POST", "/api/auth/qr-login", { form: faceForm2({ qr: "NV-SOMM-DEMO", emb: noisy(SOMM, 3) }) });
    assert.equal(b.status, 200);
    assert.equal(b.data.enrolled_now, false);
    assert.equal(b.data.face_match.method, "qr+face");
    assert.equal((await api("POST", "/api/auth/qr-login", { form: faceForm2({ qr: "NV-SOMM-DEMO", emb: WAITER }) })).status, 403);
    // admin xoá dữ liệu mặt
    const somm = (await api("GET", "/api/admin/staff", { token: T.mgr })).data.find((u) => u.email === "sommelier@bepam.vn");
    assert.equal((await api("DELETE", `/api/face/enroll/${somm.id}`, { token: T.admin })).status, 200);
    assert.equal((await api("DELETE", `/api/face/enroll/${somm.id}`, { token: T.mgr })).status, 403);
  });
});

describe("VietQR", () => {
  test("TC-VQR-01 mã VietQR cho số còn phải trả của đơn", async () => {
    await closeTableOrders("T03");
    const d = await dish("che hat sen");
    const o = await staffOrder("T03", [{ dish_id: d.id, qty: 2 }]);
    const r = await api("GET", `/api/orders/${o.id}/vietqr`, { token: T.waiter });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.amount, o.total);
    assert.ok(r.data.payload.startsWith("000201010212") && r.data.payload.includes("5303704") && r.data.payload.includes("5802VN"));
    assert.ok(r.data.payload.includes(`54${String(String(o.total).length).padStart(2, "0")}${o.total}`));
    assert.ok(r.data.png.startsWith("data:image/png;base64,"));
    assert.equal(r.data.bank_name, "Vietcombank");
    T.vqrOrder = o;
  });
  test("TC-VQR-02 quyền + cọc đặt bàn + đơn đã trả", async () => {
    // đơn của khách Lan: khách khác không xem được
    const d = await dish("tra shan tuyet");
    const lanOrder = (await api("POST", "/api/orders", { token: T.lan, body: { items: [{ dish_id: d.id, qty: 1 }] } })).data;
    assert.equal((await api("GET", `/api/orders/${lanOrder.id}/vietqr`, { token: T.cus })).status, 403);
    assert.equal((await api("GET", `/api/orders/${lanOrder.id}/vietqr`, { token: T.lan })).status, 200);
    await api("PATCH", `/api/orders/${lanOrder.id}/status`, { token: T.lan, body: { status: "cancelled" } });
    assert.equal((await api("GET", `/api/orders/${lanOrder.id}/vietqr`, { token: T.lan })).status, 409);
    // cọc đặt bàn nhóm 6 người
    const rsv = await api("POST", "/api/reservations", { token: T.lan, body: { date: vnDate(5), time: "18:00", party_size: 6, guest_phone: "0987000002" } });
    assert.equal(rsv.status, 201, JSON.stringify(rsv.data));
    const q = await api("GET", `/api/reservations/${rsv.data.id}/vietqr`, { token: T.lan });
    assert.equal(q.status, 200, JSON.stringify(q.data));
    assert.equal(q.data.amount, 1200000);
    assert.match(q.data.content, /^COC DB/);
    assert.equal((await api("GET", `/api/reservations/${rsv.data.id}/vietqr`, { token: T.cus })).status, 403);
    await api("POST", `/api/reservations/${rsv.data.id}/deposit`, { token: T.waiter });
    assert.equal((await api("GET", `/api/reservations/${rsv.data.id}/vietqr`, { token: T.lan })).status, 409, "đã cọc thì không cần QR");
    // admin đổi tài khoản nhận tiền; BIN sai bị từ chối
    assert.equal((await api("PUT", "/api/settings/payment", { token: T.admin, body: { bank_bin: "12" } })).status, 400);
  });
  test("TC-VQR-03 khách đặt bàn online (không đăng nhập) xem QR cọc bằng số điện thoại đã đặt", async () => {
    const date = vnDate(5);
    const rsv = await api("POST", "/api/reservations", { body: { date, time: "18:00", party_size: 6, guest_name: "Đoàn Z", guest_phone: "0912 345 678" } });
    assert.equal(rsv.data.status, "pending");
    const ok = await api("GET", `/api/reservations/${rsv.data.id}/vietqr?phone=0912345678`);
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(ok.data.amount, 1200000);
    assert.equal((await api("GET", `/api/reservations/${rsv.data.id}/vietqr?phone=0999999999`)).status, 401, "sai số điện thoại");
    assert.equal((await api("GET", `/api/reservations/${rsv.data.id}/vietqr`)).status, 401, "không có số điện thoại");
  });
});

describe("Trợ lý AI (luật dự phòng)", () => {
  test("TC-AI-01 khách: 2 người dưới 1 triệu, không ăn hải sản", async () => {
    const r = await api("POST", "/api/ai/chat", { body: { mode: "guest", messages: [{ role: "user", content: "Tư vấn cho 2 người dưới 1 triệu, không ăn hải sản" }] } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.source, "rules");
    assert.ok(r.data.dishes.length >= 1);
    const menu = (await api("GET", "/api/dishes")).data;
    for (const x of r.data.dishes) assert.ok(!menu.find((m) => m.id === x.id).allergens.includes("hải sản"), `${x.name} có hải sản`);
    const per = r.data.dishes.reduce((s, x) => s + x.price, 0);
    assert.ok(per * 2 * 1.134 <= 1000000, "tổng cho 2 người (gồm phí + VAT) không vượt 1 triệu");
    // khách đăng nhập có dị ứng hải sản: không cần nói vẫn được lọc
    const sig = await api("POST", "/api/ai/chat", { token: T.cus, body: { messages: [{ role: "user", content: "món signature" }] } });
    for (const x of sig.data.dishes) assert.ok(!menu.find((m) => m.id === x.id).allergens.includes("hải sản"));
  });
  test("TC-AI-02 quản lý hỏi số liệu", async () => {
    const r = await api("POST", "/api/ai/chat", { token: T.mgr, body: { mode: "manager", messages: [{ role: "user", content: "Doanh thu tuần này thế nào?" }] } });
    assert.match(r.data.reply, /Doanh thu 7 ngày/);
    const low = await api("POST", "/api/ai/chat", { token: T.mgr, body: { mode: "manager", messages: [{ role: "user", content: "NVL nào sắp hết?" }] } });
    assert.match(low.data.reply, /NVL/);
  });
  test("TC-AI-03 khách không dùng được chế độ quản lý; câu hỏi rỗng bị từ chối", async () => {
    assert.equal((await api("POST", "/api/ai/chat", { token: T.cus, body: { mode: "manager", messages: [{ role: "user", content: "doanh thu" }] } })).status, 403);
    assert.equal((await api("POST", "/api/ai/chat", { body: { messages: [] } })).status, 400);
  });
  test("TC-AI-04 bữa trong ngân sách đủ course (khai vị + món chính + tráng miệng)", async () => {
    const r = await api("POST", "/api/ai/chat", { body: { mode: "guest", messages: [{ role: "user", content: "Gợi ý bữa tối 2 người dưới 2 triệu, không hải sản" }] } });
    const menu = (await api("GET", "/api/dishes")).data;
    const courses = r.data.dishes.map((x) => menu.find((m) => m.id === x.id).course);
    assert.ok(courses.includes("main") && courses.includes("starter") && courses.includes("dessert"), courses.join(","));
    assert.ok(r.data.dishes.reduce((s, x) => s + x.price, 0) * 2 * 1.134 <= 2000000);
  });
  test("TC-AI-05 rượu hợp món: phân biệt 'bò' với 'bơ', gõ không dấu vẫn hiểu", async () => {
    for (const q of ["rượu nào hợp với bò", "ruou nao hop voi bo"]) {
      const r = await api("POST", "/api/ai/chat", { body: { mode: "guest", messages: [{ role: "user", content: q }] } });
      assert.match(r.data.reply, /Vang đỏ/, q);
      assert.match(r.data.reply, /bò/i, q);
    }
    const list = await api("POST", "/api/ai/chat", { body: { mode: "guest", messages: [{ role: "user", content: "rượu nào ngon" }] } });
    assert.ok(list.data.dishes.length && list.data.dishes.every((d) => /Vang/.test(d.name)));
  });
});
