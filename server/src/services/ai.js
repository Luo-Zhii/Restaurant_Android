// Trợ lý AI Bếp Ấm: Claude API (nếu có ANTHROPIC_API_KEY) hoặc luật dự phòng tiếng Việt.
// Không bao giờ đưa email / số điện thoại / tên khách vào prompt.
import Anthropic from "@anthropic-ai/sdk";
import { all, one } from "../db.js";
import { CAN_MAKE_SQL } from "./stock.js";
import { COURSE_LABEL } from "./settings.js";

const MODEL = () => process.env.AI_MODEL || "claude-opus-5-5";
// Các model nhận fallbacks: "default" (server-side refusal fallback)
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-fable-5-1", "claude-sonnet-5-5"]);
const vnd = (n) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
export const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

// ===================== Dữ liệu ngữ cảnh =====================

export async function menuData() {
  return all(
    `SELECT d.id, d.name, d.price, d.course, d.station, d.allergens, d.is_signature, d.image_url, d.description,
            p.name AS pairing_name, p.id AS pairing_id, cm.can_make,
            COALESCE(s.qty,0)::int AS sold_30d
     FROM dishes d LEFT JOIN dishes p ON p.id = d.pairing_dish_id
     LEFT JOIN (${CAN_MAKE_SQL}) cm ON cm.dish_id = d.id
     LEFT JOIN (SELECT oi.dish_id, SUM(oi.qty) AS qty FROM order_items oi JOIN orders o ON o.id=oi.order_id
                WHERE o.status='paid' AND o.created_at > now() - interval '30 days' GROUP BY 1) s ON s.dish_id = d.id
     WHERE d.available AND (cm.can_make IS NULL OR cm.can_make > 0)
     ORDER BY array_position(ARRAY['amuse','starter','soup','main','dessert','drink'], d.course), d.price`);
}

export async function managerData() {
  const day = await one(
    `SELECT COALESCE(SUM(total),0)::float AS revenue, COUNT(*)::int AS orders, COALESCE(SUM(guests),0)::int AS covers
     FROM orders WHERE status='paid' AND created_at::date = CURRENT_DATE`);
  const week = await one(
    `SELECT COALESCE(SUM(total),0)::float AS revenue, COUNT(*)::int AS orders, COALESCE(SUM(guests),0)::int AS covers
     FROM orders WHERE status='paid' AND created_at >= CURRENT_DATE - 6`);
  const month = await one(
    `SELECT COALESCE(SUM(total),0)::float AS revenue, COUNT(*)::int AS orders
     FROM orders WHERE status='paid' AND created_at >= CURRENT_DATE - 29`);
  const top = await all(
    `SELECT oi.name, SUM(oi.qty)::int AS qty, SUM(oi.qty*oi.unit_price)::float AS revenue
     FROM order_items oi JOIN orders o ON o.id=oi.order_id
     WHERE o.status='paid' AND oi.status<>'cancelled' AND o.created_at >= CURRENT_DATE - 6
     GROUP BY oi.name ORDER BY qty DESC LIMIT 5`);
  const low = await all(
    `SELECT code, name, unit, stock, min_stock FROM material_stock WHERE active AND stock <= min_stock ORDER BY stock / NULLIF(min_stock,0) NULLS FIRST LIMIT 10`);
  const rsv = await all(
    `SELECT to_char(reserved_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI') AS time, party_size, status, occasion,
            t.code AS table_code, t.area
     FROM reservations r LEFT JOIN dining_tables t ON t.id=r.table_id
     WHERE (reserved_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
       AND status IN ('pending','confirmed','seated','waitlist') ORDER BY reserved_at`);
  const nps = await one(
    `SELECT COUNT(*)::int AS responses,
       COALESCE(ROUND(100.0*(COUNT(*) FILTER (WHERE nps>=9) - COUNT(*) FILTER (WHERE nps<=6)) / NULLIF(COUNT(*),0)),0)::int AS nps,
       ROUND(AVG(food)::numeric,2)::float AS food, ROUND(AVG(service)::numeric,2)::float AS service
     FROM feedback WHERE created_at >= CURRENT_DATE - 29`);
  return { day, week, month, top, low, rsv, nps };
}

