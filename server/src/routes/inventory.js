import { Router } from "express";
import { one, all, q, tx, nextCode } from "../db.js";
import { h, HttpError, requireAuth, MANAGERS, STAFF } from "../auth.js";
import { postReceipt, snapshotStocktake, postStocktake, REORDER_SQL } from "../services/stock.js";
import { sendMail } from "../services/mail.js";

const r = Router();
const mgr = requireAuth(...MANAGERS);

// ===== Nhà cung cấp =====
r.get("/suppliers", requireAuth(...STAFF), h(async (_req, res) => {
  res.json(await all(
    `SELECT s.*, COALESCE(d.debt,0)::float AS debt FROM suppliers s
     LEFT JOIN (SELECT supplier_id, SUM(total) AS debt FROM receipts WHERE status='posted' AND NOT paid GROUP BY supplier_id) d
       ON d.supplier_id=s.id ORDER BY s.name`));
}));
r.post("/suppliers", mgr, h(async (req, res) => {
  const b = req.body;
  if (!b.name?.trim()) throw new HttpError(400, "Thiếu tên NCC");
  res.status(201).json(await one(
    "INSERT INTO suppliers(name, phone, email, address, payment_term_days) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [b.name.trim(), b.phone || null, b.email || null, b.address || null, Number(b.payment_term_days) || 0]));
}));
r.put("/suppliers/:id", mgr, h(async (req, res) => {
  const b = req.body;
  const s = await one(
    `UPDATE suppliers SET name=COALESCE($1,name), phone=$2, email=$3, address=$4, payment_term_days=COALESCE($5,payment_term_days)
     WHERE id=$6 RETURNING *`,
    [b.name?.trim() || null, b.phone || null, b.email || null, b.address || null, b.payment_term_days ?? null, req.params.id]);
  if (!s) throw new HttpError(404, "Không thấy NCC");
  res.json(s);
}));
r.delete("/suppliers/:id", mgr, h(async (req, res) => {
  if (await one("SELECT 1 FROM receipts WHERE supplier_id=$1 LIMIT 1", [req.params.id]))
    throw new HttpError(409, "NCC đã có phiếu nhập, không xoá được");
  await q("DELETE FROM suppliers WHERE id=$1", [req.params.id]);
  res.status(204).end();
}));

// ===== NVL + tồn kho =====
// ?q=&low=1 (chỉ NVL dưới mức tối thiểu)
r.get("/materials", requireAuth(...STAFF), h(async (req, res) => {
  res.json(await all(
    `SELECT ms.*, s.name AS supplier_name, (ms.stock <= ms.min_stock) AS low,
            ROUND((ms.stock * ms.avg_cost)::numeric, 0)::float AS stock_value
     FROM material_stock ms LEFT JOIN suppliers s ON s.id=ms.supplier_id
     WHERE ($1::text IS NULL OR unaccent_vi(ms.name || ' ' || ms.code) ILIKE '%'||unaccent_vi($1)||'%')
       AND ($2::boolean IS NOT TRUE OR ms.stock <= ms.min_stock)
     ORDER BY ms.active DESC, ms.code`,
    [req.query.q?.trim() || null, req.query.low === "1"]));
}));
r.post("/materials", mgr, h(async (req, res) => {
  const b = req.body;
  if (!b.code?.trim() || !b.name?.trim() || !b.unit?.trim()) throw new HttpError(400, "Cần mã, tên, đơn vị");
  if (await one("SELECT 1 FROM materials WHERE upper(code)=upper($1)", [b.code.trim()])) throw new HttpError(409, "Trùng mã NVL");
  res.status(201).json(await one(
    `INSERT INTO materials(code, name, unit, min_stock, avg_cost, supplier_id) VALUES (upper($1),$2,$3,$4,$5,$6) RETURNING *`,
    [b.code.trim(), b.name.trim(), b.unit.trim(), Number(b.min_stock) || 0, Number(b.avg_cost) || 0, b.supplier_id || null]));
}));
r.put("/materials/:id", mgr, h(async (req, res) => {
  const b = req.body;
  const m = await one(
    `UPDATE materials SET name=COALESCE($1,name), unit=COALESCE($2,unit), min_stock=COALESCE($3,min_stock),
       supplier_id=$4, active=COALESCE($5,active) WHERE id=$6 RETURNING *`,
    [b.name?.trim() || null, b.unit?.trim() || null, b.min_stock ?? null, b.supplier_id || null, b.active ?? null, req.params.id]);
  if (!m) throw new HttpError(404, "Không thấy NVL");
  res.json(m);
}));

// Sổ chi tiết 1 NVL (có luỹ kế tồn) — như "sổ chi tiết vật tư" ANTOS/MISA
r.get("/materials/:id/ledger", requireAuth(...STAFF), h(async (req, res) => {
  const m = await one("SELECT * FROM material_stock WHERE id=$1", [req.params.id]);
  if (!m) throw new HttpError(404, "Không thấy NVL");
  const moves = await all(
    `SELECT s.*, u.full_name AS by_name, SUM(s.qty) OVER (ORDER BY s.created_at, s.id) AS balance
     FROM stock_moves s LEFT JOIN users u ON u.id=s.created_by WHERE material_id=$1
     ORDER BY s.created_at DESC, s.id DESC LIMIT 300`, [req.params.id]);
  const dishes = await all(
    "SELECT d.id, d.name, r.qty FROM recipes r JOIN dishes d ON d.id=r.dish_id WHERE r.material_id=$1 ORDER BY d.name", [req.params.id]);
  res.json({ material: m, moves, dishes });
}));

// Xuất huỷ (hư hỏng/hết hạn) — bếp được ghi
r.post("/materials/:id/waste", requireAuth(...STAFF), h(async (req, res) => {
  const qty = Number(req.body.qty);
  if (!(qty > 0)) throw new HttpError(400, "Số lượng huỷ phải > 0");
  const m = await one("SELECT * FROM materials WHERE id=$1", [req.params.id]);
  if (!m) throw new HttpError(404, "Không thấy NVL");
  res.status(201).json(await one(
    `INSERT INTO stock_moves(material_id, kind, qty, unit_cost, note, created_by) VALUES ($1,'waste',$2,$3,$4,$5) RETURNING *`,
    [m.id, -qty, m.avg_cost, `Huỷ: ${req.body.reason || "hư hỏng"}`, req.user.id]));
}));

// Gợi ý đặt hàng theo tiêu hao 14 ngày
r.get("/reorder", requireAuth(...STAFF), h(async (_req, res) => res.json(await all(REORDER_SQL))));

// Tạo nhanh phiếu nhập nháp từ gợi ý (gom theo NCC)
r.post("/reorder/draft", mgr, h(async (req, res) => {
  const rows = (await all(REORDER_SQL)).filter((x) => x.suggest_qty > 0);
  if (!rows.length) throw new HttpError(400, "Không có NVL cần đặt");
  const bySup = new Map();
  for (const x of rows) {
    const k = x.supplier_id ?? 0;
    if (!bySup.has(k)) bySup.set(k, []);
    bySup.get(k).push(x);
  }
  const created = await tx(async (c) => {
    const ids = [];
    for (const [sup, lines] of bySup) {
      const code = await nextCode(c, "receipts", "PN");
      const rc = (await c.query(
        "INSERT INTO receipts(code, supplier_id, note, created_by) VALUES ($1,$2,'Tạo từ gợi ý đặt hàng',$3) RETURNING id",
        [code, sup || null, req.user.id])).rows[0];
      for (const l of lines)
        await c.query("INSERT INTO receipt_lines(receipt_id, material_id, qty, unit_cost) VALUES ($1,$2,$3,$4)",
          [rc.id, l.id, l.suggest_qty, l.avg_cost]);
      ids.push(rc.id);
    }
    return ids;
  });
  res.status(201).json({ receipt_ids: created });
}));

// ===== Phiếu nhập kho =====
const receiptSelect = `
SELECT r.*, s.name AS supplier_name, s.email AS supplier_email, u.full_name AS created_by_name,
  (SELECT COALESCE(SUM(qty*unit_cost),0) FROM receipt_lines WHERE receipt_id=r.id)::float AS lines_total,
  (SELECT COUNT(*) FROM receipt_lines WHERE receipt_id=r.id)::int AS line_count
FROM receipts r LEFT JOIN suppliers s ON s.id=r.supplier_id LEFT JOIN users u ON u.id=r.created_by`;

r.get("/receipts", requireAuth(...STAFF), h(async (req, res) => {
  res.json(await all(`${receiptSelect} WHERE ($1::text IS NULL OR r.status=$1) ORDER BY r.created_at DESC LIMIT 200`,
    [req.query.status || null]));
}));
r.get("/receipts/:id", requireAuth(...STAFF), h(async (req, res) => {
  const rc = await one(`${receiptSelect} WHERE r.id=$1`, [req.params.id]);
  if (!rc) throw new HttpError(404, "Không thấy phiếu nhập");
  rc.lines = await all(
    `SELECT l.*, m.code, m.name, m.unit FROM receipt_lines l JOIN materials m ON m.id=l.material_id WHERE receipt_id=$1 ORDER BY l.id`,
    [req.params.id]);
  res.json(rc);
}));

async function writeLines(c, receiptId, lines) {
  await c.query("DELETE FROM receipt_lines WHERE receipt_id=$1", [receiptId]);
  for (const l of lines || []) {
    if (!l.material_id || !(Number(l.qty) > 0) || !(Number(l.unit_cost) >= 0)) throw new HttpError(400, "Dòng phiếu không hợp lệ");
    await c.query("INSERT INTO receipt_lines(receipt_id, material_id, qty, unit_cost) VALUES ($1,$2,$3,$4)",
      [receiptId, l.material_id, l.qty, l.unit_cost]);
  }
}

// body: { supplier_id, note, lines:[{material_id, qty, unit_cost}], post: true? }
r.post("/receipts", mgr, h(async (req, res) => {
  const id = await tx(async (c) => {
    const code = await nextCode(c, "receipts", "PN");
    const rc = (await c.query("INSERT INTO receipts(code, supplier_id, note, created_by) VALUES ($1,$2,$3,$4) RETURNING id",
      [code, req.body.supplier_id || null, req.body.note || "", req.user.id])).rows[0];
    await writeLines(c, rc.id, req.body.lines);
    if (req.body.post) await postReceipt(c, rc.id, req.user.id);
    return rc.id;
  });
  res.status(201).json(await one(`${receiptSelect} WHERE r.id=$1`, [id]));
}));
r.put("/receipts/:id", mgr, h(async (req, res) => {
  await tx(async (c) => {
    const rc = (await c.query("SELECT status FROM receipts WHERE id=$1 FOR UPDATE", [req.params.id])).rows[0];
    if (!rc) throw new HttpError(404, "Không thấy phiếu");
    if (rc.status !== "draft") throw new HttpError(409, "Chỉ sửa được phiếu nháp");
    await c.query("UPDATE receipts SET supplier_id=$2, note=$3 WHERE id=$1", [req.params.id, req.body.supplier_id || null, req.body.note || ""]);
    await writeLines(c, req.params.id, req.body.lines);
  });
  res.json(await one(`${receiptSelect} WHERE r.id=$1`, [req.params.id]));
}));
r.post("/receipts/:id/post", mgr, h(async (req, res) => {
  await tx((c) => postReceipt(c, Number(req.params.id), req.user.id));
  res.json(await one(`${receiptSelect} WHERE r.id=$1`, [req.params.id]));
}));
r.post("/receipts/:id/cancel", mgr, h(async (req, res) => {
  const rc = await one("UPDATE receipts SET status='cancelled' WHERE id=$1 AND status='draft' RETURNING id", [req.params.id]);
  if (!rc) throw new HttpError(409, "Chỉ huỷ được phiếu nháp");
  res.json({ ok: true });
}));
r.post("/receipts/:id/paid", mgr, h(async (req, res) => {
  const rc = await one("UPDATE receipts SET paid=NOT paid WHERE id=$1 AND status='posted' RETURNING paid", [req.params.id]);
  if (!rc) throw new HttpError(409, "Chỉ phiếu đã ghi sổ mới có công nợ");
  res.json(rc);
}));

// Gửi đơn đặt hàng cho NCC qua email (CSV đính kèm)
r.post("/receipts/:id/email-supplier", mgr, h(async (req, res) => {
  const rc = await one(`${receiptSelect} WHERE r.id=$1`, [req.params.id]);
  if (!rc) throw new HttpError(404, "Không thấy phiếu");
  const to = req.body.email || rc.supplier_email;
  if (!to) throw new HttpError(400, "NCC chưa có email");
  const lines = await all(
    `SELECT m.code, m.name, m.unit, l.qty, l.unit_cost FROM receipt_lines l JOIN materials m ON m.id=l.material_id WHERE receipt_id=$1`,
    [rc.id]);
  const csv = "﻿Mã,Tên,ĐVT,Số lượng,Đơn giá\n" + lines.map((l) => [l.code, `"${l.name}"`, l.unit, l.qty, l.unit_cost].join(",")).join("\n");
  res.json(await sendMail({
    to, kind: "purchase", subject: `Đơn đặt hàng ${rc.code} — Bếp Ấm`,
    html: `<p>Kính gửi ${rc.supplier_name || "Quý NCC"},</p><p>Bếp Ấm gửi đơn đặt hàng <b>${rc.code}</b> (${lines.length} mặt hàng), chi tiết ở file đính kèm.</p>`,
    attachments: [{ filename: `${rc.code}.csv`, content: csv, contentType: "text/csv" }],
  }));
}));

// ===== Kiểm kê =====
r.get("/stocktakes", requireAuth(...STAFF), h(async (_req, res) => {
  res.json(await all(
    `SELECT st.*, u.full_name AS created_by_name,
       (SELECT COUNT(*) FROM stocktake_lines WHERE stocktake_id=st.id)::int AS line_count,
       (SELECT COUNT(*) FROM stocktake_lines WHERE stocktake_id=st.id AND counted_qty IS NOT NULL)::int AS counted,
       (SELECT COUNT(*) FROM stocktake_lines WHERE stocktake_id=st.id AND counted_qty IS NOT NULL AND counted_qty<>system_qty)::int AS diffs
     FROM stocktakes st LEFT JOIN users u ON u.id=st.created_by ORDER BY st.created_at DESC`));
}));
r.post("/stocktakes", mgr, h(async (req, res) => {
  const id = await tx(async (c) => {
    const open = (await c.query("SELECT code FROM stocktakes WHERE status='draft' LIMIT 1")).rows[0];
    if (open) throw new HttpError(409, `Đang có phiếu kiểm kê ${open.code} chưa ghi sổ`);
    const code = await nextCode(c, "stocktakes", "KK");
    const st = (await c.query("INSERT INTO stocktakes(code, note, created_by) VALUES ($1,$2,$3) RETURNING id",
      [code, req.body.note || "", req.user.id])).rows[0];
    await snapshotStocktake(c, st.id);
    return st.id;
  });
  res.status(201).json({ id });
}));
r.get("/stocktakes/:id", requireAuth(...STAFF), h(async (req, res) => {
  const st = await one("SELECT * FROM stocktakes WHERE id=$1", [req.params.id]);
  if (!st) throw new HttpError(404, "Không thấy phiếu kiểm kê");
  st.lines = await all(
    `SELECT l.*, m.code, m.name, m.unit, m.avg_cost,
       CASE WHEN l.counted_qty IS NULL THEN NULL ELSE (l.counted_qty - l.system_qty) END AS diff,
       CASE WHEN l.counted_qty IS NULL THEN NULL ELSE ROUND(((l.counted_qty - l.system_qty) * m.avg_cost)::numeric,0) END AS diff_value
     FROM stocktake_lines l JOIN materials m ON m.id=l.material_id WHERE stocktake_id=$1 ORDER BY m.code`, [req.params.id]);
  res.json(st);
}));
// Nhân viên (cả từ app Android) nhập số đếm: body { lines:[{material_id, counted_qty, reason}] }
r.put("/stocktakes/:id/counts", requireAuth(...STAFF), h(async (req, res) => {
  await tx(async (c) => {
    const st = (await c.query("SELECT status FROM stocktakes WHERE id=$1", [req.params.id])).rows[0];
    if (!st) throw new HttpError(404, "Không thấy phiếu");
    if (st.status !== "draft") throw new HttpError(409, "Phiếu đã ghi sổ");
    for (const l of req.body.lines || []) {
      const v = l.counted_qty === null || l.counted_qty === "" ? null : Number(l.counted_qty);
      if (v !== null && !(v >= 0)) throw new HttpError(400, "Số đếm không hợp lệ");
      await c.query("UPDATE stocktake_lines SET counted_qty=$3, reason=COALESCE($4, reason) WHERE stocktake_id=$1 AND material_id=$2",
        [req.params.id, l.material_id, v, l.reason ?? null]);
    }
  });
  res.json({ ok: true });
}));
r.post("/stocktakes/:id/post", mgr, h(async (req, res) => {
  const changed = await tx((c) => postStocktake(c, Number(req.params.id), req.user.id));
  res.json({ ok: true, adjusted: changed });
}));
r.delete("/stocktakes/:id", mgr, h(async (req, res) => {
  const st = await one("DELETE FROM stocktakes WHERE id=$1 AND status='draft' RETURNING id", [req.params.id]);
  if (!st) throw new HttpError(409, "Chỉ xoá được phiếu nháp");
  res.status(204).end();
}));

// Toàn bộ biến động kho (lọc theo loại)
r.get("/moves", requireAuth(...MANAGERS), h(async (req, res) => {
  res.json(await all(
    `SELECT s.*, m.code, m.name, m.unit, u.full_name AS by_name FROM stock_moves s
     JOIN materials m ON m.id=s.material_id LEFT JOIN users u ON u.id=s.created_by
     WHERE ($1::text IS NULL OR s.kind=$1) ORDER BY s.created_at DESC, s.id DESC LIMIT 300`,
    [req.query.kind || null]));
}));

export default r;
