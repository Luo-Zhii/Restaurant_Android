// Nghiệp vụ kho NVL — mọi thay đổi tồn đi qua stock_moves (sổ kho), giống ANTOS.
import { HttpError } from "../auth.js";

export async function stockOf(client, materialId) {
  const { rows } = await client.query("SELECT COALESCE(SUM(qty),0)::numeric AS s FROM stock_moves WHERE material_id=$1", [materialId]);
  return Number(rows[0].s);
}

/**
 * Ghi sổ phiếu nhập: cộng tồn + cập nhật giá vốn bình quân gia quyền.
 * avg_mới = (tồn_cũ*avg_cũ + sl_nhập*giá_nhập) / (tồn_cũ + sl_nhập)
 */
export async function postReceipt(client, receiptId, userId) {
  const r = (await client.query("SELECT * FROM receipts WHERE id=$1 FOR UPDATE", [receiptId])).rows[0];
  if (!r) throw new HttpError(404, "Không thấy phiếu nhập");
  if (r.status !== "draft") throw new HttpError(409, "Phiếu đã ghi sổ hoặc đã huỷ");
  const lines = (await client.query("SELECT * FROM receipt_lines WHERE receipt_id=$1", [receiptId])).rows;
  if (!lines.length) throw new HttpError(400, "Phiếu chưa có dòng nào");

  let total = 0;
  for (const l of lines) {
    const m = (await client.query("SELECT avg_cost FROM materials WHERE id=$1 FOR UPDATE", [l.material_id])).rows[0];
    const cur = Math.max(0, await stockOf(client, l.material_id));
    const qty = Number(l.qty), cost = Number(l.unit_cost);
    const newAvg = cur + qty > 0 ? (cur * Number(m.avg_cost) + qty * cost) / (cur + qty) : cost;
    await client.query("UPDATE materials SET avg_cost=$1 WHERE id=$2", [newAvg.toFixed(2), l.material_id]);
    await client.query(
      `INSERT INTO stock_moves(material_id, kind, qty, unit_cost, ref_type, ref_id, note, created_by)
       VALUES ($1,'receipt',$2,$3,'receipt',$4,$5,$6)`,
      [l.material_id, qty, cost, receiptId, `Nhập theo ${r.code}`, userId],
    );
    total += qty * cost;
  }
  const sup = r.supplier_id
    ? (await client.query("SELECT payment_term_days FROM suppliers WHERE id=$1", [r.supplier_id])).rows[0]
    : null;
  await client.query(
    `UPDATE receipts SET status='posted', posted_at=now(), total=$2,
       due_date = CURRENT_DATE + $3::int WHERE id=$1`,
    [receiptId, total, sup?.payment_term_days ?? 0],
  );
}

/**
 * Xuất kho theo định mức khi bếp báo món xong. Cho phép tồn âm (bếp vẫn nấu được
 * nếu sổ sai) nhưng trả về danh sách NVL bị âm để cảnh báo quản lý kiểm kê.
 */
export async function issueForOrderItem(client, item, userId) {
  const recipe = (await client.query(
    "SELECT r.material_id, r.qty, m.avg_cost, m.name FROM recipes r JOIN materials m ON m.id=r.material_id WHERE r.dish_id=$1",
    [item.dish_id],
  )).rows;
  const negative = [];
  for (const r of recipe) {
    const need = Number(r.qty) * item.qty;
    await client.query(
      `INSERT INTO stock_moves(material_id, kind, qty, unit_cost, ref_type, ref_id, note, created_by)
       VALUES ($1,'issue_order',$2,$3,'order_item',$4,$5,$6)`,
      [r.material_id, -need, r.avg_cost, item.id, `Xuất cho ${item.qty} × ${item.name}`, userId],
    );
    if ((await stockOf(client, r.material_id)) < 0) negative.push(r.name);
  }
  return negative;
}

