import { Router } from "express";
import { one, all, q, tx } from "../db.js";
import { h, HttpError, requireAuth, MANAGERS } from "../auth.js";
import { upload, saveImage } from "../services/storage.js";
import { CAN_MAKE_SQL } from "../services/stock.js";

const r = Router();

// ===== Danh mục =====
r.get("/categories", h(async (_req, res) => {
  res.json(await all("SELECT * FROM categories ORDER BY sort, name"));
}));
r.post("/categories", requireAuth(...MANAGERS), h(async (req, res) => {
  if (!req.body.name?.trim()) throw new HttpError(400, "Thiếu tên danh mục");
  res.status(201).json(await one("INSERT INTO categories(name, sort) VALUES ($1,$2) RETURNING *", [req.body.name.trim(), Number(req.body.sort) || 0]));
}));
r.put("/categories/:id", requireAuth(...MANAGERS), h(async (req, res) => {
  const c = await one("UPDATE categories SET name=COALESCE($1,name), sort=COALESCE($2,sort) WHERE id=$3 RETURNING *",
    [req.body.name?.trim() || null, req.body.sort ?? null, req.params.id]);
  if (!c) throw new HttpError(404, "Không thấy danh mục");
  res.json(c);
}));
r.delete("/categories/:id", requireAuth(...MANAGERS), h(async (req, res) => {
  await q("DELETE FROM categories WHERE id=$1", [req.params.id]);
  res.status(204).end();
}));

// ===== Món =====
const DISH_SELECT = `
SELECT d.*, c.name AS category_name, cm.can_make,
       COALESCE(rv.avg_rating, 0)::float AS avg_rating, COALESCE(rv.reviews, 0)::int AS reviews,
       COALESCE(sold.qty, 0)::int AS sold_30d
FROM dishes d
LEFT JOIN categories c ON c.id = d.category_id
LEFT JOIN (${CAN_MAKE_SQL}) cm ON cm.dish_id = d.id
LEFT JOIN (SELECT dish_id, ROUND(AVG(rating)::numeric,1) AS avg_rating, COUNT(*) AS reviews FROM dish_reviews GROUP BY dish_id) rv ON rv.dish_id = d.id
LEFT JOIN (SELECT oi.dish_id, SUM(oi.qty) AS qty FROM order_items oi JOIN orders o ON o.id=oi.order_id
           WHERE o.status <> 'cancelled' AND oi.status <> 'cancelled' AND o.created_at > now() - interval '30 days'
           GROUP BY oi.dish_id) sold ON sold.dish_id = d.id`;

const withSoldOut = (d) => ({ ...d, sold_out: !d.available || (d.can_make !== null && d.can_make <= 0) });

// ?q=&category_id=&course=&signature=1&exclude_allergens=a,b&sort=popular|price_asc|price_desc|rating&all=1
r.get("/dishes", h(async (req, res) => {
  const { q: kw, category_id, sort, all: showAll, course, signature } = req.query;
  const exclude = String(req.query.exclude_allergens || "").split(",").map((x) => x.trim()).filter(Boolean);
  const order = { popular: "sold_30d DESC", price_asc: "price ASC", price_desc: "price DESC", rating: "avg_rating DESC" }[sort] || "c.sort, d.name";
  const rows = await all(
    `${DISH_SELECT}
     WHERE (SELECT COALESCE(bool_and(unaccent_vi(d.name || ' ' || d.description) ILIKE '%' || unaccent_vi(w) || '%'), true)
            FROM unnest($1::text[]) w)
       AND ($2::int IS NULL OR d.category_id = $2)
       AND ($3::boolean OR d.available)
       AND ($4::text IS NULL OR d.course = $4)
       AND ($5::boolean IS NOT TRUE OR d.is_signature)
       AND NOT (d.allergens && $6::text[])
     ORDER BY ${order}`,
    [String(kw || "").trim().split(/\s+/).filter(Boolean), category_id ? Number(category_id) : null, showAll === "1", course || null, signature === "1", exclude],
  );
  res.json(rows.map(withSoldOut));
}));