// ===================== Claude API =====================

function guestSystem(menu, profile) {
  const lines = menu.map((d) =>
    `#${d.id} | ${d.name} | ${vnd(d.price)} | ${COURSE_LABEL[d.course]}${d.is_signature ? " | SIGNATURE" : ""}` +
    `${d.allergens.length ? ` | dị ứng: ${d.allergens.join(", ")}` : ""}${d.pairing_name ? ` | hợp với: ${d.pairing_name}` : ""} | ${d.description}`);
  return `Bạn là trợ lý gọi món của nhà hàng Bếp Ấm Fine Dining (ẩm thực Việt đương đại, Hà Nội).
Trả lời bằng tiếng Việt, lịch sự, ngắn gọn (tối đa khoảng 150 chữ). Chỉ gợi ý món có trong thực đơn dưới đây,
ghi đúng tên món và giá. Tuyệt đối không gợi ý món chứa chất khách dị ứng. Không bịa thông tin ngoài thực đơn;
câu hỏi không liên quan tới nhà hàng thì nhã nhặn từ chối. Giá chưa gồm phí phục vụ 5% và VAT 8%.
${profile?.allergies ? `Khách này đã khai dị ứng: ${profile.allergies}.` : ""}${profile?.preferences ? ` Sở thích: ${profile.preferences}.` : ""}

THỰC ĐƠN HÔM NAY (id | tên | giá | course | ghi chú):
${lines.join("\n")}`;
}

function managerSystem(d) {
  return `Bạn là trợ lý số liệu cho quản lý nhà hàng Bếp Ấm. Trả lời tiếng Việt, ngắn gọn, có số liệu cụ thể,
chỉ dựa trên dữ liệu dưới đây (không bịa). Nếu dữ liệu không đủ để trả lời, nói rõ.

HÔM NAY: doanh thu ${vnd(d.day.revenue)}, ${d.day.orders} đơn, ${d.day.covers} khách.
7 NGÀY: doanh thu ${vnd(d.week.revenue)}, ${d.week.orders} đơn, ${d.week.covers} khách.
30 NGÀY: doanh thu ${vnd(d.month.revenue)}, ${d.month.orders} đơn.
TOP MÓN 7 NGÀY: ${d.top.map((t) => `${t.name} (${t.qty} phần, ${vnd(t.revenue)})`).join("; ") || "chưa có"}.
NVL DƯỚI MỨC TỐI THIỂU: ${d.low.map((m) => `${m.name} còn ${m.stock} ${m.unit} (tối thiểu ${m.min_stock})`).join("; ") || "không có"}.
ĐẶT BÀN HÔM NAY: ${d.rsv.map((r) => `${r.time} ${r.party_size} khách ${r.table_code || "chưa xếp bàn"} (${r.status}${r.occasion ? ", " + r.occasion : ""})`).join("; ") || "không có"}.
ĐÁNH GIÁ 30 NGÀY: ${d.nps.responses} lượt, NPS ${d.nps.nps}, đồ ăn ${d.nps.food ?? "-"}/5, phục vụ ${d.nps.service ?? "-"}/5.`;
}

let client = null;
const getClient = () => (client ??= new Anthropic({ timeout: 20_000, maxRetries: 1 }));

async function callClaude(system, messages) {
  const model = MODEL();
  const params = {
    model,
    max_tokens: 2048,
    output_config: { effort: "low" },
    system,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
  };
  const response = FALLBACK_MODELS.has(model)
    ? await getClient().beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
    : await getClient().messages.create(params);
  if (response.stop_reason === "refusal") throw new Error("refusal");
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (!text) throw new Error("empty");
  return text;
}

// ===================== Luật dự phòng =====================