/** Hoàn kho khi món đã xuất bị huỷ */
export async function reverseOrderItem(client, itemId, userId) {
  const moves = (await client.query(
    "SELECT * FROM stock_moves WHERE ref_type='order_item' AND ref_id=$1 AND kind='issue_order'",
    [itemId],
  )).rows;
  for (const m of moves) {
    await client.query(
      `INSERT INTO stock_moves(material_id, kind, qty, unit_cost, ref_type, ref_id, note, created_by)
       VALUES ($1,'reverse',$2,$3,'order_item',$4,'Hoàn kho do huỷ món',$5)`,
      [m.material_id, -Number(m.qty), m.unit_cost, itemId, userId],
    );
  }
}

/** Tạo phiếu kiểm kê: chụp tồn sổ sách hiện tại của mọi NVL đang dùng */
export async function snapshotStocktake(client, stocktakeId) {
  await client.query(
    `INSERT INTO stocktake_lines(stocktake_id, material_id, system_qty)
     SELECT $1, id, stock FROM material_stock WHERE active ORDER BY code`,
    [stocktakeId],
  );
}

/** Ghi sổ kiểm kê: chênh lệch (thực tế − sổ) thành dòng 'stocktake' */
export async function postStocktake(client, stocktakeId, userId) {
  const st = (await client.query("SELECT * FROM stocktakes WHERE id=$1 FOR UPDATE", [stocktakeId])).rows[0];
  if (!st) throw new HttpError(404, "Không thấy phiếu kiểm kê");
  if (st.status !== "draft") throw new HttpError(409, "Phiếu đã ghi sổ");
  const lines = (await client.query(
    "SELECT l.*, m.avg_cost FROM stocktake_lines l JOIN materials m ON m.id=l.material_id WHERE stocktake_id=$1",
    [stocktakeId],
  )).rows;
  if (lines.some((l) => l.counted_qty === null)) throw new HttpError(400, "Còn NVL chưa nhập số đếm thực tế");
  let changed = 0;
  for (const l of lines) {
    // Chênh lệch so với tồn sổ lúc lập phiếu (lúc đếm); biến động sau đó vẫn giữ nguyên
    const diff = Number(l.counted_qty) - Number(l.system_qty);
    if (Math.abs(diff) < 0.0005) continue;
    await client.query(
      `INSERT INTO stock_moves(material_id, kind, qty, unit_cost, ref_type, ref_id, note, created_by)
       VALUES ($1,'stocktake',$2,$3,'stocktake',$4,$5,$6)`,
      [l.material_id, diff, l.avg_cost, stocktakeId, `Kiểm kê ${st.code}${l.reason ? ": " + l.reason : ""}`, userId],
    );
    changed++;
  }
  await client.query("UPDATE stocktakes SET status='posted', posted_at=now() WHERE id=$1", [stocktakeId]);
  return changed;
}

/**
 * Gợi ý đặt hàng: dùng TB tiêu hao 14 ngày, giữ đủ 7 ngày + mức tối thiểu.
 */
export const REORDER_SQL = `
WITH usage AS (
  SELECT material_id, -SUM(qty) / 14.0 AS per_day
  FROM stock_moves
  WHERE kind='issue_order' AND created_at > now() - interval '14 days'
  GROUP BY material_id
)
SELECT ms.id, ms.code, ms.name, ms.unit, ms.stock, ms.min_stock, ms.avg_cost,
       s.name AS supplier_name, s.id AS supplier_id,
       ROUND(COALESCE(u.per_day,0)::numeric, 3) AS per_day,
       CASE WHEN COALESCE(u.per_day,0) > 0 THEN ROUND((ms.stock / u.per_day)::numeric, 1) END AS days_left,
       GREATEST(0, CEIL(COALESCE(u.per_day,0) * 7 + ms.min_stock - ms.stock))::numeric AS suggest_qty
FROM material_stock ms
LEFT JOIN usage u ON u.material_id = ms.id
LEFT JOIN suppliers s ON s.id = ms.supplier_id
WHERE ms.active
ORDER BY (ms.stock <= ms.min_stock) DESC, days_left ASC NULLS LAST, ms.code`;

/** Số suất tối đa còn nấu được của mỗi món theo tồn NVL (null = món không khai định mức) */
export const CAN_MAKE_SQL = `
SELECT r.dish_id, FLOOR(MIN(GREATEST(ms.stock,0) / r.qty))::int AS can_make
FROM recipes r JOIN material_stock ms ON ms.id = r.material_id
GROUP BY r.dish_id`;