r.get("/dishes/:id", h(async (req, res) => {
  const d = await one(`${DISH_SELECT} WHERE d.id=$1`, [req.params.id]);
  if (!d) throw new HttpError(404, "Không thấy món");
  const reviews = await all(
    `SELECT rv.*, u.full_name FROM dish_reviews rv JOIN users u ON u.id=rv.user_id WHERE dish_id=$1 ORDER BY rv.created_at DESC LIMIT 30`,
    [req.params.id],
  );
  const recipe = await all(
    `SELECT r.material_id, r.qty, m.name, m.unit, m.code FROM recipes r JOIN materials m ON m.id=r.material_id WHERE r.dish_id=$1 ORDER BY m.name`,
    [req.params.id],
  );
  const options = await all("SELECT * FROM dish_options WHERE dish_id=$1 ORDER BY sort, id", [req.params.id]);
  const pairing = d.pairing_dish_id ? await one("SELECT id, name, price, image_url, description FROM dishes WHERE id=$1", [d.pairing_dish_id]) : null;
  res.json({ ...withSoldOut(d), reviews, recipe, options, pairing });
}));

/**
 * Gợi ý "hay được gọi kèm" — luật kết hợp đơn giản (market basket):
 * confidence(A→B) = số đơn có cả A và B / số đơn có A.
 */
r.get("/dishes/:id/recommend", h(async (req, res) => {
  res.json(await all(
    `WITH a AS (SELECT DISTINCT order_id FROM order_items WHERE dish_id=$1 AND status<>'cancelled')
     SELECT d.id, d.name, d.price, d.image_url, COUNT(DISTINCT oi.order_id)::int AS together,
            ROUND(COUNT(DISTINCT oi.order_id)::numeric / GREATEST((SELECT COUNT(*) FROM a),1), 2)::float AS confidence
     FROM order_items oi JOIN a ON a.order_id = oi.order_id JOIN dishes d ON d.id = oi.dish_id
     WHERE oi.dish_id <> $1 AND d.available
     GROUP BY d.id ORDER BY together DESC LIMIT 5`,
    [req.params.id],
  ));
}));

const COURSES = ["amuse", "starter", "soup", "main", "dessert", "drink"];
const STATIONS = ["hot", "cold", "bar", "pastry"];
const bool = (v, dflt) => (v === undefined ? dflt : v === true || v === "true" || v === "1");
const list = (v) => (Array.isArray(v) ? v : String(v || "").split(",")).map((x) => String(x).trim()).filter(Boolean);
const dishFields = (b) => [
  b.category_id ? Number(b.category_id) : null, b.name?.trim(), b.description ?? "",
  Number(b.price), bool(b.available, true), Number(b.prep_minutes) || 10,
  COURSES.includes(b.course) ? b.course : "main", STATIONS.includes(b.station) ? b.station : "hot",
  list(b.allergens), bool(b.is_signature, false), b.pairing_dish_id ? Number(b.pairing_dish_id) : null,
];