const ALLERGEN_WORDS = [
  [/hai san|tom|cua|so diep|ca\b|muc|oc/, "hải sản"], [/gluten|bot mi|lua mi/, "gluten"], [/sua|bo sua|pho mai/, "sữa"],
  [/trung/, "trứng"], [/dau phong|lac\b/, "đậu phộng"], [/dau nanh|xi dau/, "đậu nành"], [/sulfite|ruou|vang/, "sulfite"],
];
const COURSE_WORDS = [
  [/khai vi|mon dau|an nhe/, "starter"], [/\bsup\b|soup|nuoc dung|pho\b/, "soup"], [/mon chinh|main/, "main"],
  [/trang mieng|ngot|banh|che\b|dessert/, "dessert"], [/do uong|nuoc|ruou|vang|ca phe|tra\b|uong/, "drink"],
];

/** "dưới 500k", "500 nghìn", "1tr", "1,5 triệu" → số đồng (lấy số cuối cùng có đơn vị) */
export function parseBudget(t) {
  const re = /(\d+(?:[.,]\d+)?)\s*(k|nghin|ngan|tr|trieu|cu|d\b|dong)/g;
  let m, val = null;
  while ((m = re.exec(t))) {
    const n = Number(m[1].replace(",", "."));
    val = /tr|trieu|cu/.test(m[2]) ? n * 1_000_000 : /k|nghin|ngan/.test(m[2]) ? n * 1000 : n;
  }
  return val && val >= 10000 ? val : null;
}

function detectAvoid(t) {
  const avoid = new Set();
  // "không (ăn) X", "dị ứng X", "tránh X", "kiêng X"
  const re = /(khong an duoc|khong an|khong|di ung|tranh|kieng|bo)\s+([a-z ]{2,20})/g;
  let m;
  while ((m = re.exec(t))) for (const [w, a] of ALLERGEN_WORDS) if (w.test(m[2])) avoid.add(a);
  return avoid;
}

function guestRules(text, menu, profile) {
  const t = norm(text);
  const budget = parseBudget(t);
  const persons = Number((t.match(/(\d+)\s*(nguoi|khach|suat)/) || [])[1]) || null;
  const avoid = detectAvoid(t);
  for (const a of String(profile?.allergies || "").split(/[,;]/).map((x) => x.trim()).filter(Boolean)) avoid.add(a);
  const courses = COURSE_WORDS.filter(([w]) => w.test(t)).map(([, c]) => c);
  const wantSig = /signature|dac trung|noi bat|dac biet|ngon nhat|best/.test(t);
  const reasons = [];
  if (avoid.size) reasons.push(`không chứa ${[...avoid].join(", ")}`);
  if (budget) reasons.push(`mỗi món dưới ${vnd(budget)}`);

  // "2 người dưới 1 triệu" = tổng cả bàn → ngân sách mỗi suất (đã trừ phí phục vụ + VAT ≈ 13,4%)
  const comboBudget = budget && persons && !courses.length ? budget / persons / 1.134 : null;
  if (comboBudget) reasons[reasons.length - 1] = `tổng khoảng ${vnd(budget)} cho ${persons} người`;
  let pool = menu.filter((d) => d.price > 0 && !d.allergens.some((a) => avoid.has(a)));
  if (budget && !comboBudget) pool = pool.filter((d) => d.price <= budget);
  const rank = (a, b) => (b.is_signature - a.is_signature) || (b.sold_30d - a.sold_30d);

  // Rượu: "rượu/vang hợp với bò", "rượu nào ngon"
  if (/ruou|vang/.test(t)) {
    // So theo từ trọn vẹn, ưu tiên khớp CÓ DẤU ("bò" ≠ "bơ"); khách gõ không dấu thì so bản bỏ dấu.
    const STOP = new Set(["la", "va", "an", "voi", "cho", "mon", "ly", "nao", "gi", "hop", "ruou", "vang"]);
    const split = (x) => String(x).toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2);
    const raw = new Set(split(text));
    const plain = new Set(t.split(/[^a-z0-9]+/));
    const typedAccents = /[^\x00-\x7f]/.test(text);
    const score = (d) => {
      const ws = split(d.name).filter((w) => !STOP.has(norm(w)));
      const exact = ws.filter((w) => raw.has(w)).length;
      const loose = typedAccents ? 0 : ws.filter((w) => plain.has(norm(w))).length;
      return exact * 2 + loose + (exact || loose ? (d.course === "main" ? 0.5 : 0) : 0);
    };
    const target = menu.filter((d) => d.pairing_id).map((d) => [d, score(d)]).filter(([, sc]) => sc > 0).sort((x, y) => y[1] - x[1])[0]?.[0];
    if (target) {
      const wine = menu.find((d) => d.id === target.pairing_id);
      if (wine && !avoid.has("sulfite"))
        return { reply: `Với ${target.name}, sommelier gợi ý ${wine.name} (${vnd(wine.price)}) — vị rượu cân bằng, làm nổi hương vị món.`, dishes: [wine, target] };
    }
    const wines = pool.filter((d) => d.course === "drink" && /vang|ruou/.test(norm(d.name)));
    if (avoid.has("sulfite")) return { reply: "Rượu vang có sulfite nên không hợp với bạn — thử trà Shan tuyết hoặc nước ép chanh dây nhé.", dishes: pool.filter((d) => d.course === "drink").slice(0, 3) };
    return { reply: `Nhà hàng có ${wines.map((w) => `${w.name} (${vnd(w.price)})`).join(", ")}. Vang đỏ hợp món bò, vịt; vang trắng hợp hải sản.`, dishes: wines };
  }

  let picks;
  if (courses.length) {
    picks = pool.filter((d) => courses.includes(d.course)).sort(rank).slice(0, 4);
  } else if (wantSig) {
    picks = pool.filter((d) => d.is_signature).sort(rank).slice(0, 4);
    reasons.unshift("món signature của bếp trưởng");
  } else if (comboBudget) {
    // Bữa trong ngân sách: thử mọi tổ hợp (khai vị?) × (súp?) × món chính × (tráng miệng?) — thực đơn nhỏ nên duyệt hết được.
    // Ưu tiên bữa đủ course, rồi món signature / bán chạy, rồi tận dụng ngân sách; luôn phải có món chính.
    const of = (c) => pool.filter((d) => d.course === c);
    const maxSold = Math.max(1, ...pool.map((d) => d.sold_30d || 0));
    const value = (d) => (d ? 2 * d.is_signature + (d.sold_30d || 0) / maxSold : 0);
    let best = null;
    for (const s of [null, ...of("starter")])
      for (const p of [null, ...of("soup")])
        for (const m of of("main"))
          for (const ds of [null, ...of("dessert")]) {
            const set = [s, p, m, ds].filter(Boolean);
            const total = set.reduce((sum, d) => sum + d.price, 0);
            if (total > comboBudget) continue;
            const score = (s ? 4 : 0) + (ds ? 4 : 0) + (p ? 1 : 0) + set.reduce((sum, d) => sum + value(d), 0) + total / comboBudget;
            if (!best || score > best.score) best = { score, set };
          }
    // Ngân sách quá thấp cho cả món chính rẻ nhất → vẫn gợi ý món chính rẻ nhất để khách biết mức giá
    picks = best ? best.set : of("main").sort((a, b) => a.price - b.price).slice(0, 1);
  } else {
    // Gợi ý một bữa đủ course: khai vị → (súp) → món chính → tráng miệng
    picks = ["starter", "soup", "main", "dessert"].map((c) => pool.filter((d) => d.course === c).sort(rank)[0]).filter(Boolean);
  }
  if (!picks.length)
    return { reply: `Rất tiếc chưa có món nào phù hợp (${reasons.join(", ") || "yêu cầu của bạn"}). Bạn thử nới ngân sách hoặc hỏi nhân viên nhé.`, dishes: [] };

  const per = picks.reduce((s, d) => s + d.price, 0);
  const lines = picks.map((d) => `• ${d.name} — ${vnd(d.price)}${d.is_signature ? " ★" : ""}${d.pairing_name ? ` (hợp ${d.pairing_name})` : ""}`);
  let reply = `Gợi ý cho bạn${reasons.length ? ` (${reasons.join("; ")})` : ""}:\n${lines.join("\n")}`;
  if (!courses.length && persons) reply += `\nƯớc tính cho ${persons} người: khoảng ${vnd(per * persons * 1.134)} (đã gồm phí phục vụ 5% và VAT 8%).`;
  else if (!courses.length) reply += `\nTổng một suất khoảng ${vnd(per)} (chưa gồm phí phục vụ và VAT).`;
  return { reply, dishes: picks };
}