r.post("/dishes", requireAuth(...MANAGERS), upload.single("image"), h(async (req, res) => {
  const f = dishFields(req.body);
  if (!f[1] || !(f[3] >= 0)) throw new HttpError(400, "Cần tên món và giá hợp lệ");
  const img = await saveImage(req.file, "dish");
  res.status(201).json(await one(
    `INSERT INTO dishes(category_id, name, description, price, available, prep_minutes, course, station, allergens, is_signature, pairing_dish_id, image_url)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [...f, img?.url ?? req.body.image_url ?? null],
  ));
}));

r.put("/dishes/:id", requireAuth(...MANAGERS), upload.single("image"), h(async (req, res) => {
  const cur = await one("SELECT * FROM dishes WHERE id=$1", [req.params.id]);
  if (!cur) throw new HttpError(404, "Không thấy món");
  const b = { ...cur, ...req.body };
  const img = await saveImage(req.file, "dish");
  res.json(await one(
    `UPDATE dishes SET category_id=$1, name=$2, description=$3, price=$4, available=$5, prep_minutes=$6,
       course=$7, station=$8, allergens=$9, is_signature=$10, pairing_dish_id=$11, image_url=$12
     WHERE id=$13 RETURNING *`,
    [...dishFields(b), img?.url ?? b.image_url, req.params.id],
  ));
}));

r.delete("/dishes/:id", requireAuth(...MANAGERS), h(async (req, res) => {
  // Món đã có trong đơn → chỉ ẩn để giữ lịch sử
  const used = await one("SELECT 1 FROM order_items WHERE dish_id=$1 LIMIT 1", [req.params.id]);
  if (used) await q("UPDATE dishes SET available=false WHERE id=$1", [req.params.id]);
  else await q("DELETE FROM dishes WHERE id=$1", [req.params.id]);
  res.json({ hidden: !!used });
}));

// Định mức NVL của món: body { lines: [{material_id, qty}] } — thay toàn bộ
r.put("/dishes/:id/recipe", requireAuth(...MANAGERS), h(async (req, res) => {
  const lines = (req.body.lines || []).filter((l) => l.material_id && Number(l.qty) > 0);
  await tx(async (c) => {
    await c.query("DELETE FROM recipes WHERE dish_id=$1", [req.params.id]);
    for (const l of lines)
      await c.query("INSERT INTO recipes(dish_id, material_id, qty) VALUES ($1,$2,$3)", [req.params.id, l.material_id, l.qty]);
  });
  res.json({ ok: true, count: lines.length });
}));

// Tuỳ chọn món: body { options:[{group_name, name, price_delta, required}] } — thay toàn bộ
r.put("/dishes/:id/options", requireAuth(...MANAGERS), h(async (req, res) => {
  const opts = (req.body.options || []).filter((o) => o.group_name?.trim() && o.name?.trim());
  await tx(async (c) => {
    await c.query("DELETE FROM dish_options WHERE dish_id=$1", [req.params.id]);
    for (const [i, o] of opts.entries())
      await c.query("INSERT INTO dish_options(dish_id, group_name, name, price_delta, required, sort) VALUES ($1,$2,$3,$4,$5,$6)",
        [req.params.id, o.group_name.trim(), o.name.trim(), Math.round(Number(o.price_delta) || 0), !!o.required, i]);
  });
  res.json(await all("SELECT * FROM dish_options WHERE dish_id=$1 ORDER BY sort", [req.params.id]));
}));

// ===== Đánh giá (có ảnh — đề 10) =====
r.post("/dishes/:id/reviews", requireAuth(), upload.single("image"), h(async (req, res) => {
  const rating = Number(req.body.rating);
  if (!(rating >= 1 && rating <= 5)) throw new HttpError(400, "Số sao 1–5");
  const bought = await one(
    `SELECT 1 FROM order_items oi JOIN orders o ON o.id=oi.order_id
     WHERE oi.dish_id=$1 AND o.customer_id=$2 AND o.status IN ('served','paid') LIMIT 1`,
    [req.params.id, req.user.id],
  );
  if (!bought && req.user.role === "customer") throw new HttpError(403, "Chỉ đánh giá món bạn đã ăn");
  const img = await saveImage(req.file, "review");
  res.status(201).json(await one(
    `INSERT INTO dish_reviews(dish_id, user_id, rating, comment, image_url) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [req.params.id, req.user.id, rating, req.body.comment || "", img?.url ?? req.body.image_url ?? null],
  ));
}));

// ===== Bàn: khách quét QR trên bàn → biết số bàn =====
r.get("/tables/by-token/:token", h(async (req, res) => {
  const t = await one("SELECT id, code, seats FROM dining_tables WHERE qr_token=$1", [req.params.token]);
  if (!t) throw new HttpError(404, "Mã QR bàn không hợp lệ");
  res.json(t);
}));

r.get("/promotions/:code", h(async (req, res) => {
  const p = await one("SELECT code, percent FROM promotions WHERE upper(code)=upper($1) AND active", [req.params.code]);
  if (!p) throw new HttpError(404, "Mã giảm giá không tồn tại hoặc đã hết hạn");
  res.json(p);
}));

export default r;