function managerRules(text, d) {
  const t = norm(text);
  const parts = [];
  const all = !/doanh thu|ban chay|top|nvl|nguyen lieu|ton kho|sap het|dat ban|nps|danh gia|hai long/.test(t);
  if (all || /doanh thu|thu nhap|ban duoc/.test(t)) {
    if (/tuan|7 ngay/.test(t)) parts.push(`Doanh thu 7 ngày: ${vnd(d.week.revenue)} — ${d.week.orders} đơn, ${d.week.covers} khách.`);
    else if (/thang|30 ngay/.test(t)) parts.push(`Doanh thu 30 ngày: ${vnd(d.month.revenue)} — ${d.month.orders} đơn.`);
    else parts.push(`Doanh thu hôm nay: ${vnd(d.day.revenue)} — ${d.day.orders} đơn, ${d.day.covers} khách. (7 ngày: ${vnd(d.week.revenue)})`);
  }
  if (all || /ban chay|top|mon nao/.test(t))
    parts.push(`Món bán chạy 7 ngày: ${d.top.map((x, i) => `${i + 1}. ${x.name} (${x.qty} phần)`).join(", ") || "chưa có dữ liệu"}.`);
  if (all || /nvl|nguyen lieu|ton kho|sap het|het hang|dat hang/.test(t))
    parts.push(d.low.length
      ? `NVL dưới mức tối thiểu: ${d.low.map((m) => `${m.name} còn ${m.stock} ${m.unit}`).join("; ")}. Vào Kho → Gợi ý đặt hàng để tạo phiếu.`
      : "Không có NVL nào dưới mức tối thiểu.");
  if (all || /dat ban|toi nay|hom nay co bao nhieu ban|khach dat/.test(t))
    parts.push(d.rsv.length
      ? `Đặt bàn hôm nay: ${d.rsv.length} lượt, ${d.rsv.reduce((s, r) => s + r.party_size, 0)} khách — ${d.rsv.map((r) => `${r.time} ${r.party_size} khách${r.table_code ? " bàn " + r.table_code : ""}${r.occasion ? " (" + r.occasion + ")" : ""}`).join("; ")}.`
      : "Hôm nay chưa có đặt bàn nào.");
  if (all || /nps|danh gia|hai long|phan hoi/.test(t))
    parts.push(`NPS 30 ngày: ${d.nps.nps} (${d.nps.responses} lượt; đồ ăn ${d.nps.food ?? "-"}/5, phục vụ ${d.nps.service ?? "-"}/5).`);
  return { reply: parts.join("\n"), dishes: [] };
}

// ===================== Điểm vào =====================

const pickDish = (d) => ({ id: d.id, name: d.name, price: d.price, image_url: d.image_url });

/**
 * messages: [{role, content}] (đã kiểm tra), mode: guest | manager, profile: {allergies, preferences} | null
 */
export async function chat(messages, mode, profile) {
  const last = messages[messages.length - 1].content;
  if (mode === "manager") {
    const data = await managerData();
    if (process.env.ANTHROPIC_API_KEY) {
      try {
        return { reply: await callClaude(managerSystem(data), messages), dishes: [], source: "claude" };
      } catch (e) {
        if (process.env.NODE_ENV !== "test") console.warn("AI fallback:", e.message);
      }
    }
    return { ...managerRules(last, data), source: "rules" };
  }
  const menu = await menuData();
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const reply = await callClaude(guestSystem(menu, profile), messages);
      // Món được nhắc tới trong câu trả lời → thẻ món để thêm vào giỏ
      const r = norm(reply);
      const dishes = menu.filter((d) => r.includes(norm(d.name))).slice(0, 6).map(pickDish);
      return { reply, dishes, source: "claude" };
    } catch (e) {
      if (process.env.NODE_ENV !== "test") console.warn("AI fallback:", e.message);
    }
  }
  const out = guestRules(last, menu, profile);
  return { reply: out.reply, dishes: out.dishes.map(pickDish), source: "rules" };
}
